const revokedJti = new Set<string>();

export function revokePilotAudioJti(jti: string): void {
  revokedJti.add(jti);
}

export function pilotAudioRevocations(): ReadonlySet<string> {
  return revokedJti;
}
