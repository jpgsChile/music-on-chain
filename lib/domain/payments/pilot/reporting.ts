export type ReportOrder = {
  orderRef: string;
  bandId: string;
  releaseId: string;
  status: "pending" | "failed" | "confirmed";
  gross: bigint;
  artistAmount: bigint;
  collaboratorAmount: bigint;
  mocAmount: bigint;
  txHash: string | null;
  finality: string;
};

export type SalesReport = {
  rows: ReportOrder[];
  byBand: { bandId: string; confirmedGross: bigint; count: number }[];
  anomalies: string[];
  duplicatePayments: boolean;
};

export function buildSalesReport(orders: readonly ReportOrder[]): SalesReport {
  const seen = new Set<string>();
  const anomalies: string[] = [];
  for (const row of orders) {
    if (seen.has(row.orderRef)) anomalies.push(`DUPLICATE_ORDER:${row.orderRef}`);
    seen.add(row.orderRef);
    const sum = row.artistAmount + row.collaboratorAmount + row.mocAmount;
    if (row.status === "confirmed" && sum !== row.gross) anomalies.push(`AMOUNT_ANOMALY:${row.orderRef}`);
    if (row.status === "confirmed" && !row.txHash) anomalies.push(`MISSING_EVIDENCE:${row.orderRef}`);
    if (row.status === "pending" && row.finality === "FINALITY_CONFIRMED") {
      anomalies.push(`FINALITY_WITHOUT_CONFIRMATION:${row.orderRef}`);
    }
  }
  const byBandMap = new Map<string, { bandId: string; confirmedGross: bigint; count: number }>();
  for (const row of orders) {
    if (row.status !== "confirmed") continue;
    const current = byBandMap.get(row.bandId) ?? { bandId: row.bandId, confirmedGross: 0n, count: 0 };
    current.confirmedGross += row.gross;
    current.count += 1;
    byBandMap.set(row.bandId, current);
  }
  return {
    rows: [...orders],
    byBand: [...byBandMap.values()],
    anomalies,
    duplicatePayments: anomalies.some((row) => row.startsWith("DUPLICATE_ORDER")),
  };
}
