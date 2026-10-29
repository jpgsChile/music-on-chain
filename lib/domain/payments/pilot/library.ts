export type LocalLibraryEntry = {
  actorRef: string;
  assetId: string;
  orderRef: string;
  grantId: string;
  transactionHash: string;
  baseSepoliaVerified: false;
  fundingVerified: false;
};

const globalStore = globalThis as unknown as { __mocPilotLibrary?: LocalLibraryEntry[] };
const entries = (globalStore.__mocPilotLibrary ??= []);

/** A browser ownership mark never unlocks a master. */
export function masterAccessFromBrowserMark(): false {
  return false;
}

export function recordLocalLibraryGrant(entry: LocalLibraryEntry): void {
  if (entry.fundingVerified !== false || entry.baseSepoliaVerified !== false) {
    throw new Error("LIBRARY_SCOPE");
  }
  if (entries.some((row) => row.orderRef === entry.orderRef)) return;
  entries.push(entry);
}

export function listLocalLibrary(actorRef: string): readonly LocalLibraryEntry[] {
  return entries.filter((row) => row.actorRef === actorRef);
}

export function resetLocalLibraryForTests(): void {
  entries.length = 0;
}
