/**
 * Applied only after the simulation guard accepts the live connection.
 * Not a Prisma migration and not applied to the shared schema.
 */
export const SIMULATED_PAYMENT_DDL = [
  `CREATE TABLE IF NOT EXISTS sim_purchase_order (
    id TEXT PRIMARY KEY,
    buyer_actor_ref TEXT NOT NULL,
    release_id TEXT NOT NULL,
    work_id TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    status TEXT NOT NULL,
    gross_units TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    snapshot_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    UNIQUE (buyer_actor_ref, idempotency_key)
  )`,
  `CREATE TABLE IF NOT EXISTS sim_purchase_item (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES sim_purchase_order(id),
    release_id TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_units TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sim_payment_intent (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL UNIQUE REFERENCES sim_purchase_order(id),
    chain_id INTEGER NOT NULL,
    asset_id TEXT NOT NULL,
    token_contract TEXT,
    decimals INTEGER NOT NULL,
    atomic_units TEXT NOT NULL,
    status TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sim_payment_attempt (
    id TEXT PRIMARY KEY,
    intent_id TEXT NOT NULL REFERENCES sim_payment_intent(id),
    order_id TEXT NOT NULL REFERENCES sim_purchase_order(id),
    evidence_key TEXT NOT NULL,
    claimed_units TEXT NOT NULL,
    state TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS sim_payment_attempt_evidence_key
    ON sim_payment_attempt (evidence_key)`,
  `CREATE INDEX IF NOT EXISTS sim_payment_attempt_order
    ON sim_payment_attempt (order_id)`,
  `CREATE TABLE IF NOT EXISTS sim_payment_evidence (
    id TEXT PRIMARY KEY,
    attempt_id TEXT NOT NULL UNIQUE REFERENCES sim_payment_attempt(id),
    order_id TEXT NOT NULL REFERENCES sim_purchase_order(id),
    state TEXT NOT NULL,
    atomic_units TEXT NOT NULL,
    simulated BOOLEAN NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sim_ledger_entry (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES sim_purchase_order(id),
    account TEXT NOT NULL,
    direction TEXT NOT NULL,
    actor_ref TEXT NOT NULL DEFAULT '',
    units TEXT NOT NULL,
    asset_id TEXT NOT NULL,
    decimals INTEGER NOT NULL,
    simulation BOOLEAN NOT NULL,
    withdrawable BOOLEAN NOT NULL,
    UNIQUE (order_id, account, direction, actor_ref)
  )`,
  `CREATE INDEX IF NOT EXISTS sim_ledger_entry_order
    ON sim_ledger_entry (order_id)`,
  `CREATE TABLE IF NOT EXISTS sim_reconciliation (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES sim_purchase_order(id),
    state TEXT NOT NULL,
    detail TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sim_reconciliation_order
    ON sim_reconciliation (order_id)`,
  `CREATE TABLE IF NOT EXISTS sim_access_decision (
    order_id TEXT PRIMARY KEY REFERENCES sim_purchase_order(id),
    state TEXT NOT NULL
  )`,
];
