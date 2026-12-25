import { writeFileSync } from "node:fs";
import { join } from "node:path";

const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function publish(folder, meta, rows) {
  const count = status => rows.filter(r => r.status === status).length;
  const passed = count("PASS"), failed = count("FAIL"), skipped = count("SKIPPED");
  const status = failed ? "FAIL" : skipped || !passed ? "INCOMPLETE" : "PASS";
  const heading = "ChefConnect regression report — " + status;
  const info = [meta.date, meta.revision, meta.runtime, meta.seconds + "s"].join(" · ");
  const totals = passed + " passed · " + failed + " failed · " + skipped + " skipped";
  const scope = "Temporary MongoDB. Simulated mail, image storage and cash payment. No live delivery or payment settlement checked.";
  const detail = row => [row.reason, row.source].filter(Boolean).join(" — ");
  const text = [heading, info, totals, scope, "", ...rows.map((r, i) =>
    [String(i+1).padStart(2, "0"), r.status, r.group, r.title, r.seconds + "s", detail(r)].filter(Boolean).join(" | "))];
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${heading}</title>
<style>
body{background:#f6f5ef;color:#173731;font:15px/1.55 system-ui;margin:0}
main{max-width:900px;margin:36px auto;padding:0 20px}header{border-top:6px solid #b44c24}
h1{font-size:clamp(24px,4vw,36px);line-height:1.2;margin-bottom:8px}small{color:#506761;display:block}
article{background:white;padding:12px 16px;display:grid;grid-template-columns:6em 1fr auto;gap:12px;border-bottom:1px solid #ddd;break-inside:avoid}
h2{font-size:18px;margin:24px 0 6px;break-after:avoid}b{font-size:13px}span{overflow-wrap:anywhere}
.PASS{color:#156346}.FAIL{color:#ac2516}.SKIPPED{color:#665817}
@media print{body{background:white;font-size:11px}main{margin:0}article{padding:5px}}
</style></head><body><main><header><h1>${heading}</h1><small>${escape(info)}</small>
<h2>${totals}</h2><p>${scope}</p></header>
${rows.map((r,i) => (rows[i-1]?.group !== r.group ? "<h2>"+escape(r.group)+"</h2>" : "") +
  `<article><b class="${r.status}">${r.status}</b><span>${escape(r.title)}<small>${escape(detail(r))}</small></span><small>${r.seconds}s</small></article>`).join("")}
</main></body></html>`;
  writeFileSync(join(folder, "latest.html"), html);
  writeFileSync(join(folder, "latest.txt"), text.join("\n") + "\n");
  writeFileSync(join(folder, "latest.json"), JSON.stringify({ ...meta, status, passed, failed, skipped, rows }, null, 2));
  console.log(heading, totals, "\nShare e2e/reports/latest.txt · Open e2e/reports/latest.html");
  return status;
}
