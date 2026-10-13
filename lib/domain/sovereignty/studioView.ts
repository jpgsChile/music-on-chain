export type StudioClaimView = {
  id: string;
  actorRef: string;
  objectKind: string;
  objectId: string;
  kind: string;
  statement: string;
  version: number;
  state: string;
  versionHash: string;
  legalTitle: false;
  parties: { actorRef: string }[];
  consents: { actorRef: string; payloadHash: string; version: number }[];
};

export function groupStudioClaims(claims: StudioClaimView[], sessionActorRef: string) {
  return {
    declarations: claims.filter((claim) => claim.actorRef === sessionActorRef),
    pendingConsent: claims.filter(
      (claim) =>
        claim.state === "PENDING_CONSENT" &&
        claim.parties.some((party) => party.actorRef === sessionActorRef) &&
        !claim.consents.some(
          (consent) => consent.actorRef === sessionActorRef && consent.payloadHash === claim.versionHash
        )
    ),
    accepted: claims.filter((claim) => claim.state === "ACCEPTED"),
    disputed: claims.filter((claim) => claim.state === "DISPUTED"),
  };
}
