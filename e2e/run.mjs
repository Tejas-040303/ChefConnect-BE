import { report } from "./report.mjs";
import { input, password } from "@inquirer/prompts";
import { chromium } from "playwright";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createRequire } from "node:module";
import { fork } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { journey } from "./journey.mjs";

const backend = createRequire(
  new URL("../backend/package.json", import.meta.url),
);
const express = backend("express");
const mongoose = backend("mongoose");
const build = resolve(process.env.CHEF_TEST_BUILD || "../frontend/build");
if (!existsSync(resolve(build, "index.html")))
  throw Error("Run npm run build in frontend first.");
const headless = process.argv.includes("--headless");
const accounts = {};
const recoverySecrets = new Set();
console.log("Disposable local accounts only. Never enter a real password.");
for (const role of ["Customer", "Chef"]) {
  const email = process.argv.includes("--generated")
    ? role.toLowerCase() + "@example.test"
    : await input({
        message: role + " signup email",
        default: role.toLowerCase() + "@example.test",
        validate: (v) =>
          (/^\S+@\S+\.\S+$/.test(v) &&
            v.toLowerCase() !== accounts.Customer?.email) ||
          "Use a distinct test email.",
      });
  const secret = process.argv.includes("--generated")
    ? "Aa!" + randomBytes(4).toString("hex")
    : await password({
        message: role + " test password (8–12, upper, lower and special)",
        mask: "*",
        validate: (v) =>
          (/^[!-~]{8,12}$/.test(v) &&
            /[A-Z]/.test(v) &&
            /[a-z]/.test(v) &&
            /[^a-zA-Z0-9]/.test(v)) ||
          "Use 8–12 characters with upper, lower and punctuation.",
      });
  accounts[role] = { email: email.toLowerCase(), password: secret };
}

const bootstrap = randomBytes(32).toString("hex");
accounts.Admin = { email: "admin@example.test", password: randomBytes(24).toString("hex") };
let mongo, api, web, apiPort;
const browsers = [],
  results = [],
  pages = [];
