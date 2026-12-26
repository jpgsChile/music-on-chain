"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { formatMoney } from "@/lib/domain/fanEconomy/display";
import {
  CAMPAIGN_CREATE_MONEY,
  moneyCommandFields,
  registeredCampaignMoney,
} from "@/lib/fan-economy/campaignMoney";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import { StudioEmptyState, StudioLoading, StudioPageHeader } from "@/components/studio/StudioStates";
import TestnetProof from "@/components/fan-economy/TestnetProof";
import { EvidenceBody } from "@/components/fan-economy/EvidenceBody";
import { tryClaimAction, type ActionLock } from "@/lib/fan-economy/actionLock";
import { authorizeRewardThenReload } from "@/lib/fan-economy/authorizeRewardAction";
import { createCampaignThenReload } from "@/lib/fan-economy/createCampaignAction";
import { reviewEvidenceOnce, tryClaimReview } from "@/lib/fan-economy/reviewAction";
import { mergeReviewQueue, type HeldReview } from "@/lib/fan-economy/reviewQueue";

type Money = { units: string; scale: number; asset: string };

type Desk = {
  campaigns: {
    id: string;
    title: string;
    committed: Money;
    standing: Money;
    availableToAuthorize: Money;
    accessMode?: string;
    seatLimit?: number | null;
    seatsTaken?: number;
    seatsRemaining?: number | null;
    inviteCount?: number;
    seatEstimate?: number | null;
    missions: {
      id: string;
      title: string;
      criterion: string;
      evidenceTemplate?: string;
      maximumReward: Money;
      assignments: {
        id: string;
        state: string;
        fanActorRef: string;
        participantLabel: string;
        verification: string | null;
        verificationReason?: string | null;
        verificationAt?: string | null;
        verifierActorRef?: string | null;
        evidenceId: string | null;
        evidenceText: string | null;
        reward: { id: string; remaining: Money } | null;
      }[];
    }[];
  }[];
};

function moneyLabel(money: Money) {
  return formatMoney(money.units, money.scale, money.asset);
}

function seatsCopy(template: string, remaining: number, limit: number) {
  return template.replace("{remaining}", String(remaining)).replace("{limit}", String(limit));
}

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/fan-economy", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!json.ok) {
    const error = new Error("failed") as Error & { code?: string };
    error.code = typeof json.error === "string" ? json.error : undefined;
    throw error;
  }
  return json;
}

