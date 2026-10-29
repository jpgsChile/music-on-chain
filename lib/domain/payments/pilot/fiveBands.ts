export type SyntheticBand = {
  bandId: string;
  displayName: string;
  synthetic: boolean;
  actorRef: string;
  invitationToken: string;
  wallet: string | null;
  consent: "granted" | "missing";
};

/**
 * CLEAVER is a catalog reference only. The other four bands are synthetic.
 * No real contracts, rights, or personal data are asserted here.
 */
export const FIVE_BANDS: readonly SyntheticBand[] = [
  {
    bandId: "cleaver",
    displayName: "CLEAVER",
    synthetic: false,
    actorRef: "moc:actor:pilot-cleaver-reference",
    invitationToken: "invite-cleaver-once",
    wallet: null,
    consent: "missing",
  },
  {
    bandId: "banda-norte",
    displayName: "Banda Norte",
    synthetic: true,
    actorRef: "moc:actor:pilot-banda-norte",
    invitationToken: "invite-norte-once",
    wallet: "0x1111111111111111111111111111111111111111",
    consent: "granted",
  },
  {
    bandId: "puerto-gris",
    displayName: "Puerto Gris",
    synthetic: true,
    actorRef: "moc:actor:pilot-puerto-gris",
    invitationToken: "invite-puerto-once",
    wallet: "0x2222222222222222222222222222222222222222",
    consent: "granted",
  },
  {
    bandId: "sala-vacia",
    displayName: "Sala Vacía",
    synthetic: true,
    actorRef: "moc:actor:pilot-sala-vacia",
    invitationToken: "invite-sala-once",
    wallet: "0x3333333333333333333333333333333333333333",
    consent: "granted",
  },
  {
    bandId: "estudio-lumen",
    displayName: "Estudio Lumen",
    synthetic: true,
    actorRef: "moc:actor:pilot-estudio-lumen",
    invitationToken: "invite-lumen-once",
    wallet: "0x4444444444444444444444444444444444444444",
    consent: "granted",
  },
];

export type InvitationUse = { token: string; bandId: string };

export function consumeInvitation(used: InvitationUse[], token: string, bandId: string): InvitationUse[] {
  const band = FIVE_BANDS.find((row) => row.invitationToken === token);
  if (!band || band.bandId !== bandId) throw new Error("INVITATION_INVALID");
  if (used.some((row) => row.token === token)) throw new Error("INVITATION_REUSED");
  return [...used, { token, bandId }];
}

export function assertProfileBelongsToActor(profileActorRef: string, sessionActorRef: string): void {
  if (profileActorRef !== sessionActorRef) throw new Error("PROFILE_ACTOR_MISMATCH");
}

export function assessBandReadiness(band: SyntheticBand): {
  bandId: string;
  walletReady: boolean;
  consentReady: boolean;
  sameChecklist: true;
} {
  return {
    bandId: band.bandId,
    walletReady: Boolean(band.wallet && band.wallet !== "0x0000000000000000000000000000000000000000"),
    consentReady: band.consent === "granted",
    sameChecklist: true,
  };
}
