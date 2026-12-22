import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { getTranslations } from "@/lib/i18n";
import { submitEvidenceThenReload } from "./evidenceSubmit";

describe("evidence submit and reload", () => {
  it("keeps a successful save when the desk reload fails", async () => {
    const submit = vi.fn(async () => undefined);
    const reload = vi.fn(async () => {
      throw new Error("reload failed");
    });

    await expect(submitEvidenceThenReload({ submit, reload })).resolves.toEqual({
      ok: true,
      reloaded: false,
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("keeps the saved confirmation before the desk reload starts", async () => {
    const order: string[] = [];
    const submit = vi.fn(async () => {
      order.push("submit");
    });
    const reload = vi.fn(async () => {
      order.push("reload");
    });

    await expect(
      submitEvidenceThenReload({
        submit,
        onSaved: () => {
          order.push("saved");
        },
        reload,
      })
    ).resolves.toEqual({ ok: true, reloaded: true });
    expect(order).toEqual(["submit", "saved", "reload"]);
  });

  it("reports a reload after a successful save", async () => {
    const submit = vi.fn(async () => undefined);
    const reload = vi.fn(async () => undefined);

    await expect(submitEvidenceThenReload({ submit, reload })).resolves.toEqual({
      ok: true,
      reloaded: true,
    });
  });

  it("does not reload when saving evidence fails", async () => {
    const submit = vi.fn(async () => {
      const error = new Error("failed") as Error & { code?: string };
      error.code = "EVIDENCE_URL_INVALID";
      throw error;
    });
    const reload = vi.fn(async () => undefined);

    await expect(submitEvidenceThenReload({ submit, reload })).resolves.toEqual({
      ok: false,
      code: "EVIDENCE_URL_INVALID",
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it("asks the fan to refresh after a saved delivery whose desk reload failed", () => {
    const fan = readFileSync("components/fan-economy/SupportMusic.tsx", "utf8");
    const es = getTranslations("es").studio.fanEconomy;
    const en = getTranslations("en").studio.fanEconomy;
    expect(fan).toContain("submitEvidenceThenReload");
    expect(fan).toContain("t.evidenceSaved");
    expect(fan).toContain("t.evidenceSending");
    expect(fan).toContain("t.refreshStatus");
    expect(fan).toContain("tryClaimAction");
    expect(fan).toContain("savedEvidenceIds");
    expect(fan).toContain("onSaved");
    expect(es.evidenceSaved).toBe("Evidencia guardada");
    expect(es.evidenceSending).toBe("Enviando…");
    expect(es.refreshStatus).toBe("Actualizar estado");
    expect(en.evidenceSaved).toBe("Evidence saved");
    expect(en.evidenceSending).toBe("Sending…");
    expect(en.refreshStatus).toBe("Update status");
  });
});