export default function CampaignDesk({ instawardsDemo = false }: { instawardsDemo?: boolean }) {
  const locale = useLocale();
  const t = getTranslations(locale).studio.fanEconomy;
  const [desk, setDesk] = useState<Desk | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState(false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("10");
  const [missionTitle, setMissionTitle] = useState("");
  const [criterion, setCriterion] = useState("");
  const [missionAmount, setMissionAmount] = useState("5");
  const [seatLimit, setSeatLimit] = useState("");
  const [inviteFan, setInviteFan] = useState<Record<string, string>>({});
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [rejectErrorId, setRejectErrorId] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [heldReviews, setHeldReviews] = useState<
    HeldReview<{
      campaign: Desk["campaigns"][number];
      mission: Desk["campaigns"][number]["missions"][number];
      assignment: Desk["campaigns"][number]["missions"][number]["assignments"][number];
    }>[]
  >([]);
  const [authorizingId, setAuthorizingId] = useState<string | null>(null);
  const [authorizeNotice, setAuthorizeNotice] = useState<Record<string, { reloaded: boolean }>>({});
  const [creatingCampaign, setCreatingCampaign] = useState(false);
  const [createdCampaign, setCreatedCampaign] = useState<{
    id: string;
    accessMode: "open" | "invite";
    reloaded: boolean;
  } | null>(null);
  const [inviteError, setInviteError] = useState<Record<string, string>>({});
  const [inviteNotice, setInviteNotice] = useState<
    Record<string, "invited" | "already_invited" | "already_participating" | "">
  >({});
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const reviewingLock = useRef<string | null>(null);
  const authorizingLock = useRef<ActionLock["current"]>(null);
  const creatingLock = useRef<ActionLock["current"]>(null);
  const invitingLock = useRef<ActionLock["current"]>(null);
  const focusedCreatedId = useRef<string | null>(null);
  const heldReviewIds = useRef(new Set<string>());
  const authorizedIds = useRef(new Set<string>());
  const queueOrder = useRef<string[]>([]);
  const pendingReviewRef = useRef<HTMLElement | null>(null);
  const reasonInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const pendingCardHeights = useRef<Record<string, number>>({});
  const openedPendingQueue = useRef(false);
  const focusedHeldKey = useRef<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/fan-economy?view=artist", {
      credentials: "include",
      signal: AbortSignal.timeout(8000),
    });
    const json = await response.json();
    if (!json.ok || !Array.isArray(json.campaigns)) throw new Error("failed");
    setDesk(json);
    setPhase("ready");
  }, []);

  useEffect(() => {
    let active = true;
    load().catch(() => {
      if (active) setPhase("error");
    });
    return () => {
      active = false;
    };
  }, [load]);

  useEffect(() => {
    if (phase !== "ready" || openedPendingQueue.current) return;
    const section = document.getElementById("pending-review");
    if (!section) return;
    openedPendingQueue.current = true;
    section.scrollIntoView({ block: "start" });
  }, [phase, desk]);

  useEffect(() => {
    if (!createdCampaign?.reloaded || !desk) return;
    if (focusedCreatedId.current === createdCampaign.id) return;
    const card = document.getElementById(`campaign-card-${createdCampaign.id}`);
    if (!card) return;
    focusedCreatedId.current = createdCampaign.id;
    card.scrollIntoView({ block: "nearest" });
    const next =
      createdCampaign.accessMode === "invite"
        ? document.getElementById(`invite-fan-${createdCampaign.id}`)
        : document.getElementById(`mission-title-${createdCampaign.id}`);
    if (next instanceof HTMLElement) next.focus();
    else card.focus();
  }, [createdCampaign, desk]);

  useEffect(() => {
    const latest = heldReviews[heldReviews.length - 1];
    if (!latest) return;
    const key = `${latest.assignmentId}:${latest.reloaded ? "ready" : "saved"}`;
    if (focusedHeldKey.current === key) return;
    focusedHeldKey.current = key;
    document.getElementById(`review-status-${latest.assignmentId}`)?.focus();
    document
      .getElementById(`pending-review-${latest.assignmentId}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [heldReviews]);

  function inviteErrorCopy(code?: string) {
    if (code === "FAN_ACTOR_EMAIL") return t.inviteEmail;
    if (code === "FAN_ACTOR_WALLET") return t.inviteWallet;
    if (code === "FAN_ACTOR_INCOMPLETE" || code === "FAN_ACTOR_REQUIRED") return t.inviteIncomplete;
    if (code === "FAN_ACTOR_NOT_FOUND") return t.inviteNotFound;
    return t.failed;
  }

  function inviteNoticeCopy(status?: string) {
    if (status === "already_participating") return t.inviteAlreadyParticipating;
    if (status === "already_invited") return t.inviteAlreadyRegistered;
    if (status === "invited") return t.inviteSaved;
    return "";
  }

  async function onCampaign(event: FormEvent) {
    event.preventDefault();
    setError(false);
    if (!tryClaimAction(creatingLock, "create-campaign")) return;
    setCreatingCampaign(true);
    const accessMode = seatLimit.trim() ? "invite" : "open";
    const outcome = await createCampaignThenReload({
      submit: async () => {
        const money = moneyCommandFields(amount, CAMPAIGN_CREATE_MONEY);
        const json = await post({
          command: "createCampaign",
          title,
          ...money,
          ...(seatLimit.trim() ? { accessMode: "invite", seatLimit: Number(seatLimit) } : {}),
        });
        const createdId = json.value && typeof json.value.id === "string" ? json.value.id : "";
        if (!createdId) throw new Error("failed");
        return { id: createdId };
      },
      onSaved: (campaign) => {
        setTitle("");
        setSeatLimit("");
        setCreatedCampaign({ id: campaign.id, accessMode, reloaded: false });
      },
      reload: () => load(),
    });
    creatingLock.current = null;
    setCreatingCampaign(false);
    if (!outcome.ok) {
      setError(true);
      return;
    }
    setCreatedCampaign({ id: outcome.campaignId, accessMode, reloaded: outcome.reloaded });
  }

  async function refreshCreatedCampaign() {
    try {
      await load();
      setCreatedCampaign((current) => (current ? { ...current, reloaded: true } : current));
    } catch {
      // Keep the created confirmation until the desk can refresh.
    }
  }

  async function inviteFanToCampaign(campaignId: string) {
    setError(false);
    setInviteError((current) => ({ ...current, [campaignId]: "" }));
    setInviteNotice((current) => ({ ...current, [campaignId]: "" }));
    if (!tryClaimAction(invitingLock, campaignId)) return;
    setInvitingId(campaignId);
    try {
      const json = await post({
        command: "inviteCampaignFan",
        campaignId,
        fanActorRef: inviteFan[campaignId] ?? "",
      });
      const status =
        json.value && typeof json.value.status === "string" ? json.value.status : "invited";
      const notice =
        status === "already_participating" || status === "already_invited" || status === "invited"
          ? status
          : "invited";
      if (notice === "invited") {
        setInviteFan((current) => ({ ...current, [campaignId]: "" }));
      }
      setInviteNotice((current) => ({ ...current, [campaignId]: notice }));
      try {
        await load();
      } catch {
        // Keep the invitation confirmation on the card.
      }
    } catch (caught) {
      const code =
        typeof caught === "object" && caught !== null && "code" in caught
          ? String((caught as { code?: unknown }).code ?? "")
          : "";
      setInviteError((current) => ({ ...current, [campaignId]: inviteErrorCopy(code) }));
    } finally {
      invitingLock.current = null;
      setInvitingId(null);
    }
  }

  async function onMission(event: FormEvent, campaign: Desk["campaigns"][number]) {
    event.preventDefault();
    setError(false);
    try {
      const money = moneyCommandFields(missionAmount, registeredCampaignMoney(campaign));
      await post({
        command: "createMission",
        campaignId: campaign.id,
        title: missionTitle,
        criterion,
        ...money,
        assignmentMode: "fan-accept",
        evidenceTemplate: "digital-promotion",
      });
      setMissionTitle("");
      setCriterion("");
      await load();
    } catch {
      setError(true);
    }
  }

  async function verify(
    assignmentId: string,
    evidenceId: string,
    outcome: "accepted" | "rejected",
    reason?: string
  ) {
    setError(false);
    setReviewError(null);
    if (outcome === "rejected" && !reason?.trim()) {
      setRejectErrorId(assignmentId);
      reasonInputRefs.current[assignmentId]?.focus();
      return;
    }
    setRejectErrorId(null);
    if (heldReviewIds.current.has(assignmentId)) return;
    if (!tryClaimReview(reviewingLock, assignmentId)) return;
    const snapshot = desk?.campaigns
      .flatMap((campaign) =>
        campaign.missions.flatMap((mission) =>
          mission.assignments
            .filter((assignment) => assignment.id === assignmentId)
            .map((assignment) => ({ campaign, mission, assignment }))
        )
      )[0];
    setReviewingId(assignmentId);
    const outcomeResult = await reviewEvidenceOnce({
      assignmentId,
      lock: reviewingLock,
      held: true,
      submit: async () => {
        await post({ command: "recordVerification", assignmentId, evidenceId, outcome, reason });
      },
      onSaved: () => {
        if (!snapshot) return;
        heldReviewIds.current.add(assignmentId);
        setHeldReviews((current) => [
          ...current.filter((row) => row.assignmentId !== assignmentId),
          {
            assignmentId,
            outcome,
            reason: reason ?? null,
            reloaded: true,
            item: snapshot,
          },
        ]);
      },
      reload: () => load(),
    });
    if (outcomeResult.ok && outcomeResult.ignored) {
      reviewingLock.current = null;
      setReviewingId(null);
      return;
    }
    setReviewingId(null);
    if (outcomeResult.ok && snapshot) {
      heldReviewIds.current.add(assignmentId);
      setHeldReviews((current) => [
        ...current.filter((row) => row.assignmentId !== assignmentId),
        {
          assignmentId,
          outcome,
          reason: reason ?? null,
          reloaded: outcomeResult.reloaded,
          item: snapshot,
        },
      ]);
      return;
    }
    if (!outcomeResult.ok && outcomeResult.code === "REJECTION_REASON_REQUIRED") {
      setRejectErrorId(assignmentId);
      reasonInputRefs.current[assignmentId]?.focus();
      return;
    }
    setReviewError(t.failed);
    setError(true);
  }

  async function refreshReviewStatus(assignmentId: string) {
    try {
      await load();
      setHeldReviews((current) =>
        current.map((row) => (row.assignmentId === assignmentId ? { ...row, reloaded: true } : row))
      );
    } catch {
      // Keep the decision on the card until the desk can refresh.
    }
  }

  async function authorize(assignmentId: string, money: Money) {
    setError(false);
    if (authorizedIds.current.has(assignmentId)) return;
    if (!tryClaimAction(authorizingLock, assignmentId)) return;
    setAuthorizingId(assignmentId);
    const outcome = await authorizeRewardThenReload({
      submit: async () => {
        await post({
          command: "authorizeReward",
          assignmentId,
          units: money.units,
          scale: money.scale,
          asset: money.asset,
        });
      },
      onSaved: () => {
        authorizedIds.current.add(assignmentId);
        setAuthorizeNotice((current) => ({
          ...current,
          [assignmentId]: { reloaded: true },
        }));
      },
      reload: () => load(),
    });
    if (!outcome.ok) {
      authorizingLock.current = null;
      setAuthorizingId(null);
      setError(true);
      return;
    }
    authorizedIds.current.add(assignmentId);
    setAuthorizeNotice((current) => ({
      ...current,
      [assignmentId]: { reloaded: outcome.reloaded },
    }));
    authorizingLock.current = null;
    setAuthorizingId(null);
  }

  async function refreshAuthorizeStatus(assignmentId: string) {
    try {
      await load();
      setAuthorizeNotice((current) => ({
        ...current,
        [assignmentId]: { reloaded: true },
      }));
    } catch {
      // Keep the authorization confirmation until the desk can refresh.
    }
  }

  function assignmentStateLabel(assignment: Desk["campaigns"][number]["missions"][number]["assignments"][number]) {
    if (assignment.reward) return t.stateRewardAuthorized;
    if (assignment.state === "verified") return t.stateVerifiedWaiting;
    if (assignment.state === "evidence-submitted") return t.stateEvidencePending;
    if (assignment.state === "rejected") return t.stateRejected;
    if (assignment.state === "active") return t.stateAwaitingEvidence;
    return assignment.state;
  }

  return (
    <div>
      <StudioPageHeader eyebrow={t.artistEyebrow} title={t.artistTitle} subtitle={t.artistSubtitle} />
      {phase === "loading" ? <StudioLoading label={t.artistTitle} /> : null}
      {phase === "error" || error ? (
        <div className="mb-4">
          <p className="text-sm text-red-400">{reviewError ?? t.failed}</p>
          {phase === "error" ? (
            <button
              type="button"
              className="mt-2 rounded-lg border border-border px-3 py-1.5 text-sm"
              onClick={() => {
                setPhase("loading");
                setError(false);
                load().catch(() => setPhase("error"));
              }}
            >
              {t.refreshStatus}
            </button>
          ) : null}
        </div>
      ) : null}
      {phase === "ready" && desk
        ? (() => {
            const pending = desk.campaigns.flatMap((campaign) =>
              campaign.missions.flatMap((mission) =>
                mission.assignments
                  .filter((assignment) => assignment.evidenceId && assignment.state === "evidence-submitted")
                  .map((assignment) => ({ campaign, mission, assignment }))
              )
            );
            const queue = mergeReviewQueue(pending, heldReviews, queueOrder.current);
            queueOrder.current = queue.order;
            return (
              <section
                id="pending-review"
                ref={pendingReviewRef}
                className="mb-8 scroll-mt-24 space-y-3"
              >
                <h2 className="text-sm font-medium uppercase tracking-[0.14em] text-foreground/55">{t.pendingReview}</h2>
                {queue.cards.length === 0 ? (
                  <p className="text-sm text-foreground/60">{t.pendingReviewEmpty}</p>
                ) : null}
                {queue.cards.map((card) => {
                  const { campaign, mission, assignment } = card.item;
                  return (
                  <article
                    key={assignment.id}
                    id={`pending-review-${assignment.id}`}
                    ref={(node) => {
                      if (!node || card.kind !== "pending") return;
                      pendingCardHeights.current[assignment.id] = Math.ceil(node.getBoundingClientRect().height);
                    }}
                    style={
                      card.kind === "held" && pendingCardHeights.current[assignment.id]
                        ? { minHeight: pendingCardHeights.current[assignment.id] }
                        : undefined
                    }
                    className="scroll-mt-24 rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm"
                  >
                    <p className="text-xs uppercase tracking-wide text-foreground/45">{campaign.title}</p>
                    <p className="mt-1 font-medium">{mission.title}</p>
                    <p className="mt-2 text-xs uppercase tracking-wide text-foreground/45">{t.participant}</p>
                    <p className="font-medium break-all">{assignment.participantLabel}</p>
                    {assignment.evidenceText ? (
                      <div className="mt-2">
                        <p className="text-xs uppercase tracking-wide text-foreground/45">{t.evidence}</p>
                        <EvidenceBody text={assignment.evidenceText} openLabel={t.openEvidenceLink} />
                      </div>
                    ) : (
                      <p className="mt-2 text-foreground/55">{t.evidenceUnavailable}</p>
                    )}
                    {card.kind === "held" ? (
                      <div
                        id={`review-status-${assignment.id}`}
                        className="mt-3 space-y-2"
                        role="status"
                        tabIndex={-1}
                      >
                        <p className="font-medium text-foreground/90">
                          {card.held.outcome === "rejected" ? t.stateRejected : t.approvedRewardPending}
                        </p>
                        {card.held.outcome === "rejected" && card.held.reason ? (
                          <p className="text-foreground/70">
                            {t.rejectionReason}: {card.held.reason}
                          </p>
                        ) : null}
                        {card.held.reloaded ? null : (
                          <>
                            <p className="text-foreground/60">{t.reviewSavedReload}</p>
                            <button
                              type="button"
                              className="rounded-lg border border-border px-3 py-1.5"
                              onClick={() => void refreshReviewStatus(assignment.id)}
                            >
                              {t.refreshStatus}
                            </button>
                          </>
                        )}
                      </div>
                    ) : (
                    <div className="mt-3 flex flex-col gap-2">
                      <button
                        type="button"
                        className="self-start rounded-lg bg-accent px-3 py-1.5 text-background disabled:opacity-60"
                        disabled={reviewingId !== null}
                        aria-busy={reviewingId === assignment.id}
                        onClick={() => verify(assignment.id, assignment.evidenceId!, "accepted")}
                      >
                        {reviewingId === assignment.id ? t.reviewSaving : t.verifyEvidence}
                      </button>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                        <div className="min-w-0 flex-1">
                          <label className="block text-sm" htmlFor={`reject-reason-${assignment.id}`}>
                            <span className="mb-1 block text-foreground/70">{t.rejectReasonPlaceholder}</span>
                            <input
                              ref={(node) => {
                                reasonInputRefs.current[assignment.id] = node;
                              }}
                              id={`reject-reason-${assignment.id}`}
                              className="w-full rounded-lg border border-border bg-background px-3 py-1.5"
                              aria-invalid={rejectErrorId === assignment.id}
                              aria-describedby={
                                rejectErrorId === assignment.id ? `reject-reason-error-${assignment.id}` : undefined
                              }
                              placeholder={t.rejectReasonPlaceholder}
                              value={rejectReason[assignment.id] ?? ""}
                              disabled={reviewingId !== null}
                              onChange={(event) => {
                                const value = event.target.value;
                                setRejectReason((current) => ({
                                  ...current,
                                  [assignment.id]: value,
                                }));
                                if (rejectErrorId === assignment.id) setRejectErrorId(null);
                              }}
                              onFocus={() => {
                                document
                                  .getElementById(`pending-review-${assignment.id}`)
                                  ?.scrollIntoView({ block: "nearest" });
                              }}
                            />
                          </label>
                          {rejectErrorId === assignment.id ? (
                            <p
                              id={`reject-reason-error-${assignment.id}`}
                              className="mt-1 text-sm text-red-400"
                              role="alert"
                            >
                              {t.rejectReasonRequired}
                            </p>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-60 sm:mt-6"
                          disabled={reviewingId !== null}
                          aria-busy={reviewingId === assignment.id}
                          onClick={() =>
                            verify(assignment.id, assignment.evidenceId!, "rejected", rejectReason[assignment.id] ?? "")
                          }
                        >
                          {reviewingId === assignment.id ? t.reviewSaving : t.reject}
                        </button>
                      </div>
                    </div>
                    )}
                  </article>
                  );
                })}
              </section>
            );
          })()
        : null}
      {instawardsDemo ? (
        <p className="mb-4 rounded-lg border border-border px-4 py-3 text-sm text-foreground/70">
          {t.instawardsDemo.artistNotice}
        </p>
      ) : null}
      <form onSubmit={onCampaign} className="mb-8 grid gap-3 rounded-2xl border border-border bg-background/80 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <input
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
          aria-label={t.campaignTitle}
          placeholder={t.campaignTitle}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
        />
        <label className="block text-sm" htmlFor="campaign-total">
          <span className="mb-1 block text-foreground/70">{t.campaignTotal}</span>
          <span className="flex items-center gap-2">
            <input
              id="campaign-total"
              className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
              inputMode="decimal"
              aria-describedby="campaign-budget-hint"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
            <span className="shrink-0 text-sm font-medium">{CAMPAIGN_CREATE_MONEY.asset}</span>
          </span>
          <span id="campaign-budget-hint" className="mt-1 block text-xs text-foreground/55">
            {t.campaignBudgetHint}
          </span>
        </label>
        <label className="block text-sm" htmlFor="campaign-seat-limit">
          <span className="mb-1 block text-foreground/70">{t.seatLimit}</span>
          <input
            id="campaign-seat-limit"
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            inputMode="numeric"
            aria-describedby="campaign-seat-hint"
            value={seatLimit}
            onChange={(event) => setSeatLimit(event.target.value)}
          />
          <span id="campaign-seat-hint" className="mt-1 block text-xs text-foreground/55">
            {t.seatLimitHint}
          </span>
        </label>
        <button
          className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-background disabled:opacity-60 sm:self-end"
          type="submit"
          disabled={creatingCampaign}
          aria-busy={creatingCampaign}
        >
          {creatingCampaign ? t.creatingCampaign : t.createCampaign}
        </button>
      </form>
      {createdCampaign ? (
        <div className="mb-6 rounded-2xl border border-accent/40 bg-accent/10 p-4" role="status" tabIndex={-1} id="campaign-created-status">
          <p className="font-medium text-foreground/90">{t.campaignCreated}</p>
          {createdCampaign.reloaded ? (
            <p className="mt-1 text-sm text-foreground/70">
              {createdCampaign.accessMode === "invite" ? t.nextInviteFan : t.nextCreateMission}
            </p>
          ) : (
            <>
              <p className="mt-1 text-sm text-foreground/70">{t.campaignCreatedReload}</p>
              <button
                type="button"
                className="mt-2 rounded-lg border border-border px-3 py-1.5 text-sm"
                onClick={() => void refreshCreatedCampaign()}
              >
                {t.refreshStatus}
              </button>
            </>
          )}
        </div>
      ) : null}
      {phase === "ready" && desk && desk.campaigns.length === 0 ? (
        <StudioEmptyState title={t.emptyCampaigns} description={t.artistSubtitle} />
      ) : phase === "ready" && desk ? (
        <div className="space-y-6">
          {desk.campaigns.map((campaign) => (
            <section
              key={campaign.id}
              id={`campaign-card-${campaign.id}`}
              tabIndex={-1}
              className={`rounded-2xl border bg-background/80 p-5 ${
                createdCampaign?.id === campaign.id ? "border-accent/60" : "border-border"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="text-xl font-semibold">{campaign.title}</h2>
                <span className="rounded-full border border-border px-3 py-1 text-xs uppercase tracking-wide text-foreground/70">
                  {campaign.accessMode === "invite" ? t.inviteOnly : t.statusActive}
                </span>
              </div>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label={t.campaignTotal} value={moneyLabel(campaign.committed)} />
                <Stat label={t.standing} value={moneyLabel(campaign.standing)} />
                <Stat label={t.availableToAuthorize} value={moneyLabel(campaign.availableToAuthorize)} />
                <Stat label={t.missionCount} value={String(campaign.missions.length)} />
                {campaign.accessMode === "invite" && campaign.seatLimit != null ? (
                  <>
                    <Stat label={t.seatsTaken} value={`${campaign.seatsTaken ?? 0} / ${campaign.seatLimit}`} />
                    <Stat
                      label={t.seatLimit}
                      value={
                        (campaign.seatsRemaining ?? 0) === 0
                          ? t.seatsExhausted
                          : seatsCopy(t.seatsRemaining, campaign.seatsRemaining ?? 0, campaign.seatLimit)
                      }
                    />
                    {campaign.seatEstimate != null ? (
                      <Stat label={t.seatEstimate} value={String(campaign.seatEstimate)} />
                    ) : null}
                  </>
                ) : null}
              </dl>
              {campaign.accessMode === "invite" ? (
                <form
                  id={`invite-form-${campaign.id}`}
                  onSubmit={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void inviteFanToCampaign(campaign.id);
                  }}
                  className="mt-4 grid gap-2"
                >
                  <p className="text-xs text-foreground/55">{t.inviteSeatHint}</p>
                  <label className="block text-sm" htmlFor={`invite-fan-${campaign.id}`}>
                    <span className="mb-1 block text-foreground/70">{t.inviteFanActor}</span>
                    <input
                      id={`invite-fan-${campaign.id}`}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                      aria-describedby={
                        inviteError[campaign.id]
                          ? `invite-fan-hint-${campaign.id} invite-fan-error-${campaign.id}`
                          : `invite-fan-hint-${campaign.id}`
                      }
                      aria-invalid={Boolean(inviteError[campaign.id])}
                      placeholder={t.inviteFanActor}
                      value={inviteFan[campaign.id] ?? ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        setInviteFan((current) => ({ ...current, [campaign.id]: value }));
                        if (inviteError[campaign.id]) {
                          setInviteError((current) => ({ ...current, [campaign.id]: "" }));
                        }
                        if (inviteNotice[campaign.id]) {
                          setInviteNotice((current) => ({ ...current, [campaign.id]: "" }));
                        }
                      }}
                      required
                    />
                  </label>
                  <p id={`invite-fan-hint-${campaign.id}`} className="text-xs text-foreground/55">
                    {t.inviteFanHint}
                  </p>
                  {inviteError[campaign.id] ? (
                    <p id={`invite-fan-error-${campaign.id}`} className="text-sm text-red-400" role="alert">
                      {inviteError[campaign.id]}
                    </p>
                  ) : null}
                  {inviteNotice[campaign.id] ? (
                    <p className="text-sm font-medium text-foreground/90" role="status">
                      {inviteNoticeCopy(inviteNotice[campaign.id])}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      className="self-start rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-60"
                      type="submit"
                      form={`invite-form-${campaign.id}`}
                      disabled={invitingId !== null}
                      aria-busy={invitingId === campaign.id}
                    >
                      {t.inviteFan}
                    </button>
                    {campaign.seatLimit != null && (campaign.seatsRemaining ?? 0) === 0 ? (
                      <p className="text-sm text-foreground/70">{t.seatsExhausted}</p>
                    ) : null}
                  </div>
                </form>
              ) : null}
              <form
                id={`mission-form-${campaign.id}`}
                onSubmit={(event) => onMission(event, campaign)}
                className="mt-5 grid gap-2 sm:grid-cols-4"
              >
                <input
                  id={`mission-title-${campaign.id}`}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
                  aria-label={t.missionTitle}
                  placeholder={t.missionTitle}
                  value={missionTitle}
                  onChange={(event) => setMissionTitle(event.target.value)}
                  required
                />
                <input
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
                  aria-label={t.criterion}
                  placeholder={t.criterion}
                  value={criterion}
                  onChange={(event) => setCriterion(event.target.value)}
                  required
                />
                <label className="block text-sm" htmlFor={`mission-max-${campaign.id}`}>
                  <span className="mb-1 block text-foreground/70">{t.maxPerParticipation}</span>
                  <span className="flex items-center gap-2">
                    <input
                      id={`mission-max-${campaign.id}`}
                      className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
                      inputMode="decimal"
                      value={missionAmount}
                      onChange={(event) => setMissionAmount(event.target.value)}
                      required
                    />
                    <span className="shrink-0 text-sm font-medium">{registeredCampaignMoney(campaign).asset}</span>
                  </span>
                </label>
                <button
                  className="rounded-lg border border-border px-3 py-2 text-sm sm:self-end"
                  type="submit"
                  form={`mission-form-${campaign.id}`}
                >
                  {t.createMission}
                </button>
              </form>
              <div className="mt-5 grid gap-3 lg:grid-cols-2">
                {campaign.missions.map((mission) => {
                  const pending = mission.assignments.filter(
                    (assignment) => assignment.evidenceId && assignment.state === "evidence-submitted"
                  ).length;
                  const authorized = mission.assignments.filter((assignment) => assignment.reward).length;
                  return (
                    <article key={mission.id} className="rounded-xl border border-border p-4">
                      <h3 className="font-medium">{mission.title}</h3>
                      <p className="mt-1 text-sm text-foreground/65">{mission.criterion}</p>
                      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                        <Stat label={t.maxPerParticipation} value={moneyLabel(mission.maximumReward)} />
                        <Stat label={t.participants} value={String(mission.assignments.length)} />
                        <Stat label={t.pendingVerify} value={String(pending)} />
                        <Stat label={t.rewardsAuthorized} value={String(authorized)} />
                      </dl>
                      <div className="mt-3 space-y-3">
                        {mission.assignments.map((assignment) => (
                          <div key={assignment.id} className="rounded-lg border border-border/80 bg-background/60 p-3 text-sm">
                            <p className="text-xs uppercase tracking-wide text-foreground/45">{t.participant}</p>
                            <p className="font-medium break-all">{assignment.participantLabel}</p>
                            <p className="mt-2 text-xs uppercase tracking-wide text-foreground/45">{t.status}</p>
                            <p className="text-foreground/80">{assignmentStateLabel(assignment)}</p>
                            {assignment.evidenceId ? (
                              <div className="mt-2">
                                <p className="text-xs uppercase tracking-wide text-foreground/45">{t.evidence}</p>
                                {assignment.evidenceText ? (
                                  <EvidenceBody text={assignment.evidenceText} openLabel={t.openEvidenceLink} />
                                ) : (
                                  <p className="mt-1 text-foreground/55">{t.evidenceUnavailable}</p>
                                )}
                              </div>
                            ) : null}
                            {assignment.state === "rejected" && assignment.verificationReason ? (
                              <p className="mt-2 text-foreground/70">
                                {t.rejectionReason}: {assignment.verificationReason}
                              </p>
                            ) : null}
                            {assignment.verificationAt ? (
                              <p className="mt-1 text-xs text-foreground/50">
                                {t.reviewedByArtist}
                                {" · "}
                                {new Date(assignment.verificationAt).toLocaleString(locale)}
                              </p>
                            ) : null}
                            <div className="mt-3 flex flex-col gap-2">
                              {assignment.evidenceId && assignment.state === "evidence-submitted" ? (
                                <p className="text-foreground/70">{t.pendingReview}</p>
                              ) : null}
                              {authorizeNotice[assignment.id] ? (
                              <div className="space-y-2" role="status">
                                <p className="font-medium text-foreground/90">{t.stateRewardAuthorized}</p>
                                {authorizeNotice[assignment.id]?.reloaded ? null : (
                                  <>
                                    <p className="text-foreground/60">{t.rewardSavedReload}</p>
                                    <button
                                      type="button"
                                      className="rounded-lg border border-border px-3 py-1.5"
                                      onClick={() => void refreshAuthorizeStatus(assignment.id)}
                                    >
                                      {t.refreshStatus}
                                    </button>
                                  </>
                                )}
                              </div>
                            ) : assignment.state === "verified" && !assignment.reward ? (
                              <button
                                type="button"
                                className="rounded-lg bg-accent px-3 py-1.5 text-background disabled:opacity-60"
                                disabled={authorizingId !== null}
                                aria-busy={authorizingId === assignment.id}
                                onClick={() => authorize(assignment.id, mission.maximumReward)}
                              >
                                {authorizingId === assignment.id ? t.authorizingReward : t.authorize}
                              </button>
                            ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : null}
      {instawardsDemo ? null : (
        <div className="mt-8">
          <TestnetProof story="artist" />
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-border/20 px-3 py-2">
      <dt className="text-xs text-foreground/50">{label}</dt>
      <dd className="mt-1 font-semibold">{value}</dd>
    </div>
  );
}
