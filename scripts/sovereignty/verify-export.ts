import { verifyExportDirectory } from "../../lib/domain/sovereignty/verify";

const dir = process.argv[2];
const trusted = process.argv[3];
if (!dir) {
  process.stderr.write("usage: verify-export <directory> [trusted-public-key-hex]\n");
  process.exit(2);
}

const report = verifyExportDirectory(dir, trusted);
process.stdout.write(`${JSON.stringify(report)}\n`);
process.exit(report.ok ? 0 : 1);
