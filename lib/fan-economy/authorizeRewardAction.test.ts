import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { getTranslations } from "@/lib/i18n";
import { tryClaimAction, type ActionLock } from "./actionLock";
import { authorizeRewardThenReload } from "./authorizeRewardAction";

describe("authorize reward and reload", () => {
  it("sends one authorization when two presses overlap", async () => {
    const lock: ActionLock = { current: null };
    const submit = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const reload = vi.fn(async () => undefined);

    const run = async () => {
      if (!tryClaimAction(lock, "assignment:reward")) return { ignored: true as const };
      try {
        return await authorizeRewardThenReload({ submit, reload });
      } finally {
        lock.current = null;
      }
    };

    const [first, second] = await Promise.all([run(), run()]);
    expect(first).toEqual({ ok: true, reloaded: true });
    expect(second).toEqual({ ignored: true });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("keeps the authorization confirmation before the desk reload starts", async () => {
    const order: string[] = [];
    const submit = vi.fn(async () => {
      order.push("submit");
    });
    const reload = vi.fn(async () => {
      order.push("reload");
    });

    await expect(
      authorizeRewardThenReload({
        submit,
        onSaved: () => {
          order.push("saved");
        },
        reload,
      })
    ).resolves.toEqual({ ok: true, reloaded: true });
    expect(order).toEqual(["submit", "saved", "reload"]);
  });

  it("keeps a successful authorization when the desk reload fails", async () => {
    const submit = vi.fn(async () => undefined);
    const reload = vi.fn(async () => {
      throw new Error("reload failed");
    });

    await expect(authorizeRewardThenReload({ submit, reload })).resolves.toEqual({
      ok: true,
      reloaded: false,
    });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("shows Autorizando from the first press and keeps the result next to the action", () => {
    const artist = readFileSync("components/fan-economy/CampaignDesk.tsx", "utf8");
    const es = getTranslations("es").studio.fanEconomy;
    const en = getTranslations("en").studio.fanEconomy;
    expect(artist).toContain("authorizeRewardThenReload");
    expect(artist).toContain("authorizedIds");
    expect(artist).toContain("onSaved");
    expect(artist).toContain("t.authorizingReward");
    expect(artist).toContain("t.stateRewardAuthorized");
    expect(artist).toContain("t.refreshStatus");
    expect(es.authorizingReward).toBe("Autorizando…");
    expect(en.authorizingReward).toBe("Authorizing…");
  });
});
