import { describe, expect, it } from "vitest";
import {
  assertEphemeralDatabaseName,
  assertSimulationPermitted,
  assertSimulationTarget,
} from "@/lib/domain/payments/simulation/guard";
import { simulationError } from "@/lib/domain/payments/simulation/http";
import { assertSimulationRateLimit, resetSimulationRateLimit } from "@/lib/domain/payments/simulation/rateLimit";

const ENV = {
  NODE_ENV: "test",
  MOC_PAY_SIMULATION: "1",
  MOC_PAY_SIMULATION_EPHEMERAL: "1",
  MOC_SETTLEMENT_ADAPTER: "mock",
  MOC_PAY_SIMULATION_DB_NAME: "moc_p4",
  MOC_PAY_SIMULATION_DATABASE_URL: "postgresql://moc@127.0.0.1:55432/moc_p4?application_name=moc_pay_simulation",
};

describe("simulation guard", () => {
  it("rejects production, Base, and an unnamed adapter", () => {
    expect(() => assertSimulationPermitted({ ...ENV, NODE_ENV: "production" })).toThrow("SIMULATION_FORBIDDEN");
    expect(() => assertSimulationPermitted({ ...ENV, VERCEL_ENV: "production" })).toThrow("SIMULATION_FORBIDDEN");
    expect(() => assertSimulationPermitted({ ...ENV, MOC_SETTLEMENT_ADAPTER: "base" })).toThrow("SIMULATION_FORBIDDEN");
    expect(() => assertSimulationPermitted({ ...ENV, MOC_SETTLEMENT_ADAPTER: "staging" })).toThrow("SIMULATION_FORBIDDEN");
    expect(() => assertSimulationPermitted({ ...ENV, MOC_PAY_SIMULATION_EPHEMERAL: undefined })).toThrow("SIMULATION_DISABLED");
  });

  it("rejects shared database names that only share the moc_p prefix", () => {
    expect(() => assertEphemeralDatabaseName("moc_p4")).not.toThrow();
    expect(() => assertEphemeralDatabaseName("moc_payments")).toThrow("SIMULATION_DATABASE_FORBIDDEN");
    expect(() => assertEphemeralDatabaseName("moc_production")).toThrow("SIMULATION_DATABASE_FORBIDDEN");
    expect(() => assertEphemeralDatabaseName("postgres")).toThrow("SIMULATION_DATABASE_FORBIDDEN");
  });

  it("fails closed when the declared target is missing, remote, or disagrees with DATABASE_URL", () => {
    expect(() => assertSimulationTarget({ ...ENV, MOC_PAY_SIMULATION_DB_NAME: undefined })).toThrow(
      "SIMULATION_DATABASE_FORBIDDEN"
    );
    expect(() =>
      assertSimulationTarget({
        ...ENV,
        MOC_PAY_SIMULATION_DATABASE_URL: "postgresql://moc@db.internal:5432/moc_p4",
      })
    ).toThrow("SIMULATION_DATABASE_FORBIDDEN");
    expect(() =>
      assertSimulationTarget({
        ...ENV,
        DATABASE_URL: "postgresql://app@db.internal:5432/neondb",
      })
    ).toThrow("SIMULATION_DATABASE_FORBIDDEN");
    expect(() => assertSimulationTarget(ENV)).not.toThrow();
  });

  it("hides driver errors and limits repeated writes", async () => {
    const hidden = simulationError(new Error("password=secret host=db.internal"));
    expect(hidden.status).toBe(500);
    expect((await hidden.json()).error).toBe("SIMULATION_FAILED");
    resetSimulationRateLimit();
    for (let hit = 0; hit < 30; hit += 1) assertSimulationRateLimit("moc:actor:fan", 1_000);
    expect(() => assertSimulationRateLimit("moc:actor:fan", 1_000)).toThrow("RATE_LIMITED");
    const limited = simulationError(new Error("RATE_LIMITED"));
    expect(limited.status).toBe(429);
  });
});
