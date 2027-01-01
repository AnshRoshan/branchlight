import { stdin, stdout, stderr } from "node:process";
import { diagnosticReport, INVALID_EXPORT, MAX_EXPORT_BYTES, parseExport } from "../src/lib/diagnostic-report.ts";

if (process.argv.length !== 2 || stdin.isTTY) {
  stderr.write("Usage: node scripts/diagnostic-report.mts < local-export.json > diagnostic.json\n");
  process.exitCode = 2;
} else {
  try {
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of stdin) {
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += data.length;
      if (bytes > MAX_EXPORT_BYTES) throw new Error();
      chunks.push(data);
    }
    const report = diagnosticReport(parseExport(Buffer.concat(chunks).toString("utf8")));
    stdout.write(JSON.stringify(report, null, 2) + "\n");
  } catch {
    // Parser details can contain input. Do not print them, paths, arguments or raw data.
    stderr.write(INVALID_EXPORT + " Input limit: 32 MiB.\n");
    process.exitCode = 1;
  }
}
