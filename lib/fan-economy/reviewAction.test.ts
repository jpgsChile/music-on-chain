import { describe, expect, it, vi } from "vitest";
import { reviewEvidenceOnce, tryClaimReview, type ReviewLock } from "./reviewAction";

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("artist evidence review action", () => {
  it("sends one request when two presses overlap a slow response", async () => {
    const lock: ReviewLock = { current: null };
    const decided: string[] = [];
    const submit = vi.fn(async () => {
      await delay(40);
      decided.push("assignment:first");
    });
    const reload = vi.fn(async () => undefined);

    const first = reviewEvidenceOnce({
      assignmentId: "assignment:first",
      lock,
      submit,
      reload,
    });
    const second = reviewEvidenceOnce({
      assignmentId: "assignment:first",
      lock,
      submit,
      reload,
    });

    await expect(Promise.all([first, second])).resolves.toEqual([
      { ok: true, ignored: false, assignmentId: "assignment:first", reloaded: true },
      { ok: true, ignored: true },
    ]);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(decided).toEqual(["assignment:first"]);
  });

  it("sends one request when two presses overlap a fast response", async () => {
    const lock: ReviewLock = { current: null };
    const submit = vi.fn(async () => undefined);
    const reload = vi.fn(async () => undefined);

    const first = reviewEvidenceOnce({
      assignmentId: "assignment:first",
      lock,
      submit,
      reload,
    });
    const second = reviewEvidenceOnce({
      assignmentId: "assignment:first",
      lock,
      submit,
      reload,
    });

    await expect(Promise.all([first, second])).resolves.toEqual([
      { ok: true, ignored: false, assignmentId: "assignment:first", reloaded: true },
      { ok: true, ignored: true },
    ]);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("keeps a second press from deciding the next delivery while the first is in flight", async () => {
    const lock: ReviewLock = { current: null };
    const decided: string[] = [];
    const submitFor = (assignmentId: string) =>
      vi.fn(async () => {
        await delay(40);
        decided.push(assignmentId);
      });
    const firstSubmit = submitFor("assignment:first");
    const secondSubmit = submitFor("assignment:second");
    const reload = vi.fn(async () => undefined);

    const first = reviewEvidenceOnce({
      assignmentId: "assignment:first",
      lock,
      submit: firstSubmit,
      reload,
    });
    const stray = reviewEvidenceOnce({
      assignmentId: "assignment:second",
      lock,
      submit: secondSubmit,
      reload,
    });

    await expect(Promise.all([first, stray])).resolves.toEqual([
      { ok: true, ignored: false, assignmentId: "assignment:first", reloaded: true },
      { ok: true, ignored: true },
    ]);
    expect(firstSubmit).toHaveBeenCalledTimes(1);
    expect(secondSubmit).not.toHaveBeenCalled();
    expect(decided).toEqual(["assignment:first"]);
  });

  it("claims the first press before the slow response starts", () => {
    const lock: ReviewLock = { current: null };
    expect(tryClaimReview(lock, "assignment:first")).toBe(true);
    expect(tryClaimReview(lock, "assignment:second")).toBe(false);
    expect(lock.current).toBe("assignment:first");
  });

  it("holds the saved decision before the desk reload starts", async () => {
    const lock: ReviewLock = { current: null };
    const order: string[] = [];
    const submit = vi.fn(async () => {
      order.push("submit");
    });
    const reload = vi.fn(async () => {
      order.push("reload");
    });

    await expect(
      reviewEvidenceOnce({
        assignmentId: "assignment:first",
        lock,
        submit,
        onSaved: () => {
          order.push("saved");
        },
        reload,
      })
    ).resolves.toEqual({
      ok: true,
      ignored: false,
      assignmentId: "assignment:first",
      reloaded: true,
    });
    expect(order).toEqual(["submit", "saved", "reload"]);
  });

  it("keeps a saved decision when the desk reload fails", async () => {
    const lock: ReviewLock = { current: null };
    const submit = vi.fn(async () => undefined);
    const reload = vi.fn(async () => {
      throw new Error("reload failed");
    });

    await expect(
      reviewEvidenceOnce({
        assignmentId: "assignment:first",
        lock,
        submit,
        reload,
      })
    ).resolves.toEqual({
      ok: true,
      ignored: false,
      assignmentId: "assignment:first",
      reloaded: false,
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(lock.current).toBeNull();
  });

  it("reviews two consecutive deliveries one after another, including a slow first response", async () => {
    const lock: ReviewLock = { current: null };
    const decided: string[] = [];
    const reload = vi.fn(async () => undefined);

    const first = reviewEvidenceOnce({
      assignmentId: "assignment:first",
      lock,
      submit: async () => {
        await delay(40);
        decided.push("assignment:first");
      },
      reload,
    });
    const strayDuringSlow = reviewEvidenceOnce({
      assignmentId: "assignment:second",
      lock,
      submit: async () => {
        decided.push("assignment:second");
      },
      reload,
    });

    await expect(Promise.all([first, strayDuringSlow])).resolves.toEqual([
      { ok: true, ignored: false, assignmentId: "assignment:first", reloaded: true },
      { ok: true, ignored: true },
    ]);
    expect(decided).toEqual(["assignment:first"]);

    await expect(
      reviewEvidenceOnce({
        assignmentId: "assignment:second",
        lock,
        submit: async () => {
          decided.push("assignment:second");
        },
        reload,
      })
    ).resolves.toEqual({ ok: true, ignored: false, assignmentId: "assignment:second", reloaded: true });

    expect(decided).toEqual(["assignment:first", "assignment:second"]);
    expect(reload).toHaveBeenCalledTimes(2);
    expect(lock.current).toBeNull();
  });
});
