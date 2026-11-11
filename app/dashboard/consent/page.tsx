"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import { useStudioIdentity } from "@/lib/identity/StudioIdentity";
import { useArtistProfile } from "@/lib/artist-profile/useArtistProfile";
import {
  OWNER_SELF_CONSENT_STATEMENT_ID,
} from "@/lib/domain/sovereignty/consent";
import {
  fetchStudioReleases,
  type StudioReleaseRow,
} from "@/lib/release/fetchStudioReleases";
import {
  StudioEmptyState,
  StudioLoading,
  StudioPageHeader,
} from "@/components/studio/StudioStates";

type ConsentBoardRow = {
  participationId: string;
  displayName: string;
  role: string;
  actorRef: string | null;
  revenueSharePercent: number;
  revenueShareBps: number | null;
  isReleaseOwner: boolean;
  consentStatus: string;
  publishEligible: boolean;
  inviteIssued: boolean;
  notes: string[];
};

type ConsentBoard = {
  releaseId: string;
  title: string;
  version: number;
  status: string;
  soloCreator: boolean;
  publishBlocked: boolean;
  rows: ConsentBoardRow[];
};

function statusLabel(
  status: string,
  t: ReturnType<typeof getTranslations>["studio"]["consent"]
): string {
  switch (status) {
    case "VERIFIED":
      return t.statusAccepted;
    case "STALE":
      return t.statusStale;
    case "LEGACY_UNVERIFIED":
      return t.statusLegacy;
    default:
      return t.statusPending;
  }
}

export default function StudioConsentPage() {
  const locale = useLocale();
  const t = getTranslations(locale).studio.consent;
  const { actorRef, walletAddress } = useStudioIdentity();
  const wallet = walletAddress ?? "";
  const { profile, loading: profileLoading } = useArtistProfile(wallet, actorRef);
  const [releases, setReleases] = useState<StudioReleaseRow[] | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [board, setBoard] = useState<ConsentBoard | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!profile?.id) {
      setReleases([]);
      return;
    }
    void fetchStudioReleases(profile.id).then((result) => {
      if (cancelled) return;
      const rows = result.ok ? result.value : [];
      setReleases(rows);
      const draft = rows.find((r) => r.status === "DRAFT");
      setSelectedId((prev) => prev || draft?.id || rows[0]?.id || "");
    });
    return () => {
      cancelled = true;
    };
  }, [profile?.id]);

  const loadBoard = useCallback(async (releaseId: string, artistProfileId: string) => {
    if (!releaseId || !artistProfileId) {
      setBoard(null);
      return;
    }
    const res = await fetch(
      `/api/releases/${encodeURIComponent(releaseId)}/consent?artistProfileId=${encodeURIComponent(artistProfileId)}`
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      setBoard(null);
      setMessage(t.loadError);
      return;
    }
    setBoard(data.value as ConsentBoard);
    setMessage(null);
  }, [t.loadError]);

  useEffect(() => {
    if (!profile?.id || !selectedId) return;
    void loadBoard(selectedId, profile.id);
  }, [profile?.id, selectedId, loadBoard]);

  async function acceptOwner(participationId: string) {
    if (!profile?.id || !selectedId) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/releases/${encodeURIComponent(selectedId)}/consent`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "accept",
          participationId,
          statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setMessage(t.acceptError);
        return;
      }
      setMessage(t.acceptOk);
      await loadBoard(selectedId, profile.id);
    } finally {
      setBusy(false);
    }
  }

  async function requestInvite(participationId: string) {
    if (!profile?.id || !selectedId) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/releases/${encodeURIComponent(selectedId)}/consent`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "request",
          participationId,
          artistProfileId: profile.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setMessage(t.requestError);
        return;
      }
      if (typeof data.value?.inviteToken === "string" && data.value.inviteToken) {
        const path = `/dashboard/join?token=${encodeURIComponent(data.value.inviteToken)}`;
        await navigator.clipboard.writeText(`${window.location.origin}${path}`);
        setMessage(t.inviteCopied);
      } else {
        setMessage(t.requestOk);
      }
      await loadBoard(selectedId, profile.id);
    } finally {
      setBusy(false);
    }
  }

  if (profileLoading || releases == null) return <StudioLoading label={t.loading} />;

  if (!profile?.id) {
    return (
      <StudioEmptyState
        title={t.emptyProfileTitle}
        description={t.emptyProfileDesc}
        ctaLabel={t.emptyProfileCta}
        ctaHref="/dashboard/settings"
      />
    );
  }

  if (!releases.length) {
    return (
      <div>
        <StudioPageHeader eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
        <StudioEmptyState
          title={t.emptyTitle}
          description={t.emptyDesc}
          ctaLabel={t.emptyCta}
          ctaHref="/dashboard/release"
        />
      </div>
    );
  }

  return (
    <div>
      <StudioPageHeader eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
      <p className="mb-4 text-sm text-foreground/60">{t.publishHint}</p>

      <label className="mb-6 block text-sm">
        <span className="mb-1 block text-foreground/70">{t.selectRelease}</span>
        <select
          className="w-full max-w-lg rounded-lg border border-foreground/15 bg-background px-3 py-2"
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
        >
          {releases.map((r) => (
            <option key={r.id} value={r.id}>
              {r.title} · {r.status}
            </option>
          ))}
        </select>
      </label>

      {message ? <p className="mb-4 text-sm text-foreground/80">{message}</p> : null}

      {board ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">{board.title}</h2>
              <p className="text-sm text-foreground/55">
                {t.versionLabel}: {board.version} · {board.status}
                {board.publishBlocked ? ` · ${t.publishBlocked}` : ` · ${t.consentComplete}`}
              </p>
            </div>
            <Link href="/dashboard/release" className="text-sm text-accent hover:underline">
              {t.backToWizard}
            </Link>
          </div>

          <ul className="divide-y divide-foreground/10 border border-foreground/10">
            {board.rows.map((row) => (
              <li key={row.participationId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-medium">
                    {row.displayName}
                    {row.isReleaseOwner ? ` · ${t.ownerBadge}` : ""}
                  </p>
                  <p className="text-sm text-foreground/55">
                    {row.role} · {row.revenueSharePercent}%
                    {row.revenueShareBps != null ? ` (${row.revenueShareBps} bps)` : ""}
                  </p>
                  <p className="text-sm text-foreground/70">
                    {statusLabel(row.consentStatus, t)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.isReleaseOwner && row.consentStatus !== "VERIFIED" ? (
                    <button
                      type="button"
                      disabled={busy || board.status !== "DRAFT"}
                      onClick={() => void acceptOwner(row.participationId)}
                      className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-background disabled:opacity-40"
                    >
                      {t.acceptOwnerCta}
                    </button>
                  ) : null}
                  {!row.isReleaseOwner && !row.inviteIssued ? (
                    <button
                      type="button"
                      disabled={busy || board.status !== "DRAFT"}
                      onClick={() => void requestInvite(row.participationId)}
                      className="rounded-lg border border-foreground/20 px-3 py-1.5 text-sm disabled:opacity-40"
                    >
                      {t.requestInviteCta}
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
