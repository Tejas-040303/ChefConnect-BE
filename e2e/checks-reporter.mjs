// Don't serialize assertion values, stack traces, application logs or absolute paths.
export default async function* checks(source) {
  for await (const { type, data } of source) {
    if (type !== "test:pass" && type !== "test:fail") continue;
    const error = data.details.error;
    const status = data.skip || data.todo ? "SKIPPED" : error || type === "test:fail" ? "FAIL" : "PASS";
    const title = /[\\/]/.test(data.name) ? "Load test file" : data.name;
    const code = error?.cause?.code;
    const reason = status === "SKIPPED" ? "Skipped by test suite" :
      !error ? "" : error.failureType === "subtestsFailed" ? "One or more subtests failed" :
      code === "ERR_ASSERTION" ? "Assertion failed" :
      code === "MODULE_NOT_FOUND" ? "Missing dependency" : "Test or setup error";
    yield JSON.stringify({ title, status, reason, line: data.line,
      seconds: Number((data.details.duration_ms / 1000).toFixed(2)) }) + "\n";
  }
}
