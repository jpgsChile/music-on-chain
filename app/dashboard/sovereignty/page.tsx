"use client";

import { useEffect, useState } from "react";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import { groupStudioClaims, type StudioClaimView } from "@/lib/domain/sovereignty/studioView";
import { StudioEmptyState, StudioLoading, StudioPageHeader } from "@/components/studio/StudioStates";

type AgreementView = {
  id: string;
  state: string;
  versionHash: string;
  legalTitle: false;
  claimIds: string[];
};

type DisputeView = {
  id: string;
  claimId: string;
  state: string;
  reason: string;
  settlementEffect: "NONE";
  legalTitle: false;
  events: { id: string; toState: string }[];
};

type Overview = {
  actorRef: string;
  legalTitle: false;
  claims: StudioClaimView[];
  agreements: AgreementView[];
  disputes: DisputeView[];
};

const KINDS = ["composition", "master", "performance", "production"] as const;

export default function StudioSovereigntyPage() {
  const locale = useLocale();
  const t = getTranslations(locale).studio.sovereignty;
  const [overview, setOverview] = useState<Overview | null>(null);
  const [objectId, setObjectId] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("composition");
  const [statement, setStatement] = useState("");
  const [parties, setParties] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const emptyOverview: Overview = { actorRef: "", legalTitle: false, claims: [], agreements: [], disputes: [] };

  function applyOverview(res: Response, data: { value?: Overview } | null) {
    if (res.status === 401) {
      setSessionExpired(true);
      setLoadError(false);
      setOverview(emptyOverview);
      return;
    }
    if (res.ok && data?.value) {
      setSessionExpired(false);
      setLoadError(false);
      setOverview(data.value);
      return;
    }
    setSessionExpired(false);
    setLoadError(true);
    setOverview(emptyOverview);
  }

  async function load() {
    const res = await fetch("/api/studio/sovereignty");
    const data = await res.json().catch(() => null);
    applyOverview(res, data);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/studio/sovereignty")
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        return { res, data };
      })
      .then(({ res, data }) => {
        if (!cancelled) applyOverview(res, data);
      })
      .catch(() => {
        if (!cancelled) {
          setSessionExpired(false);
          setLoadError(true);
          setOverview(emptyOverview);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function noticeFor(status: number) {
    if (status === 401) return t.sessionExpired;
    if (status === 403) return t.forbidden;
    if (status === 409) return t.conflict;
    if (status === 429) return t.rateLimited;
    return t.failed;
  }

  async function post(body: unknown) {
    setNotice(null);
    const res = await fetch("/api/studio/sovereignty", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setNotice(noticeFor(res.status));
      if (res.status === 401) setSessionExpired(true);
      return null;
    }
    await load();
    return data;
  }

  if (overview == null) return <StudioLoading label={t.loading} />;

  const groups = groupStudioClaims(overview.claims, overview.actorRef);
  const acceptedAgreements = overview.agreements.filter((agreement) => agreement.state === "ACCEPTED");
  const statusLabel = (state: string) => t.status[state as keyof typeof t.status] ?? state;

  return (
    <div>
      <StudioPageHeader eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
      {sessionExpired ? (
        <p role="alert" className="mb-4 text-sm text-foreground/70">
          {t.sessionExpired}
        </p>
      ) : null}
      {loadError ? (
        <p role="alert" className="mb-4 text-sm text-foreground/70">
          {t.failed}
        </p>
      ) : null}
      <p role="note" className="mb-8 rounded-xl border border-border bg-background/80 px-4 py-3 text-sm text-foreground/70">
        {t.notLegal}
      </p>
      {notice ? (
        <p role="alert" className="mb-4 text-sm text-foreground/70">
          {notice}
        </p>
      ) : null}

      <section className="mb-10 rounded-2xl border border-border p-5">
        <h2 className="text-lg font-semibold text-foreground">{t.declareTitle}</h2>
        <form
          className="mt-4 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void post({ action: "declare", objectKind: "music_release", objectId, kind, statement });
          }}
        >
          <label className="grid gap-1 text-sm text-foreground/70">
            {t.objectId}
            <input
              className="rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              value={objectId}
              onChange={(event) => setObjectId(event.target.value)}
            />
          </label>
          <label className="grid gap-1 text-sm text-foreground/70">
            {t.kind}
            <select
              className="rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              value={kind}
              onChange={(event) => setKind(event.target.value as (typeof KINDS)[number])}
            >
              {KINDS.map((item) => (
                <option key={item} value={item}>
                  {t.kinds[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm text-foreground/70">
            {t.statement}
            <textarea
              className="min-h-24 rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              value={statement}
              onChange={(event) => setStatement(event.target.value)}
            />
          </label>
          <button type="submit" className="w-fit rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background">
            {t.declareCta}
          </button>
        </form>
      </section>

      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold text-foreground">{t.myTitle}</h2>
        {groups.declarations.length === 0 ? (
          <StudioEmptyState title={t.emptyTitle} description={t.emptyDesc} />
        ) : (
          <ul className="grid gap-3">
            {groups.declarations.map((claim) => (
              <li key={claim.id} className="rounded-2xl border border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-foreground">{claim.statement}</p>
                  <span className="rounded-full bg-accent/15 px-3 py-1 text-xs text-accent">{statusLabel(claim.state)}</span>
                </div>
                <p className="mt-2 text-sm text-foreground/55">
                  {claim.objectId} · {t.kinds[claim.kind as keyof typeof t.kinds] ?? claim.kind}
                </p>
                <p className="mt-2 break-all text-xs text-foreground/55">
                  {t.versionLabel} {claim.version} · {claim.versionHash}
                </p>
                {claim.state === "DECLARED" ? (
                  <form
                    className="mt-3 flex flex-col gap-2 sm:flex-row"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const invited = (parties[claim.id] ?? "")
                        .split(",")
                        .map((party) => party.trim())
                        .filter(Boolean);
                      void post({ action: "invite", claimId: claim.id, parties: invited });
                    }}
                  >
                    <input
                      className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      aria-label={t.parties}
                      placeholder={t.parties}
                      value={parties[claim.id] ?? ""}
                      onChange={(event) => setParties((current) => ({ ...current, [claim.id]: event.target.value }))}
                    />
                    <button type="submit" className="rounded-lg border border-border px-3 py-2 text-sm">
                      {t.inviteCta}
                    </button>
                  </form>
                ) : null}
                {claim.state === "PENDING_CONSENT" || claim.state === "ACCEPTED" ? (
                  <label className="mt-3 flex items-center gap-2 text-sm text-foreground/70">
                    <input
                      type="checkbox"
                      checked={selected.includes(claim.id)}
                      onChange={(event) =>
                        setSelected((current) =>
                          event.target.checked ? [...current, claim.id] : current.filter((id) => id !== claim.id)
                        )
                      }
                    />
                    {t.agreementCta}
                  </label>
                ) : null}
                {claim.state !== "DRAFT" && claim.state !== "SUPERSEDED" ? (
                  <form
                    className="mt-3 flex flex-col gap-2 sm:flex-row"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void post({ action: "dispute", claimId: claim.id, reason: reasons[claim.id] ?? "" });
                    }}
                  >
                    <input
                      className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      aria-label={t.disputeReason}
                      placeholder={t.disputeReason}
                      value={reasons[claim.id] ?? ""}
                      onChange={(event) => setReasons((current) => ({ ...current, [claim.id]: event.target.value }))}
                    />
                    <button type="submit" className="rounded-lg border border-border px-3 py-2 text-sm">
                      {t.disputeCta}
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {selected.length > 0 ? (
          <button
            type="button"
            className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background"
            onClick={() => void post({ action: "agreement", claimIds: selected })}
          >
            {t.agreementCta}
          </button>
        ) : null}
      </section>

      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold text-foreground">{t.pendingTitle}</h2>
        {groups.pendingConsent.length === 0 ? (
          <p className="text-sm text-foreground/55">{t.pendingEmpty}</p>
        ) : (
          <ul className="grid gap-3">
            {groups.pendingConsent.map((claim) => (
              <li key={claim.id} className="rounded-2xl border border-border p-4">
                <p className="font-medium text-foreground">{claim.statement}</p>
                <p className="mt-1 text-xs text-accent">{statusLabel(claim.state)}</p>
                <p className="mt-2 break-all text-xs text-foreground/55">
                  {t.versionLabel} {claim.version} · {claim.versionHash}
                </p>
                <p className="mt-2 text-sm text-foreground/70">{t.consentHint}</p>
                <button
                  type="button"
                  className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background"
                  onClick={() => void post({ action: "consent", claimId: claim.id, payloadHash: claim.versionHash })}
                >
                  {t.consentCta}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold text-foreground">{t.acceptedTitle}</h2>
        {groups.accepted.length === 0 && acceptedAgreements.length === 0 ? (
          <p className="text-sm text-foreground/55">{t.acceptedEmpty}</p>
        ) : (
          <ul className="grid gap-3">
            {groups.accepted.map((claim) => (
              <li key={claim.id} className="rounded-2xl border border-border p-4">
                <p className="font-medium text-foreground">{claim.statement}</p>
                <p className="mt-1 text-xs text-accent">{statusLabel("ACCEPTED")}</p>
              </li>
            ))}
            {overview.agreements
              .filter((agreement) => agreement.state === "PENDING_CONSENT" || agreement.state === "ACCEPTED")
              .map((agreement) => (
                <li key={agreement.id} className="rounded-2xl border border-border p-4">
                  <p className="text-sm text-foreground/70">{statusLabel(agreement.state)}</p>
                  <p className="mt-2 break-all text-xs text-foreground/55">
                    {t.versionLabel} · {agreement.versionHash}
                  </p>
                  <p className="mt-1 text-xs text-foreground/45">{t.notLegal}</p>
                  {agreement.state === "PENDING_CONSENT" ? (
                    <button
                      type="button"
                      className="mt-3 rounded-lg border border-border px-3 py-2 text-sm"
                      onClick={() => void post({ action: "close", agreementId: agreement.id })}
                    >
                      {t.closeCta}
                    </button>
                  ) : null}
                </li>
              ))}
          </ul>
        )}
      </section>

      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold text-foreground">{t.disputeTitle}</h2>
        {overview.disputes.length === 0 && groups.disputed.length === 0 ? (
          <p className="text-sm text-foreground/55">{t.disputeEmpty}</p>
        ) : (
          <ul className="grid gap-3">
            {overview.disputes.map((dispute) => (
              <li key={dispute.id} className="rounded-2xl border border-border p-4">
                <p className="font-medium text-foreground">{dispute.reason}</p>
                <p className="mt-1 text-xs text-accent">
                  {t.disputeStates[dispute.state as keyof typeof t.disputeStates] ?? statusLabel("DISPUTED")}
                </p>
                <p className="mt-1 text-xs text-foreground/45">{dispute.events.length}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-border p-5">
        <button
          type="button"
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background"
          onClick={() => {
            void (async () => {
              const data = await post({ action: "export" });
              const files = data?.value?.files;
              if (!files || typeof files !== "object") return;
              const blob = new Blob([JSON.stringify(files)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = "sovereignty-export.json";
              link.click();
              URL.revokeObjectURL(url);
              setExportNote(`${t.exportReady} ${t.exportAmounts}`);
            })();
          }}
        >
          {t.exportCta}
        </button>
        {exportNote ? (
          <p role="status" className="mt-3 text-sm text-foreground/70">
            {exportNote}
          </p>
        ) : null}
      </section>
    </div>
  );
}
