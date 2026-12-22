export type HeldReview<T> = {
  assignmentId: string;
  outcome: "accepted" | "rejected";
  reason?: string | null;
  reloaded: boolean;
  item: T;
};

export type ReviewQueueCard<T> =
  | { kind: "pending"; assignmentId: string; item: T }
  | { kind: "held"; assignmentId: string; item: T; held: HeldReview<T> };

export function mergeReviewQueue<T extends { assignment: { id: string } }>(
  livePending: T[],
  heldReviews: HeldReview<T>[],
  previousOrder: string[]
): { cards: ReviewQueueCard<T>[]; order: string[] } {
  const liveById = new Map(livePending.map((item) => [item.assignment.id, item]));
  const heldById = new Map(heldReviews.map((held) => [held.assignmentId, held]));
  const order: string[] = [];

  for (const assignmentId of previousOrder) {
    if (heldById.has(assignmentId) || liveById.has(assignmentId)) order.push(assignmentId);
  }
  for (const item of livePending) {
    if (!order.includes(item.assignment.id)) order.push(item.assignment.id);
  }
  for (const held of heldReviews) {
    if (!order.includes(held.assignmentId)) order.push(held.assignmentId);
  }

  const cards: ReviewQueueCard<T>[] = [];
  for (const assignmentId of order) {
    const held = heldById.get(assignmentId);
    if (held) {
      cards.push({ kind: "held", assignmentId, item: held.item, held });
      continue;
    }
    const item = liveById.get(assignmentId);
    if (item) cards.push({ kind: "pending", assignmentId, item });
  }

  return { order, cards };
}

/** The card that stays under the pointer after a decision. */
export function reviewTargetAt<T>(
  cards: ReviewQueueCard<T>[],
  slot: number
): { assignmentId: string; actionable: boolean } | null {
  const card = cards[slot];
  if (!card) return null;
  return { assignmentId: card.assignmentId, actionable: card.kind === "pending" };
}
