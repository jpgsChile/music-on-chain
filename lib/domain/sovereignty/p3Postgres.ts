import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const exec = promisify(execFile);

/** Documented default. Connections use the URL acquired for this process. */
export const P3_POSTGRES_URL = process.env.MOC_P3_POSTGRES_URL ?? "postgresql://moc@127.0.0.1:55432/moc_p3";

let postgresUrl = process.env.MOC_P3_POSTGRES_URL?.trim() || "";
let schemaReady: Promise<void> | undefined;
let holders = 0;
let ownedContainer: string | null = null;

function connectionString() {
  if (!postgresUrl) throw new Error("BLOCKED_BY_POSTGRES");
  return postgresUrl;
}

export async function requireRealPostgres(): Promise<void> {
  const client = new pg.Client({ connectionString: connectionString() });
  try {
    await client.connect();
    const version = await client.query<{ server_version: string }>("SHOW server_version");
    if (!version.rows[0]?.server_version) throw new Error("BLOCKED_BY_POSTGRES");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (detail.startsWith("BLOCKED_BY_POSTGRES")) throw error instanceof Error ? error : new Error(detail);
    throw new Error(`BLOCKED_BY_POSTGRES: ${detail}`);
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** Starts an ephemeral Postgres when this process does not already have one. Failures stay visible. */
export async function acquireEphemeralPostgres(): Promise<void> {
  holders += 1;
  if (holders > 1 && postgresUrl) return;
  try {
    if (process.env.MOC_P3_POSTGRES_URL?.trim()) {
      postgresUrl = process.env.MOC_P3_POSTGRES_URL.trim();
      await requireRealPostgres();
      return;
    }
    if (!ownedContainer) await startDockerPostgres();
  } catch (error) {
    holders -= 1;
    throw error;
  }
}

export async function releaseEphemeralPostgres(): Promise<void> {
  if (holders <= 0) return;
  holders -= 1;
  if (holders > 0 || !ownedContainer) return;
  const name = ownedContainer;
  ownedContainer = null;
  postgresUrl = "";
  schemaReady = undefined;
  try {
    await exec("docker", ["stop", name], { timeout: 30_000 });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`BLOCKED_BY_POSTGRES: cleanup failed: ${detail}`);
  }
}

export async function ensureP3Schema(): Promise<void> {
  await requireRealPostgres();
  if (!schemaReady) schemaReady = applySchema();
  await schemaReady;
}

export function currentEphemeralPostgresUrl(): string {
  return connectionString();
}

export function ephemeralPostgresContainerName(): string | null {
  return ownedContainer;
}

export function openP3Client(): { pool: pg.Pool; prisma: PrismaClient } {
  const pool = new pg.Pool({ connectionString: connectionString(), max: 1 });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  return { pool, prisma };
}

async function startDockerPostgres(): Promise<void> {
  const port = 20_000 + (process.pid % 20_000);
  const name = `moc-p4-pg-${process.pid}`;
  await exec("docker", ["rm", "-f", name], { timeout: 30_000 }).catch(() => undefined);
  try {
    await exec(
      "docker",
      [
        "run",
        "-d",
        "--rm",
        "--name",
        name,
        "-e",
        "POSTGRES_HOST_AUTH_METHOD=trust",
        "-e",
        "POSTGRES_USER=moc",
        "-e",
        "POSTGRES_DB=moc_p4",
        "-p",
        `127.0.0.1:${port}:5432`,
        "postgres:16-alpine",
      ],
      { timeout: 60_000 }
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`BLOCKED_BY_POSTGRES: ${detail}`);
  }
  ownedContainer = name;
  postgresUrl = `postgresql://moc@127.0.0.1:${port}/moc_p4`;
  let last = "postgres did not accept connections";
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await requireRealPostgres();
      return;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  await exec("docker", ["stop", name], { timeout: 30_000 }).catch(() => undefined);
  ownedContainer = null;
  postgresUrl = "";
  throw new Error(`BLOCKED_BY_POSTGRES: ${last}`);
}

async function applySchema(): Promise<void> {
  const client = new pg.Client({ connectionString: connectionString() });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock(424242)");
    const existing = await client.query<{ name: string | null }>(`SELECT to_regclass('public."Actor"') AS name`);
    if (!existing.rows[0]?.name) {
      const root = path.resolve(__dirname, "../../../prisma/migrations");
      const sql = fs
        .readdirSync(root)
        .filter((name) => fs.existsSync(path.join(root, name, "migration.sql")))
        .sort()
        .map((name) => fs.readFileSync(path.join(root, name, "migration.sql"), "utf8"))
        .join("\n");
      await client.query(sql);
    }
    const rights = await client.query<{ name: string | null }>(`SELECT to_regclass('public."RightsClaim"') AS name`);
    if (!rights.rows[0]?.name) {
      const rightsSql = fs.readFileSync(
        path.resolve(__dirname, "../../../prisma/migrations/20261012240000_rights_persistence/migration.sql"),
        "utf8"
      );
      await client.query(rightsSql);
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(424242)").catch(() => undefined);
    await client.end();
  }
}
