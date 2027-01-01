import { randomUUID } from "node:crypto";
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
  if (path === "/customer/cheforder")
    assert.match(r.request().headers()["idempotency-key"], /^[a-f0-9]{32}$/);
  if (!path.startsWith("/auth/")) return r.json();
}

async function checkLayout(page, path) {
  const original = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  try {
    await page.goto(path);
    const main = page.getByRole("main");
    await main.waitFor();
    const metrics = await page.evaluate(() => {
      const scripts = performance.getEntriesByType("resource").filter(item =>
        new URL(item.name).pathname.endsWith(".js"));
      return {
        mainVisibleMs: Math.round(performance.now()),
        scripts: scripts.length,
        decodedKiB: Math.round(scripts.reduce((sum, item) => sum + item.decodedBodySize, 0) / 1024),
      };
    });
    console.log("Local page timing", path, metrics);
    assert.equal(await main.locator("img:not([alt])").count(), 0, path + " has an image without alt");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to main content" });
    assert.ok(await skip.evaluate(el => el === document.activeElement && el.getBoundingClientRect().top >= 0));
    await page.keyboard.press("Enter");
    assert.ok(await main.evaluate(el => el === document.activeElement));
    for (const width of [320, 820, 1366]) {
      await page.setViewportSize({ width, height: 768 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        path + " overflows at " + width);
    }
  } finally {
    await page.setViewportSize(original);
  }
}

export function journey(customer, chef, admin, accounts, db, { api, bootstrap, nextRecovery }) {
  const plan = [];
  const step = (title, action) => plan.push({ title, action });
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
  async function image(page, selector, color) {
    const base64 = await page.evaluate(value => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 16;
      const context = canvas.getContext("2d");
      context.fillStyle = value;
      context.fillRect(0, 0, 16, 16);
      return canvas.toDataURL().split(",")[1];
    }, color);
    await page.locator(selector).setInputFiles({
      name: "fixture.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64"),
    });
  }
  const users = db.collection("users");
  const orders = db.collection("orders");
  step("Public • keyboard skip and responsive layouts", async () => {
    await customer.emulateMedia({ reducedMotion: "reduce" });
    try {
      for (const path of ["/", "/about", "/premium", "/contact", "/login", "/signup", "/admin-login", "/forgot-password"]) {
        await checkLayout(customer, path);
        assert.equal(await customer.locator("main h1").count(), 1, path + " needs a primary heading");
        assert.equal(await customer.locator("main").evaluate(el => getComputedStyle(el).transitionDuration), "0s");
      }
    } finally {
      await customer.emulateMedia({ reducedMotion: null });
    }
  });
  step("Public • mobile navigation and chef discovery handoff", async () => {
    const original = await customer.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    try {
      await customer.setViewportSize({ width: 360, height: 740 });
      await customer.goto("/");
      await button(customer, "Menu");
      await customer.getByRole("navigation", { name: "Main" }).getByText("About").click();
      await customer.getByText("Meet Our Team").waitFor();
      await button(customer, "Menu");
      await customer.getByRole("navigation", { name: "Main" }).getByText("Premium").click();
      await text(customer, "Silver").waitFor();
      await customer.goto("/");
      await text(customer, "Explore chefs").click();
      await text(customer, "Indian").click();
      await customer.waitForURL("**/login?cuisine=Indian");
      assert.equal(await customer.getByLabel("Account type").inputValue(), "Customer");
      await customer.locator("main").getByText("Sign up", { exact: true }).click();
      await customer.waitForURL("**/signup?cuisine=Indian");
      assert.equal(await customer.locator("[name=role]").inputValue(), "Customer");
      await customer.goto("/login");
      await text(customer, "Admin login").click();
      await customer.waitForURL("**/admin-login");
      await customer.goto("/signup?role=Chef");
      await customer.locator("[name=location]").waitFor();
    } finally {
      await customer.setViewportSize(original);
    }
  });
  step("Public • send a support enquiry and submit platform feedback", async () => {
    const identity = { name: "Demo guest", email: accounts.Customer.email };
    await customer.goto("/contact");
    await fields(customer, { ...identity, phone: "9876543210", subject: "Menus", query: "Where can I see menus?" });
    await save(customer, "/contact/queries");
    await customer.getByText(/Your message has been sent/).waitFor();
    await customer.goto("/");
    await button(customer, "Leave a review");
    await fields(customer, { ...identity, review: "The booking process was clear." });
    await customer.getByLabel("Rating", { exact: true }).selectOption("5");
    const saved = await save(customer, "/comman/userreviews");
    assert.equal(saved.review.rating, 5);
    assert.ok(!("email" in saved.review));
    const invalid = await customer.request.post(api + "/comman/userreviews", {
      data: { ...identity, rating: 6, review: "Invalid rating example" },
    });
    assert.equal(invalid.status(), 400);
    assert.deepEqual(Object.keys(await invalid.json()), ["error"]);
    await customer.getByText(/Thank you for reviewing/).waitFor();
    const publicReviews = await customer.request.get(api + "/comman/userreviews");
    assert.ok((await publicReviews.json()).every(entry => !("email" in entry)));
  });
  for (const [role, p] of [
    ["Customer", customer],
    ["Chef", chef],
  ]) {
    const credentials = accounts[role];
    step(role + " • sign up", async () => {
      await p.goto("/signup");
      await p.selectOption("[name=role]", role);
      await fields(p, { name: role + " Demo", ...credentials });
      if (role === "Chef") await fields(p, { location: "Mumbai" });
      await save(p, "/auth/signup");
      await p.waitForURL("**/" + role.toLowerCase() + "/**");
    });
    step(role + " • check role redirect and sign out", async () => {
      assert.ok(await p.evaluate(() => Boolean(sessionStorage.getItem('token')) && !localStorage.getItem('token')));
      const home = "/" + role.toLowerCase() + "/";
      await p.goto(role === "Chef" ? "/customer/" : "/chef/");
      await p.waitForURL("**" + home);
      await p.locator(role === "Chef" ? ".chef-sidebar" : ".buyer-bar").waitFor();
      if (await p.getByRole("button", { name: role + " menu" }).isVisible())
        await button(p, role + " menu");
      const [response] = await Promise.all([
        p.waitForResponse(r => r.url().endsWith("/auth/logout") && r.request().method() === "POST"),
        p.getByRole("button", { name: "Logout" }).click(),
      ]);
      assert.equal(response.status(), 204);
      await p.waitForURL("**/login");
      assert.ok(await p.evaluate(() => !sessionStorage.getItem('token') && !localStorage.getItem('token')));
      await p.goto(home);
      await p.waitForURL("**/login");
    });
    step(role + " • recover by " + (role === "Chef" ? "email link" : "code"), async () => {
      await p.goto("/forgot-password");
      await p.selectOption("[name=role]", role);
      await fields(p, { email: credentials.email });
      const [mail] = await Promise.all([nextRecovery(), save(p, "/auth/forgot-password")]);
      await p.locator("[name=otp]").waitFor();
      if (role === "Chef") {
        assert.ok(mail.token);
        await p.goto("/reset-password/" + mail.token);
      } else {
        assert.ok(mail.otp);
        await fields(p, { otp: mail.otp });
        await save(p, "/auth/verify-otp");
      }
      const { password } = mail;
      await fields(p, { password, confirmation: password + "x" });
      await submit(p);
      await text(p, "Passwords do not match.").waitFor();
      await fields(p, { confirmation: password });
      await save(p, "/auth/reset-password");
      credentials.password = password;
      await p.waitForURL("**/login");
    });
    step(role + " • sign in from a clean session", async () => {
      await p.goto("/login");
      await p.getByLabel("Account type").selectOption(role);
      await p.getByLabel("Email", { exact: true }).waitFor();
      await p.getByLabel("Password", { exact: true }).waitFor();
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
    step(role + " • keyboard skip and responsive home", () =>
      checkLayout(p, "/" + role.toLowerCase() + "/"));
    step(role + " • confirm, reload and remove a private entrance", async () => {
      await p.goto(role === "Chef" ? "/chef/setting" : "/customer/settings");
      const address = p.getByLabel("Street, locality or landmark");
      await p.getByLabel("Country or territory").fill("日本");
      await address.fill("北口");
      await p.getByLabel("Latitude").fill("35.6");
      await p.getByLabel("Longitude").fill("139.7");
      await p.getByLabel("I confirm the address and entrance coordinates.").check();
      await button(p, "Save private location");
      await text(p, "Private location saved.").waitFor();
      await p.reload();
      assert.equal(await address.inputValue(), "北口");
      assert.equal(await p.getByLabel("Longitude").inputValue(), "139.7");
      await button(p, "Remove private location");
      await button(p, "Confirm location removal");
      await text(p, "Private location removed.").waitFor();
      assert.equal(await address.inputValue(), "");
      await p.getByLabel("Country or territory").fill("Japan");
      await address.fill("Test entrance");
      await p.getByLabel("Latitude").fill(role === "Chef" ? "35.62" : "35.6");
      await p.getByLabel("Longitude").fill("139.7");
      if (role === "Chef") {
        await p.getByLabel("Allow travel checks", { exact: false }).check();
        await p.getByLabel("Maximum road distance", { exact: false }).fill("10");
        await p.getByLabel("Maximum time each way", { exact: false }).fill("30");
      }
      await p.getByLabel("I confirm the address and entrance coordinates.").check();
      await button(p, "Save private location");
      await text(p, "Private location saved.").waitFor();
      await p.goto("/" + role.toLowerCase() + "/");
    });
  }
  let buyer, cook;
  step("Admin • create a disposable admin and sign in", async () => {
    buyer = await users.findOne({ role: "Customer" });
    cook = await users.findOne({ role: "Chef" });
    await admin.goto("/admin-signup");
    await fields(admin, { ...accounts.Admin, passkey: bootstrap, name: "Admin Demo" });
    await save(admin, "/admin/signup");
    await admin.waitForURL("**/admin-login");
    await admin.goto("/admin/track-user");
    await admin.waitForURL("**/admin-login");
    await fields(admin, accounts.Admin);
    await submit(admin);
    await admin.waitForURL("**/admin/");
    await admin.getByText(/^awaiting verification$/i).waitFor();
    await admin.getByRole("link", { name: /Unanswered messages/i }).click();
    await admin.waitForURL("**/user-concerns?tab=messages");
    await admin.getByRole("button", { name: "Messages", exact: true }).waitFor();
    await admin.getByRole("link", { name: "Overview", exact: true }).click();
    await admin.getByText(/^awaiting verification$/i).waitFor();
    await admin.getByRole("link", { name: /Awaiting verification/i }).click();
    const pending = admin.getByRole("checkbox", { name: "Awaiting verification" });
    await pending.waitFor();
    assert.ok(await pending.isChecked());
    // React Router controls the checkbox through the URL. Wait for both updates.
    await pending.click();
    await admin.waitForURL(url => url.pathname === "/admin/track-user" && !url.searchParams.has("verification"));
    await admin.getByRole("checkbox", { name: "Awaiting verification", checked: false }).waitFor();
  });
  step("Admin • keyboard skip and responsive overview", () => checkLayout(admin, "/admin/"));
  step("Admin • keyboard access, validation and mobile expense dialog", async () => {
    await text(admin, "Expense Sheet").click();
    const original = await admin.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    const trigger = admin.getByRole("button", { name: "Add New Expense" });
    try {
      await admin.setViewportSize({ width: 360, height: 640 });
      await trigger.focus();
      await admin.keyboard.press("Enter");
      const dialog = admin.getByRole("dialog", { name: "Add New Expense" });
      await dialog.waitFor();
      assert.ok(await dialog.evaluate(el => el.contains(document.activeElement) &&
        el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
      await admin.keyboard.press("Tab");
      assert.ok(await dialog.getByLabel("Expense Type").evaluate(el => el === document.activeElement));
      const amount = dialog.getByLabel("Total Amount", { exact: false });
      await amount.fill("-1");
      assert.ok(await amount.evaluate(el => el.validity.rangeUnderflow && !!el.getAttribute("aria-describedby")));
      await admin.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.ok(await trigger.evaluate(el => el === document.activeElement));
    } finally {
      await admin.setViewportSize(original);
    }
  });
  step("Admin • create, edit and approve an expense", async () => {
    await button(admin, "Add New Expense");
    await fields(admin, { totalAmount: "125", notes: "Demo supplies" });
    const { expense } = await save(admin, "/admin/expense-sheet", () => button(admin, "Add Expense"));
    const row = admin.getByRole("row").filter({ hasText: expense.expenseId });
    await button(row, "Edit");
    await fields(admin, { totalAmount: "155.50" });
    await save(admin, "/admin/expense-sheet/" + expense._id, () => button(admin, "Update Expense"));
    await text(row, "₹155.50").waitFor();
    await button(row, "Approve");
    await text(row, "Approved").waitFor();
    await text(admin, "Track User").click();
    await admin.getByRole("row").filter({ hasText: "Chef Demo" }).getByText("Unverified", { exact: true }).waitFor();
  });
  for (const address of ["12 Test Road", "18 Test Road"]) {
    step(
      "Customer • " +
        (address.startsWith("12") ? "create" : "update") +
        " profile",
      async () => {
        await customer.goto("/customer/profile");
        await button(customer, "Edit Profile");
        const deliveryInstructions = address.startsWith("12") ? "#".repeat(200) : "";
        if (deliveryInstructions) {
          await customer.selectOption("[name=preference]", "Vegetarian");
          for (const cuisine of ["Indian", "Thai", "Italian"]) await text(customer, cuisine).click();
          assert.ok(await customer.getByRole("checkbox", { name: "Mexican" }).isDisabled());
        }
        await fields(customer, { phone: "9876543210", address, deliveryInstructions });
        await save(customer, "/customerprofile/me");
        await customer.reload();
        await customer.getByText(address).waitFor();
        await text(customer, "Vegetarian").waitFor();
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
  let previousImage;
  for (const action of ["upload", "replace", "remove"]) {
    step("Customer • " + action + " profile photo and reload", async () => {
      await button(customer, "Edit Profile");
      if (action === "remove") await button(customer, "Remove Photo");
      else await image(customer, "#image-upload", action === "upload" ? "red" : "blue");
      await save(customer, "/customerprofile/me");
      await customer.reload();
      await text(customer, "Customer Demo").waitFor();
      const stored = await users.findOne({ _id: buyer._id });
      const picture = customer.getByRole("img", { name: "Customer Demo", exact: true });
      if (action === "remove") {
        assert.equal(stored.img, "");
        assert.equal(await picture.count(), 0);
      } else {
        await picture.waitFor();
        assert.ok(stored.img && stored.img !== previousImage);
        assert.equal(await picture.getAttribute("src"), stored.img);
        previousImage = stored.img;
      }
    });
  }
  step("Chef • responsive kitchen, account menu and order navigation", async () => {
    const original = await chef.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    try {
      await chef.goto("/chef/");
      await text(chef, "Manage availability").waitFor();
      const sidebar = chef.getByRole("navigation", { name: "Chef" });
      const toggle = sidebar.getByRole("button", { name: "Toggle sidebar" });
      for (const width of [1440, 820, 440, 320]) {
        await chef.setViewportSize({ width, height: 680 });
        const before = await toggle.getAttribute("aria-expanded");
        await toggle.click();
        assert.notEqual(await toggle.getAttribute("aria-expanded"), before);
        await toggle.press("Escape");
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        await chef.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
        assert.ok(await sidebar.evaluate(el => el.getBoundingClientRect().left === 0 &&
          el.getBoundingClientRect().top === 0 && document.documentElement.scrollWidth <= innerWidth &&
          el.getBoundingClientRect().right <= document.querySelector("main").getBoundingClientRect().left));
      }
      await sidebar.getByRole("link", { name: "Order", exact: true }).click();
      await button(chef, "Confirmed");
      await sidebar.getByRole("link", { name: "History" }).click();
      await chef.getByLabel("Search order history").waitFor();
      await toggle.click();
      await chef.getByRole("link", { name: "Settings" }).click();
      await chef.waitForURL("**/chef/setting");
      await button(chef, "Request Deletion");
      await button(chef, "Cancel");
    } finally {
      await chef.setViewportSize(original);
    }
  });
  step("Chef • create profile, Monday slot and dish", async () => {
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
  step("Chef • open shift and menu editors from home", async () => {
    for (const [label, id] of [["Manage availability", "hours"], ["Manage menu", "menu"]]) {
      await chef.goto("/chef/");
      await chef.getByRole("link", { name: label }).click();
      const heading = chef.locator("#" + id);
      await heading.waitFor();
      assert.ok(await heading.evaluate(el => {
        const box = el.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight;
      }));
      await button(chef, "Cancel");
    }
  });
  step("Chef • update profile and reload", async () => {
    await chef.goto("/chef/profile");
    await button(chef, "Edit Profile");
    await fields(chef, { bio: "Mumbai home kitchen" });
    await image(chef, 'input[type=file]:not([name=qrCodeImage])', "green");
    await image(chef, '[name=qrCodeImage]', "purple");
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
    assert.ok(updated.profileImage && updated.qrCodeImage && updated.profileImage !== updated.qrCodeImage);
    assert.equal(updated.experience, 0);
    assert.equal(updated.dishes.length, 1);
    assert.equal((await db.collection("dishes").findOne({ _id: updated.dishes[0] })).price, updatedDishPrice);
  });
  step("Chef • reject conflicting shifts, correct and save without refreshing", async () => {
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
  step("Admin • approve a professional identity for the booking journey", async () => {
    const row = admin.getByRole("row").filter({ hasText: "Chef Demo" });
    await row.getByRole("button", { name: "Details", exact: true }).click();
    await admin.getByLabel("Review UUID").fill(randomUUID());
    await admin.getByLabel("Expires at midnight UTC on").fill(new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10));
    await admin.getByLabel("Decision reason").selectOption("checked");
    await button(admin, "Approve identity");
    await text(admin, "Professional identity · approved").waitFor();
    await row.getByRole("button", { name: "Hide", exact: true }).click();
  });
  step("Admin • verify the chef, sign out and check access", async () => {
    const row = admin.getByRole("row").filter({ hasText: "Chef Demo" });
    await row.getByRole("button", { name: "Verify", exact: true }).click();
    await row.getByText("Verified", { exact: true }).waitFor();
    assert.equal((await users.findOne({ _id: cook._id })).isVerified, true);
    await button(admin, "Logout");
    await admin.waitForURL("**/admin-login");
    await admin.goto("/admin/track-user");
    await admin.waitForURL("**/admin-login");
  });
  step("Customer • fixed navigation on phone, tablet and desktop", async () => {
    const original = await customer.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    try {
      await customer.goto("/customer/");
      const dock = customer.getByRole("navigation", { name: "Customer" });
      await dock.waitFor();
      assert.deepEqual(await dock.getByRole("link").allTextContents(), ["Home", "Chefs", "Teams", "Bookings", "History", "Chat", "Profile"]);
      for (const width of [320, 440, 820, 1088, 1089, 1440]) {
        await customer.setViewportSize({ width, height: 740 });
        const menu = customer.getByRole("button", { name: "Customer menu" });
        const account = customer.getByRole("navigation", { name: "Account" });
        await menu.waitFor({ state: width <= 1088 ? "visible" : "hidden" });
        await account.waitFor({ state: width > 1088 ? "visible" : "hidden" });
        if (width <= 1088) await menu.click();
        await account.getByRole("link", { name: "Settings" }).waitFor();
        await account.getByRole("button", { name: "Logout" }).waitFor();
        if (width <= 1088) {
          await menu.press("Escape");
          await account.waitFor({ state: "hidden" });
        }
        await customer.evaluate(async () => {
          await document.fonts.ready;
          window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" });
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        assert.ok(await customer.locator(".buyer-header").evaluate(header =>
          Math.abs(header.getBoundingClientRect().top) < 1));
        const layout = await dock.evaluate(el => ({
          position: getComputedStyle(el).position,
          bottomGap: Math.abs(el.getBoundingClientRect().bottom - innerHeight),
          overflow: document.documentElement.scrollWidth - innerWidth,
          overlap: document.querySelector("main").getBoundingClientRect().bottom - el.getBoundingClientRect().top,
        }));
        assert.equal(layout.position, "fixed");
        assert.ok(layout.bottomGap < 1);
        assert.ok(layout.overflow <= 0);
        assert.ok(layout.overlap <= 1);
      }
      await dock.getByRole("link", { name: "Teams" }).click();
      await customer.waitForURL("**/customer/collaborations");
      await customer.getByRole("heading", { name: "Chef collaborations" }).waitFor();
      await dock.getByRole("link", { name: "Chefs" }).click();
      await customer.waitForURL("**/customer/dashboard");
      // Lazy pages may render after the browser URL changes.
      await customer.getByRole("heading", { name: "Find your chef", exact: true }).waitFor();
      const history = dock.getByRole("link", { name: "History" });
      await history.click();
      await customer.waitForURL("**/customer/order-history");
      await customer.getByRole("heading", { name: "Your Order History", exact: true }).waitFor();
      assert.equal(await history.getAttribute("aria-current"), "page");
    } finally {
      await customer.setViewportSize(original);
    }
  });
  step("Customer • mobile navigation, cuisine, search and reset", async () => {
    const original = await customer.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    try {
      await customer.setViewportSize({ width: 360, height: 740 });
      await customer.goto("/customer/");
      await button(customer, "Customer menu");
      await customer.getByRole("link", { name: "Settings" }).click();
      await button(customer, "Request Deletion");
      await button(customer, "Cancel");
      await customer.getByRole("link", { name: "Home" }).click();
      await text(customer, "Indian").click();
      const filters = customer.getByRole("button", { name: /^Filters/ });
      await filters.waitFor();
      assert.equal(await filters.getAttribute("aria-expanded"), "false");
      assert.equal(await customer.getByLabel("Search chefs").isVisible(), false);
      await filters.click();
      assert.equal(await customer.getByRole("button", { name: "Indian" }).getAttribute("aria-pressed"), "true");
      const visitDate = new Date();
      visitDate.setUTCDate(visitDate.getUTCDate() + 8 - visitDate.getUTCDay());
      await customer.getByLabel("Visit date").fill(visitDate.toISOString().slice(0, 10));
      await customer.getByLabel("Shift start").fill("09:00");
      await button(customer, "Check visits");
      await customer.getByText(/Provisional matches/).waitFor();
      await customer.getByText(/Sorted within this group.*Groups rotate daily/).waitFor();
      await customer.getByText(/Matches your cuisine preferences/).waitFor();
      await customer.getByLabel("Guests").fill("3");
      await customer.getByLabel("Search chefs").fill("unmatched-test-query");
      await customer.getByText(/No chefs match/).waitFor();
      await filters.click();
      assert.equal(await filters.innerText(), "Filters (2)");
      assert.equal(await customer.getByLabel("Search chefs").isVisible(), false);
      await filters.click();
      assert.equal(await customer.getByLabel("Search chefs").inputValue(), "unmatched-test-query");
      await button(customer, "Clear filters");
      await customer.getByRole("button", { name: "View Chef Demo's profile" }).waitFor();
      assert.ok(await customer.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally {
      await customer.setViewportSize(original);
    }
  });
  step("Customer • find verified chef and open booking", async () => {
    await customer.goto("/customer/dashboard");
    await button(customer, "View Chef Demo's profile");
    await button(customer, "Book This Chef");
    await customer.getByText("Paneer Masala").first().waitFor();
  });
  step("Customer • review the saved home visit destination", async () => {
    await customer.getByText("Home visit destination", { exact: true }).waitFor();
    const address = customer.locator("[name=deliveryAddress]");
    assert.equal(await address.inputValue(), "Test entrance");
    assert.equal(await address.isEditable(), false);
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
  let bookingURL;
  async function bookMonday() {
    bookingURL = customer.url();
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + 8 - date.getUTCDay());
    await fields(customer, {
      customerName: "Customer Demo",
      numberOfPeople: "1",
      selectedDate: date.toISOString().slice(0, 10),
    });
    await customer.locator("input[type=checkbox]").first().check();
    await customer.locator("label:has([name=timeSlot]) span").first().click();
    await customer.getByLabel("I confirm this entrance for the visit").check();
    await customer.getByRole("button", { name: "Check availability" }).click();
    await customer.getByText(/Available now.*No slot held/).waitFor();
    const created = await save(customer, "/customer/cheforder");
    order = await orders.findOne({ customer: buyer._id, chef: cook._id, status: "Pending" });
    assert.equal(created._id, String(order._id));
    assert.equal(order.deliveryAddress, "Test entrance");
    assert.equal(order.visitRoute.outbound, 15);
    assert.equal(order.visitRoute.inbound, 20);
    assert.equal(created.visitRoute, undefined);
    assert.equal(order.total, updatedDishPrice + 60); // One guest at the default service duration.
    await check("Pending");
    await customer.waitForURL("**/booking-confirmation/*");
  }
  step("Customer • book Paneer Masala for next Monday", bookMonday);
  step("Customer • cancel pending booking and reload", async () => {
    await save(customer, "/" + order._id + "/cancel", () => button(customer, "Cancel booking"));
    await check("Cancelled");
    await customer.reload();
    await text(customer, "Booking Cancelled").waitFor();
  });
  step("Customer • rebook the released shift", async () => {
    await customer.goto(bookingURL);
    await customer.getByText("Paneer Masala").first().waitFor();
    await bookMonday();
  });
  step("Chef • accept order", async () => {
    await chef.goto("/chef/dashboard");
    await save(chef, "/accept/" + order._id, () =>
      button(chef, "Accept Order"),
    );
    await check("Confirmed");
  });
  step("Customer and chef • readiness, dispatch, delay and verified arrival", async () => {
    await customer.goto("/customer/bookings");
    await save(customer, "/" + order._id + "/ready", () => button(customer, "Household ready"));
    await chef.goto("/chef/order");
    assert.equal(await chef.getByRole("button", { name: "Mark as Completed" }).count(), 0);
    await save(chef, "/" + order._id + "/depart", () => button(chef, "Start journey"));
    await save(chef, "/" + order._id + "/delay", () => button(chef, "Report delay"));
    await customer.getByText(/Chef reported a 15 min delay/).waitFor();
    await save(chef, "/" + order._id + "/arrive", () => button(chef, "Report arrival"));
    await save(customer, "/" + order._id + "/verify", () => button(customer, "Confirm chef arrival"));
    await chef.getByText("Arrival verified", { exact: true }).waitFor();
    await check("Confirmed");
  });
  step("Chef • start service and attest meal handover and cleanup", async () => {
    await chef.getByLabel(/I checked kitchen safety/).check();
    await save(chef, "/" + order._id + "/start", () => button(chef, "Start service"));
    await chef.getByLabel(/I handed over/).check();
    await chef.getByLabel(/I explained storage/).check();
    await chef.getByLabel(/I finished cleanup/).check();
    await save(chef, "/" + order._id + "/handover", () => button(chef, "Submit handover"));
    await check("Confirmed");
  });
  step("Customer • verify service duration and accept before payment", async () => {
    await customer.reload();
    await customer.getByText(/Service time · 90 min/).waitFor();
    await save(customer, "/" + order._id + "/acknowledge", () => button(customer, "Accept handover"));
    await check("Completed");
  });
  step("Customer • confirm cash payment (simulation)", async () => {
    await customer.goto("/customer/booking/" + order._id);
    await button(customer, "Confirm Payment");
    await save(customer, "/direct_payment", () =>
      button(customer, /Confirm the Payment/i),
    );
    await check("Completed", "Awaiting Verification");
  });
  step("Chef • reject an unverified payment", async () => {
    await chef.goto("/chef/order");
    await button(chef, "Payment Pending");
    await button(chef, "Verify Payment");
    await save(chef, "/verify_chef_payment", () => button(chef, "Not Received"));
    await check("Completed", "Failed");
  });
  step("Customer • reload and resubmit the rejected claim", async () => {
    await customer.reload();
    await save(customer, "/direct_payment", () => button(customer, "Resubmit for verification"));
    await check("Completed", "Awaiting Verification");
  });
  step("Chef • acknowledge cash received", async () => {
    await chef.goto("/chef/order");
    await button(chef, "Payment Pending");
    await button(chef, "Verify Payment");

    await save(chef, "/payment-received/" + order._id, () =>
      button(chef, "Confirm Payment"),
    );
    await check("Completed", "Completed", true);
  });
  step("Customer • confirm paid receipt after refresh", async () => {
    await customer.goto("/customer/booking/" + order._id);
    await text(customer, "Payment Completed").waitFor();
    await text(customer, "CC-" + order._id).waitFor();
    assert.equal(await orders.countDocuments(), 2);
    assert.equal(await orders.countDocuments({ status: "Cancelled" }), 1);
  });
  const comment = "The paneer was excellent.";
  step("Customer • review paid booking and verify after reload", async () => {
    await button(customer, "Review chef");
    await customer.locator("label:has(input[name=rating][value='5'])").click();
    await customer.getByLabel("Review comment").fill(comment);
    await save(customer, "/customer/reviews", () => button(customer, "Submit Review"));
    await customer.reload();
    await text(customer, comment).waitFor();
    assert.equal(await customer.getByRole("button", { name: "Review chef" }).count(), 0);
  });
  step("Customer • see rating and signed-in review list", async () => {
    await customer.goto("/customer/dashboard");
    await text(customer, "5.0 / 5 · 1 review").waitFor();
    await button(customer, "View Chef Demo's profile");
    await customer.getByRole("button", { name: /Show Reviews/ }).click();
    await text(customer, comment).waitFor();
  });
  step("Chef • see persisted average and count", async () => {
    await chef.goto("/chef/profile");
    await text(chef, "5.0 / 5 · 1 review").waitFor();
  });
  const chatStatus = (page, n) => text(page, "Connected · " + n + " unread").waitFor();
  const sendChat = async (page, content) => {
    await page.getByPlaceholder("Type a message...").fill(content);
    await save(page, "/api/chat/private/message", () => button(page, "Send"));
  };
  step("Customer • full-height community chat without page scrolling", async () => {
    const original = await customer.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    try {
      await customer.goto("/customer/chat");
      await text(customer, "Global Chat").click();
      await customer.locator(".global-chat form").waitFor();
      for (const width of [320, 440, 820, 1366]) {
        await customer.setViewportSize({ width, height: 640 });
        assert.ok(await customer.evaluate(() =>
          document.documentElement.scrollHeight <= innerHeight &&
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector(".global-chat form").getBoundingClientRect().bottom <=
            document.querySelector(".buyer-dock").getBoundingClientRect().top + 1));
      }
    } finally {
      await customer.setViewportSize(original);
    }
  });
  step("Customer • start a chat and deliver one unread message", async () => {
    await customer.addInitScript(() => {
      const Native = window.WebSocket;
      window.WebSocket = class extends Native {
        constructor(...args) { super(...args); window.testSocket = this; }
      };
    });
    await customer.goto("/customer/chat");
    await chef.goto("/chef/chat");
    await Promise.all([chatStatus(customer, 0), chatStatus(chef, 0)]);
    await button(customer, "New Conversation");
    await customer.locator(".user-selector").getByText("Chef Demo", { exact: true }).click();
    await sendChat(customer, "Can we have mild curry?");
    await chatStatus(chef, 1);
  });
  step("Chef • open conversation, acknowledge and reply", async () => {
    await chef.locator(".chat-container").getByText("Customer Demo", { exact: true }).click();
    await text(chef, "Can we have mild curry?").waitFor();
    await chatStatus(chef, 0);
    await text(customer, "✓✓").waitFor();
    await sendChat(chef, "Yes, mild is fine.");
    await text(customer, "Yes, mild is fine.").waitFor();
  });
  step("Customer • reconnect, reload and verify chat history without duplicates", async () => {
    const connected = customer.waitForEvent("websocket");
    await customer.evaluate(() => window.testSocket.close(4001, "test reconnect"));
    await connected;
    await chatStatus(customer, 0);
    await customer.reload();
    await chatStatus(customer, 0);
    await customer.locator(".chat-container").getByText("Chef Demo", { exact: true }).click();
    await text(customer, "Yes, mild is fine.").waitFor();
    assert.equal(await customer.getByText("Can we have mild curry?", { exact: true }).count(), 1);
    assert.equal(await db.collection("chats").countDocuments({ chatType: "private" }), 1);
  });
  step("Customer • select weekly dates with a gap and request the exact series", async () => {
    await chef.goto("/chef/dashboard");
    await text(chef, "No pending orders").waitFor();
    await chef.getByText(/Reconnecting to live orders/).waitFor({ state: "hidden" });
    await customer.goto(bookingURL);
    await customer.getByText("Paneer Masala").first().waitFor();
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + 22 - date.getUTCDay());
    assert.ok((await customer.locator("[name=customerName]").inputValue()).trim());
    await fields(customer, { numberOfPeople: "1", selectedDate: date.toISOString().slice(0, 10) });
    await customer.locator("input[type=checkbox]").first().check();
    await customer.locator("label:has([name=timeSlot]) span").first().click();
    await customer.getByLabel("I confirm this entrance for the visit").check();
    await fields(customer, { allergies: "Peanuts, Soy" });
    await customer.locator('[name="diet"]').selectOption("Vegan");
    await customer.getByLabel("Repeat weekly").check();
    await customer.locator("fieldset:has-text('Visit schedule') input[type=checkbox]").nth(2).uncheck();
    await button(customer, "Check availability");
    await customer.getByText(/All selected dates are available/).waitFor();
    const result = await save(customer, "/customer/cheforder/series", () => button(customer, "Request selected visits"));
    assert.equal(result.visits.length, 3);
    await customer.waitForURL("**/customer/bookings");
    await customer.getByText(/Weekly visit 1 of 3/).waitFor();
    const rows = await orders.find({ customer: buyer._id, "occurrence.series": { $exists: true } }).sort({ selectedDate: 1 }).toArray();
    assert.deepEqual(rows.map(row => row.selectedDate.toISOString().slice(0,10)),
      [0,2,3].map(n => new Date(+date + n * 604800000).toISOString().slice(0,10)));
  });
  step("Chef • receive weekly visits live and acknowledge the dietary requirements per visit", async () => {
    const card = chef.locator('article').filter({ hasText: 'Weekly visit 1 of 3' });
    await card.getByText(/Peanuts, Soy/).waitFor();
    await card.getByText(/Diet · Vegan/).waitFor();
    await card.getByText(/Weekly visit 1 of 3 · Asia\/Kolkata/).waitFor();
    const first = await orders.findOne({ customer: buyer._id, 'occurrence.position': 1 });
    const expectedDay = await chef.evaluate(iso =>
      new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }),
      first.selectedDate.toISOString());
    assert.ok((await card.innerText()).includes(expectedDay));
    const accept = card.getByRole('button', { name: 'Accept Order' });
    assert.equal(await accept.isDisabled(), true);
    await card.getByRole('checkbox').check();
    assert.equal(await accept.isEnabled(), true);
    const other = chef.locator('article').filter({ hasText: 'Weekly visit 2 of 3' });
    assert.equal(await other.getByRole('button', { name: 'Accept Order' }).isDisabled(), true);
    await save(chef, "/accept/" + first._id, () => accept.click());
  });
  step("Customer • review and cancel just one confirmed weekly visit", async () => {
    await customer.goto("/customer/bookings");
    await button(customer, "Change or cancel visit");
    await customer.getByText(/Cancellation preview/).waitFor();
    await customer.getByLabel("Reason", { exact: false }).first().selectOption("plans");
    // This action reloads the page. Verify the HTTP result and the persisted UI
    // without trying to read a response body after navigation.
    const [cancelled] = await Promise.all([
      customer.waitForResponse(r => r.url().endsWith("/cancel") && r.request().method() === "POST"),
      customer.waitForEvent("domcontentloaded"),
      button(customer, "Confirm cancellation"),
    ]);
    assert.equal(cancelled.status(), 200);
    await customer.getByText(/Weekly visit 2 of 3/).waitFor();
    assert.equal(await customer.getByText(/Weekly visit 1 of 3/).count(), 0);
    const visits = await orders.find({ customer: buyer._id, "occurrence.series": { $exists: true } })
      .sort({ selectedDate: 1 }).toArray();
    assert.deepEqual(visits.map(v => v.status), ["Cancelled","Pending","Pending"]);
  });
  let caseId;
  step("Customer • open a private case after payment and find it after reload", async () => {
    await customer.goto("/customer/booking/" + order._id);
    await text(customer, "Get help with this visit").click();
    await customer.getByLabel("Issue type").selectOption("quality");
    await customer.getByLabel("Private statement").fill("Customer confidential concern");
    const row = await save(customer, "/customer/recovery", () => button(customer, "Open support case"));
    caseId = row.id;
    assert.equal(row.visit, String(order._id));
    await customer.goto("/customer/bookings");
    await button(customer, "Case " + caseId);
    await text(customer, "Customer confidential concern").waitFor();
    await customer.reload();
    await button(customer, "Case " + caseId);
    await text(customer, "Customer confidential concern").waitFor();
  });
  step("Chef • reply privately without seeing the customer statement", async () => {
    await chef.goto("/chef/order");
    await button(chef, "Case " + caseId);
    await chef.getByLabel("Private message").fill("Chef confidential response");
    assert.equal(await chef.getByText("Customer confidential concern").count(), 0);
    await save(chef, "/" + caseId + "/reply", () => button(chef, "Send privately"));
    await text(chef, "Chef confidential response").waitFor();
  });
  step("Admin • claim the case, see both accounts and issue a shared decision", async () => {
    await admin.goto("/admin-login");
    await fields(admin, accounts.Admin);
    await submit(admin);
    await admin.waitForURL("**/admin/");
    await admin.goto("/admin/track-order");
    await button(admin, "Case " + caseId);
    await text(admin, "Customer confidential concern").waitFor();
    await text(admin, "Chef confidential response").waitFor();
    await save(admin, "/" + caseId + "/claim", () => button(admin, "Claim case"));
    await admin.getByLabel("Case action").selectOption("resolve");
    await admin.getByLabel("Shared message").fill("Service reviewed with both parties");
    await save(admin, "/" + caseId + "/resolve", () => button(admin, "Share decision"));
    await button(admin, "Show decisions");
    await button(admin, "Case " + caseId);
    await text(admin, "Service reviewed with both parties").waitFor();
  });
  step("Customer • appeal a decision without changing the paid receipt", async () => {
    await customer.reload();
    await button(customer, "Case " + caseId);
    await text(customer, "Service reviewed with both parties").waitFor();
    assert.equal(await customer.getByText("Chef confidential response").count(), 0);
    await customer.getByLabel("Private message").fill("Please review independently");
    const appealed = await save(customer, "/" + caseId + "/appeal", () => button(customer, "Send privately"));
    assert.equal(appealed.state, "Appealed");
    const current = await orders.findOne({ _id: order._id });
    assert.equal(current.status, "Completed");
    assert.ok(current.isPaid && current.paymentStatus === "Completed" && current.receipt.number);
  });
  // Reuse the third isolated browser after the last admin task.
  const partner = admin;
  const teamName = "The Sunday Kitchen";
  const listing = page => page.locator(".cc-card").filter({ hasText: teamName });
  step("Chef • create a private team and invite another verified chef", async () => {
    await button(admin, "Logout");
    await admin.waitForURL("**/admin-login");
    await partner.goto("/signup");
    await partner.selectOption("[name=role]", "Chef");
    const email = "partner@example.test";
    await fields(partner, { name: "Chef Partner", email, password: randomUUID().slice(0, 7) + "Aa1!", location: "Tokyo" });
    await save(partner, "/auth/signup");
    await partner.waitForURL("**/chef/**");
    // Only the second chef's eligibility and schedule are seeded. All team actions use the UI.
    const account = await users.findOne({ email });
    const lead = await users.findOne({ _id: cook._id });
    await users.updateOne({ _id: account._id }, { $set: { isVerified: true, isAvailable: true, schedule: lead.schedule } });
    await db.collection("professionals").insertOne({ primary: account._id, reference: randomUUID(), suspended: false,
      calendarVersion: 0, eligibilityVersion: 1, expiresAt: new Date(Date.now() + 365 * 86400000) });
    const point = await partner.request.put(api + "/chef/locations", {
      headers: { Authorization: "Bearer " + await partner.evaluate(() => sessionStorage.getItem("token")) },
      data: { revision: 0, address: "Partner base", country: "Japan", source: "manual", confirmed: true,
        latitude: 35.63, longitude: 139.7, travel: { maxKm: 10, maxMinutes: 30 } },
    });
    assert.equal(point.status(), 200);
    await chef.goto("/chef/");
    await chef.getByRole("navigation", { name: "Chef" }).getByRole("link", { name: "Teams" }).click();
    await chef.getByLabel("Team name").fill(teamName);
    await save(chef, "/chef/collaborations", () => button(chef, "Create team"));
    await text(chef, "Invite a chef").click();
    await chef.getByLabel("Verified chef’s name").fill("Chef Partner");
    await button(chef, "Search");
    await save(chef, "/invite", () => button(chef, "Invite"));
    await customer.goto("/customer/collaborations");
    await customer.getByText("No shared shifts are available yet.").waitFor();
    assert.equal(await listing(customer).count(), 0);
  });
  step("Chef • join by invitation, check mobile layout and publish shared shifts", async () => {
    await partner.goto("/chef/teams");
    await partner.setViewportSize({ width: 320, height: 700 });
    await text(partner, teamName).waitFor();
    assert.ok(await partner.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await save(partner, "/accept", () => button(partner, "Join team"));
    await text(partner, "Leave team").waitFor();
    assert.equal(await partner.getByRole("button", { name: "Publish team" }).count(), 0);
    await text(chef, "Shared shifts").waitFor();
    await save(chef, "/publish", () => button(chef, "Publish team"));
    await text(chef, "Published").waitFor();
  });
  step("Customer • choose a published team and request a shared visit", async () => {
    await customer.reload();
    await listing(customer).getByRole("button", { name: "Choose team" }).click();
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + 64 - date.getUTCDay());
    await customer.getByLabel("Visit date").fill(date.toISOString().slice(0, 10));
    await customer.getByLabel(/I confirm .* for this visit/).check();
    const request = await save(customer, "/customer/team-visits", () => button(customer, "Request team visit"));
    assert.equal(request.status, "Pending");
    assert.equal(request.address, undefined);
    assert.equal(request.chefs.length, 2);
  });
  step("Chefs • accept individually and retain the booked lineup after a teammate leaves", async () => {
    await chef.goto("/chef/order");
    await partner.goto("/chef/order");
    const respond = page => save(page, "/accept", () => listing(page).getByRole("button", { name: /^accept$/i }).click());
    const first = await respond(chef);
    assert.equal(first.status, "Pending");
    assert.equal(first.address, undefined);
    assert.equal((await respond(partner)).status, "Confirmed");
    await partner.goto("/chef/teams");
    await button(partner, "Leave team");
    await save(partner, "/leave", () => partner.getByRole("dialog").getByRole("button", { name: "Leave team" }).click());
    await customer.reload();
    await customer.getByText("No shared shifts are available yet.").waitFor();
    await listing(customer).getByText(/Confirmed/).first().waitFor();
    await partner.goto("/chef/order");
    await listing(partner).getByText(/Confirmed/).first().waitFor();
  });
  return plan;
}
