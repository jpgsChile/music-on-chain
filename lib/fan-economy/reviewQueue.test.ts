import { describe, expect, it, vi } from "vitest";
import { tryClaimAction, type ActionLock } from "./actionLock";
import { reviewEvidenceOnce } from "./reviewAction";
import { mergeReviewQueue, reviewTargetAt, type HeldReview } from "./reviewQueue";

type Card = { assignment: { id: string }; mission: string };

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function card(id: string): Card {
  return { assignment: { id }, mission: id };
}

async function decideAtSlot(input: {
  cards: Card[];
  held: HeldReview<Card>[];
  order: string[];
  slot: number;
  lock: ActionLock;
  posts: string[];
  delayMs: number;
}) {
  const queue = mergeReviewQueue(input.cards, input.held, input.order);
  const target = reviewTargetAt(queue.cards, input.slot);
  if (!target?.actionable) {
    return { queue, posted: false };
  }
  if (!tryClaimAction(input.lock, target.assignmentId)) {
    return { queue, posted: false };
  }
  const outcome = await reviewEvidenceOnce({
    assignmentId: target.assignmentId,
    lock: input.lock,
    held: true,
    submit: async () => {
      await delay(input.delayMs);
      input.posts.push(target.assignmentId);
    },
    reload: async () => undefined,
  });
  const nextHeld =
    outcome.ok && !outcome.ignored
      ? [
          ...input.held,
          {
            assignmentId: target.assignmentId,
            outcome: "accepted" as const,
            reloaded: outcome.reloaded,
            item: card(target.assignmentId),
          },
        ]
      : input.held;
  const remaining = input.cards.filter((item) => item.assignment.id !== target.assignmentId);
  return {
    queue: mergeReviewQueue(remaining, nextHeld, queue.order),
    posted: Boolean(outcome.ok && !outcome.ignored),
    held: nextHeld,
    remaining,
  };
}

describe("artist review queue pointer", () => {
  it("keeps the confirmation on the decided card so the same slot is no longer an action", () => {
    const first = mergeReviewQueue([card("assignment:first"), card("assignment:second")], [], []);
    expect(reviewTargetAt(first.cards, 0)).toEqual({ assignmentId: "assignment:first", actionable: true });

    const after = mergeReviewQueue(
      [card("assignment:second")],
      [
        {
          assignmentId: "assignment:first",
          outcome: "accepted",
          reloaded: true,
          item: card("assignment:first"),
        },
      ],
      first.order
    );

    expect(after.cards.map((row) => row.assignmentId)).toEqual(["assignment:first", "assignment:second"]);
    expect(reviewTargetAt(after.cards, 0)).toEqual({ assignmentId: "assignment:first", actionable: false });
    expect(reviewTargetAt(after.cards, 1)).toEqual({ assignmentId: "assignment:second", actionable: true });
  });

  it("turns two fast presses in the same slot into one POST and leaves the second delivery intact", async () => {
    const lock: ActionLock = { current: null };
    const posts: string[] = [];
    const start = [card("assignment:first"), card("assignment:second")];

    const first = await decideAtSlot({
      cards: start,
      held: [],
      order: [],
      slot: 0,
      lock,
      posts,
      delayMs: 0,
    });
    const second = await decideAtSlot({
      cards: first.remaining ?? start,
      held: first.held ?? [],
      order: first.queue.order,
      slot: 0,
      lock,
      posts,
      delayMs: 0,
    });

    expect(posts).toEqual(["assignment:first"]);
    expect(second.posted).toBe(false);
    expect(reviewTargetAt(second.queue.cards, 1)).toEqual({
      assignmentId: "assignment:second",
      actionable: true,
    });
  });

  it("turns two slow presses in the same slot into one POST and leaves the second delivery intact", async () => {
    const lock: ActionLock = { current: null };
    const posts: string[] = [];
    const submit = vi.fn(async (assignmentId: string) => {
      await delay(40);
      posts.push(assignmentId);
    });

    const first = reviewEvidenceOnce({
      assignmentId: "assignment:first",
      lock,
      submit: () => submit("assignment:first"),
      reload: async () => undefined,
    });
    const stray = reviewEvidenceOnce({
      assignmentId: "assignment:second",
      lock,
      submit: () => submit("assignment:second"),
      reload: async () => undefined,
    });

    await Promise.all([first, stray]);
    expect(posts).toEqual(["assignment:first"]);
    expect(submit).toHaveBeenCalledTimes(1);

    const after = mergeReviewQueue(
      [card("assignment:second")],
      [
        {
          assignmentId: "assignment:first",
          outcome: "accepted",
          reloaded: true,
          item: card("assignment:first"),
        },
      ],
      ["assignment:first", "assignment:second"]
    );
    expect(reviewTargetAt(after.cards, 0)?.actionable).toBe(false);
    expect(reviewTargetAt(after.cards, 1)).toEqual({
      assignmentId: "assignment:second",
      actionable: true,
    });
  });
});
