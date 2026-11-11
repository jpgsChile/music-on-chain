"use client";

import { StudioIdentityProvider } from "@/lib/identity/StudioIdentity";
import { useArtistProfile } from "@/lib/artist-profile/useArtistProfile";
import { StudioReleaseCatalog } from "@/components/studio/StudioReleaseCatalog";
import { StudioPageHeader } from "@/components/studio/StudioStates";

/**
 * Test-only shell: injects server-verified Actor into StudioIdentityProvider
 * and renders the shared Studio catalog (not a duplicate catalog).
 */
export function StudioHarnessClient(props: {
  actorRef: string;
  runId: string;
}) {
  return (
    <StudioIdentityProvider
      value={{ actorRef: props.actorRef, walletAddress: null }}
    >
      <HarnessBody actorRef={props.actorRef} runId={props.runId} />
    </StudioIdentityProvider>
  );
}

function HarnessBody(props: { actorRef: string; runId: string }) {
  const { profile, loading } = useArtistProfile(undefined, props.actorRef);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <StudioPageHeader
        eyebrow="Pilot harness"
        title="Synthetic Studio"
        subtitle="DEV-only identity context for G5 browser isolation preparation."
      />
      <p
        className="mb-2 text-xs text-foreground/45"
        data-testid="studio-harness-actor"
        data-actor-ref={props.actorRef}
        data-run-id={props.runId}
      >
        Actor verified for run {props.runId}
      </p>
      <p
        className="mb-4 text-xs text-foreground/45"
        data-testid="studio-harness-profile"
        data-profile-id={profile?.id ?? ""}
        data-profile-loading={loading ? "1" : "0"}
      >
        {profile?.id ? `Profile ${profile.id}` : loading ? "Profile loading" : "Profile absent"}
      </p>
      <StudioReleaseCatalog harnessMode />
    </div>
  );
}
