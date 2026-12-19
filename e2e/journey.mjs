import assert from "node:assert/strict";

const button = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const submit = (p) => p.locator("button[type=submit]").click();
const text = (p, s) => p.getByText(s, { exact: true }).first();
async function fields(p, values) {
  for (const [key, value] of Object.entries(values))
    await p.locator('[name="' + key + '"]').fill(value);
}
async function save(p, path, action = () => submit(p)) {
  const [r] = await Promise.all([
    p.waitForResponse(
      (r) =>
        r.url().endsWith(path) &&
        ["POST", "PATCH", "PUT"].includes(r.request().method()),
    ),
    action(),
  ]);
  assert.ok(r.ok(), path + " HTTP " + r.status());
  if (!path.startsWith("/auth/")) return r.json();
}

export async function journey(customer, chef, accounts, db, step) {
  const updatedDishPrice = 240;
  async function rejectedEdit(message) {
    await submit(chef);
    await chef.getByRole("alert").filter({ hasText: message }).waitFor();
    assert.equal(await chef.locator("button[type=submit]").isEnabled(), true);
  }
  async function setSlot(index, start, end, capacity) {
    for (const [field, value] of Object.entries({ start, end, capacity })) {
      await chef.getByLabel("Monday " + field + " " + index, { exact: true }).fill(String(value));
    }
  }
  const users = db.collection("users");
  const orders = db.collection("orders");
  for (const [role, p] of [
    ["Customer", customer],
    ["Chef", chef],
  ]) {
    const credentials = accounts[role];
    await step(role + " • sign up", async () => {
      await p.goto("/signup");
      await p.selectOption("[name=role]", role);
      await fields(p, { name: role + " Demo", ...credentials });
      if (role === "Chef") await fields(p, { location: "Mumbai" });
      await save(p, "/auth/signup");
      await p.waitForURL("**/" + role.toLowerCase() + "/**");
    });
    await step(role + " • check role redirect and sign out", async () => {
      const home = "/" + role.toLowerCase() + "/";
      await p.goto(role === "Chef" ? "/customer/" : "/chef/");
      await p.waitForURL("**" + home);
      const [response] = await Promise.all([
        p.waitForResponse(r => r.url().endsWith("/auth/logout") && r.request().method() === "POST"),
        text(p, "Logout").click(),
      ]);
      assert.equal(response.status(), 204);
      await p.waitForURL("**/login");
      await p.goto(home);
      await p.waitForURL("**/login");
    });
    await step(role + " • sign in from a clean session", async () => {
      await p.goto("/login");
      await p.selectOption("select", role);
      await fields(p, credentials);
      const [session] = await Promise.all([
        p.waitForResponse(r => r.url().endsWith("/auth/me") && r.request().method() === "GET"),
        save(p, "/auth/login"),
      ]);
      assert.equal(session.status(), 200);
      const user = await session.json();
      assert.equal(user.role, role);
      await p.waitForURL("**/" + role.toLowerCase() + "/**");
    });
  }
  const buyer = await users.findOne({ role: "Customer" });
  const cook = await users.findOne({ role: "Chef" });
  for (const address of ["12 Test Road", "18 Test Road"]) {
    await step(
      "Customer • " +
        (address.startsWith("12") ? "create" : "update") +
        " profile",
      async () => {
        await customer.goto("/customer/profile");
        await button(customer, "Edit Profile");
        const deliveryInstructions = address.startsWith("12") ? "#".repeat(200) : "";
        await fields(customer, { phone: "9876543210", address, deliveryInstructions });
        await save(customer, "/customerprofile/me");
        await customer.reload();
        await customer.getByText(address).waitFor();
        const card = customer.getByTestId("personal-info");
        await card.getByText(deliveryInstructions || "None", { exact: true }).waitFor();
        await card.getByText(deliveryInstructions.length + "/200 characters", { exact: true }).waitFor();
        if (deliveryInstructions) {
          const original = await customer.evaluate(() => ({ width: innerWidth, height: innerHeight }));
          try {
            for (const width of [1365, 375]) {
              await customer.setViewportSize({ width, height: 768 });
              const fits = await card.evaluate(element => {
                const box = element.getBoundingClientRect();
                return box.left >= 0 && box.right <= window.innerWidth &&
                  [element, ...element.children].every(node => node.scrollWidth <= node.clientWidth);
              });
              assert.ok(fits, "Customer instructions overflow at width " + width);
            }
          } finally {
            await customer.setViewportSize(original);
          }
        }
      },
    );
  }
  await step("Chef • create profile, Monday slot and dish", async () => {
    await chef.goto("/chef/chef-profile");
    await button(chef, "Edit Profile");
    await fields(chef, {
      phone: "9876543211",
      address: "21 Demo Lane",
      bio: "Home kitchen",
      experience: "4",
      minimumOrder: "100",
      deliveryRadius: "8",
    });
    if (!(await chef.isChecked("[name=isAvailable]")))
      await text(chef, "Available for Orders").click();
    await text(chef, "Indian").click();
    await text(chef, "Cash").click();
    await button(chef, "Add Day");
    await text(chef, "Available").click();
    await button(chef, "Add Time Slot");
    await chef.locator("input[type=number]:not([name])").first().fill("5");
    await button(chef, "Add Dish");
    await chef.getByPlaceholder("Dish Name").fill("Paneer Masala");
    await chef.locator("select").last().selectOption("Paneer");
    await chef.getByPlaceholder("Price").fill("250");
    await chef.getByPlaceholder("Description").fill("Fresh paneer curry");
    await chef.getByPlaceholder("Ingredients (comma-separated)").fill("Paneer");
    await chef.getByPlaceholder("Price").fill("-10");
    await rejectedEdit(/greater than zero/);
    await chef.getByPlaceholder("Price").fill("250");
    await setSlot(1, "09:00", "12:00", 5);
    await button(chef, "Add Time Slot");
    await setSlot(2, "11:00", "13:00", 3);
    await rejectedEdit(/overlaps/);
    await setSlot(2, "15:00", "17:00", 5);
    await save(chef, "/chefprofile/profile");
    const doc = await users.findOne({ _id: cook._id });
    assert.equal(doc.isAvailable, true);
    assert.equal(doc.schedule[0].day, "Monday");
    assert.equal(doc.isAvailable, true);
    assert.equal(doc.schedule[0].isWorking, true);
    assert.equal(doc.dishes.length, 1);
  });
  await step("Chef • update profile and reload", async () => {
    await chef.goto("/chef/profile");
    await button(chef, "Edit Profile");
    await fields(chef, { bio: "Mumbai home kitchen" });
    await save(chef, "/chefhprofile/me");
    await button(chef, "Edit Profile");
    await chef.getByText("Sunday", { exact: true }).first().waitFor();
    await fields(chef, { experience: "0" });
    await chef.getByPlaceholder("Price").fill("-1");
    await rejectedEdit(/greater than zero/);
    assert.equal(await chef.locator("[name=experience]").inputValue(), "0");
    await chef.getByPlaceholder("Price").fill(String(updatedDishPrice));
    // A server-side rejection must also leave the current edits intact.
    await fields(chef, { phone: "123" });
    await rejectedEdit(/10-digit/);
    assert.equal(await chef.getByPlaceholder("Price").inputValue(), String(updatedDishPrice));
    await fields(chef, { phone: "9876543211" });
    await save(chef, "/chefhprofile/me");
    await chef.reload();
    await chef.getByText("Mumbai home kitchen").waitFor();
    const updated = await users.findOne({ _id: cook._id });
    assert.equal(updated.experience, 0);
    assert.equal(updated.dishes.length, 1);
    assert.equal((await db.collection("dishes").findOne({ _id: updated.dishes[0] })).price, updatedDishPrice);
  });
  await step("Chef • reject conflicting shifts, correct and save without refreshing", async () => {
    await button(chef, "Edit Profile");
    await setSlot(2, "11:00", "13:00", 3);
    await rejectedEdit(/overlaps/);
    await setSlot(2, "14:00", "12:00", 5);
    await rejectedEdit(/end time/);
    await setSlot(2, "15:00", "17:00", 0);
    await rejectedEdit(/positive whole number/);
    const stored = await users.findOne({ _id: cook._id });
    assert.equal(stored.schedule[0].slots[1].maxOrders, 5);
    await setSlot(2, "15:00", "17:00", 5);
    await text(chef, "Available for Orders").click();
    await save(chef, "/chefhprofile/me");
    await chef.reload();
    await button(chef, "Edit Profile");
    assert.equal(await chef.isChecked("[name=isAvailable]"), false);
    assert.equal(await chef.getByLabel("Monday start 2").inputValue(), "15:00");
    assert.equal(await chef.getByLabel("Monday capacity 2").inputValue(), "5");
    await text(chef, "Available for Orders").click();
    await save(chef, "/chefhprofile/me");
  });
  await step(
    "Setup • approve only the test chef in temporary MongoDB",
    async () => {
      const r = await users.updateOne(
        { _id: cook._id, role: "Chef" },
        { $set: { isVerified: true } },
      );
      assert.equal(r.matchedCount, 1);
    },
  );
  await step("Customer • find verified chef and open booking", async () => {
    await customer.goto("/customer/dashboard");
    await button(customer, "View Chef Demo's profile");
    await button(customer, "Book This Chef");
    await customer.getByText("Paneer Masala").first().waitFor();
  });
  let order;
  async function check(status, paymentStatus = "Pending", isPaid = false) {
    const current = await orders.findOne({ _id: order._id });
    assert.equal(current.status, status);
    assert.equal(current.paymentMethod, "Cash");
    assert.equal(current.paymentStatus, paymentStatus);
    assert.equal(current.isPaid, isPaid);
    assert.equal(current.total, order.total);
  }
  await step("Customer • book Paneer Masala for next Monday", async () => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + 8 - date.getUTCDay());
    await fields(customer, {
      customerName: "Customer Demo",
      deliveryAddress: "18 Test Road",
      numberOfPeople: "1",
      selectedDate: date.toISOString().slice(0, 10),
    });
    await customer.locator("input[type=checkbox]").first().check();
    await customer.locator("label:has([name=timeSlot]) span").first().click();
    const created = await save(customer, "/customer/cheforder");
    order = await orders.findOne({ customer: buyer._id, chef: cook._id });
    assert.equal(created._id, String(order._id));
    assert.equal(order.total, updatedDishPrice + 60); // One guest at the default service duration.
    await check("Pending");
    await customer.waitForURL("**/booking-confirmation/*");
  });
  await step("Chef • accept order", async () => {
    await chef.goto("/chef/dashboard");
    await save(chef, "/accept/" + order._id, () =>
      button(chef, "Accept Order"),
    );
    await check("Confirmed");
  });
  await step("Chef • mark order completed", async () => {
    await chef.goto("/chef/order");
    await save(chef, "/complete/" + order._id, () =>
      button(chef, "Mark as Completed"),
    );
    await check("Completed");
  });
  await step("Customer • confirm cash payment (simulation)", async () => {
    await customer.goto("/customer/booking/" + order._id);
    await button(customer, "Confirm Payment");
    await save(customer, "/direct_payment", () =>
      button(customer, /Confirm the Payment/i),
    );
    await check("Completed", "Awaiting Verification");
  });
  await step("Chef • acknowledge cash received", async () => {
    await chef.goto("/chef/order");
    await button(chef, "Payment Pending");
    await button(chef, "Verify Payment");
    await button(chef, "Cash");
    await save(chef, "/payment-received/" + order._id, () =>
      button(chef, "Confirm Payment"),
    );
    await check("Completed", "Completed", true);
  });
  await step("Customer • confirm paid receipt after refresh", async () => {
    await customer.goto("/customer/booking/" + order._id);
    await text(customer, "Payment Completed").waitFor();
    assert.equal(await orders.countDocuments(), 1);
  });
}
