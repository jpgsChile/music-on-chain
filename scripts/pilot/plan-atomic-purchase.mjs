/**
 * Refuses every network except a local dry run, and even then it does not broadcast.
 * The reproducible plan lives in lib/domain/payments/sepolia/deployPlan.ts.
 */
const networkFlag = process.argv.indexOf("--network");
const network = networkFlag >= 0 ? process.argv[networkFlag + 1] : "";
if (network !== "local-dry-run") {
  process.stderr.write("DEPLOY_REFUSED\n");
  process.exit(2);
}
process.stdout.write(
  `${JSON.stringify({
    broadcast: false,
    deploy: false,
    reason: "USE_TYPESCRIPT_PLANNER",
    contractModified: false,
  })}\n`,
);