async function showStage(page) {
  if (headless || !results.length) return;
  const role = ["Customer", "Chef", "Admin"][pages.indexOf(page)];
  const { title } = results.at(-1);
  await page
    .evaluate(
      ({ role, title, index }) => {
        const id = "journey-progress";
        let badge = document.getElementById(id);
        if (!badge) {
          badge = document.createElement("div");
          badge.id = id;
          badge.style.cssText =
            "position:fixed;top:0;left:0;z-index:2147483647;pointer-events:none;padding:5px 10px;font:600 12px system-ui;color:white;border-radius:0 0 8px 0;";
          document.body.appendChild(badge);
        }
        badge.style.background = title.startsWith(role) ? "#126455" : "#334155";
        badge.textContent = role + " window  |  " + index + "  ·  " + title;
      },
      { role, title, index: results.length },
    )
    .catch(() => {}); // A redirect can replace the document.
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function step(title, action) {
  console.log("→", title);
  results.push({ title, status: "FAILED", start: Date.now() });
  await Promise.all(pages.map(showStage));
  await action();
  results.at(-1).status = "PASS";
  results.at(-1).end = Date.now();
  if (!headless) await pause(1000);
}
try {
  console.log("Starting temporary MongoDB (first run downloads MongoDB)...");
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { version: "7.0.24" } });
  const uri = mongo.getUri("chefconnect_e2e");
  await mongoose.connect(uri);
  const app = express();
  // The test build uses the local API origin for HTTP and WebSocket. Rewrite only
  // served JS in memory so a running development server never receives test data.
  app.get("/static/js/:asset", (req, res, next) => {
    if (!/^[a-zA-Z0-9._-]+\.js$/.test(req.params.asset)) return next();
    const source = readFileSync(resolve(build, "static/js", req.params.asset), "utf8");
    res.type("js").send(source.replaceAll("localhost:8080", "127.0.0.1:" + apiPort));
  });
  app.use(express.static(build));
  app.get("*", (req, res) => res.sendFile(resolve(build, "index.html")));
  web = app.listen(0, "127.0.0.1");
  await once(web, "listening");

  api = fork("./api.cjs", [], {
    env: {
      ...Object.fromEntries(
        ["PATH", "SystemRoot", "TEMP", "TMP"].map((k) => [k, process.env[k]]),
      ),
      NODE_ENV: "test",
      FRONTEND_URL: "http://127.0.0.1:" + web.address().port,
      ADMIN_PASSKEY: bootstrap,
      PROFESSIONAL_IDENTITY: "enforce", CAPACITY_MODE: "enforce", BOOKING_TRAVEL: "enforce",
      CHEF_COLLABORATIONS: "enforce",
      DISCOVERY_PREVIEW: "true", VISIT_RANKING: "true", VISIT_BALANCING: "true",
      PRIVATE_LOCATIONS: "true",
      CHEF_BIND_HOST: "127.0.0.1",
      PORT: "0",
      MONGO_CONN: uri,
      MONGO_DB_NAME: "chefconnect_e2e",
      JWT_SECRET: randomBytes(48).toString("hex"),
    },
    silent: true,
  });
  api.stdout.resume();
  api.stderr.resume();
  [apiPort] = await Promise.race([
    once(api, "message", { signal: AbortSignal.timeout(20000) }),
    once(api, "exit").then(() => {
      throw Error("Test API startup failed. Check backend installation.");
    }),
  ]);
  if (!Number.isInteger(apiPort) || apiPort <= 0) throw Error("Invalid test API port");
  for (const x of [0, 680, 340]) {
    const browser = await chromium.launch({
      headless,
      slowMo: headless ? 0 : 220,
      executablePath: process.env.E2E_CHROMIUM || undefined,
      args: [
        "--window-size=680,720",
        "--window-position=" + x + ",0",
      ],
    });
    browsers.push(browser);
    const page = await browser.newPage({
      viewport: null,
      // Put the chef west of UTC to catch off-by-one service dates.
      timezoneId: pages.length === 1 ? "America/Los_Angeles" : "Asia/Kolkata",
      baseURL: "http://127.0.0.1:" + web.address().port,
    });
    page.setDefaultTimeout(20000);
    page.on("dialog", (d) => d.accept());
    await page.route("**/*", (route) => {
      const u = new URL(route.request().url());
      const local =
        u.origin === "http://127.0.0.1:" + web.address().port ||
        u.origin === "http://127.0.0.1:" + apiPort;
      return local && !/\/(create_order|verify_payment)$/.test(u.pathname)
        ? route.continue()
        : route.abort();
    });
    pages.push(page);
    page.on("domcontentloaded", () => showStage(page));
  }
  const plan = journey(...pages, accounts, mongoose.connection.db, {
    api: "http://127.0.0.1:" + apiPort, bootstrap,
    nextRecovery: async () => {
      const [mail] = await once(api, "message", { signal: AbortSignal.timeout(20000) });
      const password = randomBytes(16).toString("hex") + "Aa!";
      for (const value of [mail.token, mail.otp, password])
        if (value) recoverySecrets.add(value);
      return { ...mail, password };
    },
  });
  for (const { title, action } of plan) {
    try {
      await step(title, action);
    } catch (error) {
      for (const later of plan.slice(results.length)) {
        results.push({ title: later.title, status: "SKIPPED", start: 0, end: 0 });
      }
      throw error;
    }
  }
  console.log("PASS • Cash receipt confirmed. No funds moved.");
} catch (err) {
  process.exitCode = 1;
  const failed = results.find(row => row.status === "FAILED");
  const http = /HTTP (\d{3})/.exec(err.message);
  const reason = http ? "HTTP " + http[1] : err.name === "TimeoutError" ? "Timed out waiting for a page, control or response"
    : err.code === "ERR_ASSERTION" ? "Expected result did not match" : "Browser or service error";
  if (failed) {
    failed.reason = reason;
    const location = err.stack?.match(/journey\.mjs:(\d+):/);
    if (location) failed.source = "journey.mjs:" + location[1];
  }
  let message = err.message.replaceAll(bootstrap, "[hidden]");
  for (const value of recoverySecrets) message = message.replaceAll(value, "[hidden]");
  for (const account of Object.values(accounts))
    for (const value of Object.values(account))
      message = message.replaceAll(value, "[hidden]");
  console.error(process.env.CHEF_REPORT_DIR ? reason : message.slice(0, 600));
} finally {
  if (!headless) await pause(4500);
  await Promise.all(browsers.map((b) => b.close()));
  web?.close();
  api?.kill();
  await mongoose.disconnect();
  await mongo?.stop();
  report(results, !process.exitCode);
  if (!process.env.CHEF_REPORT_DIR) console.log("Results: e2e/last-run.html");
}
