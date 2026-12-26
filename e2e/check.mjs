import { gzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { publish } from "./summary.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
process.chdir(here);
const folder = resolve("reports");
mkdirSync(folder, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "chefconnect-check-"));
const started = Date.now();
const rows = [];
const git = (...args) => spawnSync("git", args, { encoding: "utf8" }).stdout?.trim();
const revision = (git("rev-parse", "--short", "HEAD") || "unknown revision") +
  (git("status", "--porcelain", "--", "..") ? " (local changes)" : "");
const duration = start => Number(((Date.now() - start) / 1000).toFixed(2));
const run = (args, options = {}) => spawnSync(process.execPath, args, {
  cwd: here, timeout: 600000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...options,
});
function record(group, title, status, time, reason = "") {
  rows.push({ group, title, status, seconds: duration(time), reason });
  console.log(status, title, reason);
}
function suite(file, group) {
  console.log("Running", file);
  const start = Date.now();
  const result = run(["--test", "--test-timeout=300000", "--test-reporter=./checks-reporter.mjs", file], {
    env: { ...process.env, test_pwd: randomBytes(24).toString("hex") },
  });
  const before = rows.length;
  for (const line of (result.stdout || "").split("\n").filter(Boolean)) {
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (!["PASS","FAIL","SKIPPED"].includes(row.status)) continue;
    rows.push({ group, ...row, source: file + (row.line ? ":" + row.line : "") });
    console.log(row.status, row.title, row.reason);
  }
  if (rows.length === before || (result.status !== 0 && !rows.slice(before).some(r => r.status === "FAIL"))) {
    record(group, file, "FAIL", start, "Suite interrupted or no results. Run node --test " + file + " from e2e.");
  }
}
function browser() {
  const group = "Browser journey";
  const start = Date.now();
  const build = join(work, "build");
  console.log("Building the current React source…");
  const result = run(["node_modules/vite/bin/vite.js", "build", "--outDir", build], {
    cwd: resolve("../frontend"), env: { ...process.env, VITE_API_ORIGIN: "http://localhost:8080" }, stdio: "inherit",
  });
  const built = result.status === 0 && existsSync(join(build, "index.html"));
  record("Build", "React production build", built ? "PASS" : "FAIL", start,
    built ? "" : "Check frontend dependencies and compiler output.");
  if (!built) return record(group, "Full journey", "SKIPPED", Date.now(), "Build failed");
  // Include Vite's module preloads as well as the entry script.
  const html = readFileSync(join(build, "index.html"), "utf8");
  const entry = new Set(Array.from(html.matchAll(/(?:src|href)="\/static\/js\/([\w.-]+\.js)"/g), m => m[1]));
  const scripts = readdirSync(join(build, "static/js")).filter(name => name.endsWith(".js"));
  const gzipKiB = names => Math.round([...names].reduce((bytes, name) =>
    bytes + gzipSync(readFileSync(join(build, "static/js", name))).length, 0) / 1024);
  const deferred = scripts.length - entry.size;
  record("Performance", "Initial JS " + gzipKiB(entry) + " KiB gzip, all JS " +
    gzipKiB(scripts) + " KiB gzip, " + deferred + " deferred files",
    entry.size && deferred > 0 ? "PASS" : "FAIL", Date.now(),
    entry.size && deferred > 0 ? "" : "Check Vite entry paths and route splitting.");
  const chromium = process.env.E2E_CHROMIUM || run(["-p", "require('playwright').chromium.executablePath()"]).stdout?.trim();
  if (!chromium || !existsSync(chromium)) {
    if (process.env.E2E_CHROMIUM || run(["node_modules/playwright/cli.js", "install", "chromium"], { stdio: "inherit" }).status !== 0) {
      record("Setup", "Chromium", "FAIL", start, "Check the browser installation or E2E_CHROMIUM");
      return record(group, "Full journey", "SKIPPED", Date.now(), "Chromium unavailable");
    }
  }
  const time = Date.now();
  const resultFile = join(work, "last-run.json");
  const flow = run(["run.mjs", "--generated", "--headless"], {
    stdio: "inherit", env: { ...process.env, CHEF_TEST_BUILD: build, CHEF_REPORT_DIR: work },
  });
  const report = existsSync(resultFile) && JSON.parse(readFileSync(resultFile, "utf8"));
  for (const row of report.results || []) {
    const status = row.status === "FAILED" ? "FAIL" : row.status;
    rows.push({ ...row, group, status, reason: status === "SKIPPED" ? "Earlier browser step failed" : row.reason });
  }
  if (!report.results?.length || ((!report.passed || flow.status !== 0) && !report.results.some(r => r.status === "FAILED"))) {
    record(group, "Browser startup or cleanup", "FAIL", time, "Check Chromium, API startup and MongoDB");
  }
}
try {
  const units = readdirSync("../backend/test").filter(f => f.endsWith(".test.js"));
  const apis = readdirSync(".").filter(f => f.endsWith(".test.cjs"));
  if (!units.length) record("Backend", "Test discovery", "FAIL", started, "No backend tests found");
  if (!apis.length) record("API", "Test discovery", "FAIL", started, "No API tests found");
  for (const file of units) suite("../backend/test/" + file, "Backend");
  for (const file of apis) suite(file, file === "theme.test.cjs" ? "Frontend" : "API · " + file.split(".")[0]);
  browser();
} catch (error) {
  record("Runner", "Run interrupted", "FAIL", started, "Check terminal for details");
  console.error(error.name, error.code);
} finally {
  const status = publish(folder, { revision, date: new Date(started).toISOString(),
    runtime: process.platform + " · Node " + process.version, seconds: duration(started) }, rows);
  process.exitCode = status === "PASS" ? 0 : 1;
  rmSync(work, { recursive: true, force: true });
}
