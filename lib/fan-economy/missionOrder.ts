const STATE_RANK: Record<string, number> = {
  active: 0,
  "evidence-submitted": 1,
  verified: 2,
  rejected: 3,
};

export function orderFanAssignments<T extends { id: string; state: string; createdAt?: string | null }>(
  assignments: T[],
  acceptedId?: string | null
): T[] {
  return [...assignments].sort((left, right) => {
    if (acceptedId) {
      const acceptedDelta = Number(right.id === acceptedId) - Number(left.id === acceptedId);
      if (acceptedDelta !== 0) return acceptedDelta;
    }
    const rankDelta = (STATE_RANK[left.state] ?? 4) - (STATE_RANK[right.state] ?? 4);
    if (rankDelta !== 0) return rankDelta;
    return (right.createdAt ?? "").localeCompare(left.createdAt ?? "");
  });
}
