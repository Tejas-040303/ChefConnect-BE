import { join } from "node:path";
import { writeFileSync } from "node:fs";
const folder = process.env.CHEF_REPORT_DIR || ".";

// Only fixed scenario names and timing data belong in shareable reports.
export function report(results, passed) {
  const date = new Date().toISOString();
  const data = results.map(({ title, status, start, end, reason, source }) => ({
    title,
    status, reason, source,
    seconds: Math.round(((end ?? Date.now()) - start) / 100) / 10,
  }));
  writeFileSync(
    join(folder, "last-run.json"),
    JSON.stringify({ date, passed, results: data }, null, 2),
  );
  const rows = data.map(({ title, status, seconds, reason }, i) => {
    const [role, action] = title.split(" • ");
    return `<li><small>${String(i + 1).padStart(2, "0")}</small>
      <div><strong class="${role}">${role}</strong><br>${action}${reason ? " — " + reason : ""}</div>
      <small>${seconds.toFixed(1)}s</small><b class="${status}">${status}</b></li>`;
  });
  writeFileSync(
    join(folder, "last-run.html"),
    `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>ChefConnect | Checkout test</title>
  <style>
  *{box-sizing:border-box} body{background:#f5f4ef;color:#172e2b;font:16px/1.5 system-ui;margin:0}
  main{max-width:740px;margin:40px auto;padding:0 16px} h1{font-size:clamp(25px,5vw,38px);letter-spacing:-1px;margin:10px 0}
  header{border-top:5px solid #be552e;padding-top:18px} small{color:#526565;font-variant-numeric:tabular-nums}
  ol{padding:0;background:white;border-radius:14px;overflow:hidden;border:1px solid #d9dfdb}
  li{display:grid;grid-template-columns:24px 1fr auto auto;gap:12px;align-items:center;padding:14px;border-bottom:1px solid #e7ebe9}
  li:last-child{border:none}strong,b{font-size:12px;text-transform:uppercase;letter-spacing:1px}
  .Chef{color:#a74616}.Customer{color:#126455}.PASS{color:#146042;background:#e1f6ea}
  .SKIPPED{color:#566069;background:#eee}.FAILED{color:#9e2323;background:#ffe4df}b{padding:4px 8px;border-radius:6px}
  </style><main><header><strong>ChefConnect / Browser test</strong>
  <h1>${passed ? "Cash checkout passed" : "Checkout test stopped"}</h1>
  <small>${date} · ${data.filter((r) => r.status === "PASS").length} steps passed</small>
  <p>Disposable test database · Simulated cash payment · No funds moved</p></header>
  <ol>${rows.join("")}</ol>${!passed ? "<p>See the terminal for the failure. Later steps did not run.</p>" : ""}
  </main></html>`,
  );
}
