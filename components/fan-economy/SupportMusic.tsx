"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { decimalToUnits, formatMoney, unitsToDecimal } from "@/lib/domain/fanEconomy/display";
import { groupSupportHistory } from "@/lib/fan-economy/supportHistory";
import { tryClaimAction } from "@/lib/fan-economy/actionLock";
import { submitEvidenceThenReload } from "@/lib/fan-economy/evidenceSubmit";
import { acceptMissionThenReload } from "@/lib/fan-economy/missionAccept";
import { orderAvailableMissions, orderFanAssignments } from "@/lib/fan-economy/missionOrder";
import {
  beginSupportIntent,
  resolveSupportLoadPhase,
  supportLoadFailureVisible,
  supportSubmitAllowed,
  type SupportIntent,
} from "@/lib/fan-economy/supportIntent";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import { StudioEmptyState, StudioLoading, StudioPageHeader } from "@/components/studio/StudioStates";
import TestnetProof from "@/components/fan-economy/TestnetProof";
import StellarFanPanel, { type StellarFanState, type StellarPayoutView } from "@/components/fan-economy/StellarFanPanel";
import { EvidenceBody } from "@/components/fan-economy/EvidenceBody";
import { releaseCoverSrc } from "@/lib/release/coverUrl";
import StellarProofCard from "@/components/fan-economy/StellarProofCard";

type Money = { units: string; scale: number; asset: string };

type Participant = { name: string | null; shareBps: number };

type FanView = {
  stellar?: StellarFanState;
  purchasingPower: Money[];
  missions: {
    id: string;
    title: string;
    criterion: string;
    campaignTitle: string;
    artistName: string | null;
    evidenceTemplate?: string;
    maximumReward: Money;
    accessMode?: string;
    seatLimit?: number | null;
    seatsRemaining?: number | null;
    seatsExhausted?: boolean;
  }[];
  assignments: {
    id: string;
    state: string;
    createdAt?: string;
    missionTitle: string;
    evidenceTemplate?: string;
    evidenceIds: string[];
    evidenceText: string | null;
    rejectionReason?: string | null;
    reward: {
      id: string;
      remaining: Money;
      authorized: Money;
      asset: string;
      scale: number;
    } | null;
  }[];
  redemptions: {
    redemptionId: string;
    releaseId: string;
    releaseTitle: string | null;
    amount: Money;
    state: string;
    participants: Participant[];
  }[];
  targets: { id: string; title: string; coverUrl: string | null; artistName: string | null }[];
};

function dollars(units: string, scale: number) {
  return `$${unitsToDecimal(units, scale)}`;
}

function supportMoney(money: Money) {
  return `$${formatMoney(money.units, money.scale, money.asset)}`;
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

function seatsCopy(template: string, remaining: number, limit: number) {
  return template.replace("{remaining}", String(remaining)).replace("{limit}", String(limit));
}

function acceptErrorMessage(
  code: string | undefined,
  copy: { campaignFull: string; notInvited: string; campaignAlreadyJoined: string; failed: string }
) {
  if (code === "CAMPAIGN_FULL") return copy.campaignFull;
  if (code === "NOT_INVITED") return copy.notInvited;
  if (code === "CAMPAIGN_ALREADY_JOINED") return copy.campaignAlreadyJoined;
  return copy.failed;
}

function evidenceErrorMessage(
  code: string | undefined,
  copy: {
    evidenceUrlInvalid: string;
    evidenceUrlTaken: string;
    evidenceUnavailableMission: string;
    evidenceSessionRequired: string;
    evidenceForbidden: string;
    failed: string;
  }
) {
  if (code === "EVIDENCE_URL_INVALID") return copy.evidenceUrlInvalid;
  if (code === "EVIDENCE_URL_TAKEN") return copy.evidenceUrlTaken;
  if (code === "ASSIGNMENT_NOT_ACTIVE") return copy.evidenceUnavailableMission;
  if (code === "FORBIDDEN") return copy.evidenceForbidden;
  if (
    code === "UNAUTHENTICATED" ||
    code === "UNBOUND_SUBJECT" ||
    code === "BINDING_REVOKED" ||
    code === "SESSION_ACTOR_MISMATCH"
  ) {
    return copy.evidenceSessionRequired;
  }
  return copy.failed;
}

function PayoutStatus({ payout }: { payout: StellarPayoutView }) {
  const copy = getTranslations(useLocale()).studio.fanEconomy.stellar;
  if (payout.reservationState !== "RESERVED" || payout.executionStatus !== "NOT_SUBMITTED") return null;
  return (
    <p className="mt-3 text-sm font-medium text-foreground" role="status">
      {copy.payoutReserved} · {copy.executionNotSubmitted}
    </p>
  );
}

export default function SupportMusic({ instawardsDemo = false }: { instawardsDemo?: boolean }) {
  const t = getTranslations(useLocale()).studio.fanEconomy;
  const demoCopy = t.instawardsDemo;
  const [desk, setDesk] = useState<FanView | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState(false);
  const [acceptError, setAcceptError] = useState<{ missionId: string; message: string } | null>(null);
  const [accepted, setAccepted] = useState<{
    assignmentId: string;
    missionTitle: string;
    evidenceTemplate?: string;
  } | null>(null);
  const [acceptReloadPending, setAcceptReloadPending] = useState(false);
  const [statements, setStatements] = useState<Record<string, string>>({});
  const [evidenceError, setEvidenceError] = useState<{ assignmentId: string; message: string } | null>(null);
  const [evidenceReloadId, setEvidenceReloadId] = useState<string | null>(null);
  const [evidenceSavedId, setEvidenceSavedId] = useState<string | null>(null);
  const [sendingEvidenceId, setSendingEvidenceId] = useState<string | null>(null);
  const sendingEvidenceLock = useRef<string | null>(null);
  const savedEvidenceIds = useRef(new Set<string>());
  const focusAssignmentId = useRef<string | null>(null);
  const focusedAssignment = useRef(false);
  const [releaseId, setReleaseId] = useState("");
  const [amount, setAmount] = useState("");
  const [justSupported, setJustSupported] = useState<string | null>(null);
  const [pendingSupport, setPendingSupport] = useState(false);
  const pendingSupportRef = useRef(false);
  const supportIntentRef = useRef<SupportIntent | null>(null);
  const loadGeneration = useRef(0);
  const [fanActorRef, setFanActorRef] = useState("");
  const [fanIdCopied, setFanIdCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/identity/session", { credentials: "include" })
      .then((response) => response.json())
      .then((json) => {
        if (!active) return;
        const actorRef = json?.ok && typeof json.value?.actorRef === "string" ? json.value.actorRef : "";
        setFanActorRef(actorRef);
      })
      .catch(() => {
        if (active) setFanActorRef("");
      });
    return () => {
      active = false;
    };
  }, []);

  async function copyFanIdentifier() {
    if (!fanActorRef) return;
    try {
      await navigator.clipboard.writeText(fanActorRef);
      setFanIdCopied(true);
    } catch {
      setFanIdCopied(false);
    }
  }

  const load = useCallback(async () => {
    const generation = ++loadGeneration.current;
    try {
      const response = await fetch("/api/fan-economy", {
        credentials: "include",
        signal: AbortSignal.timeout(20000),
      });
      const json = await response.json();
      if (generation !== loadGeneration.current) return;
      if (!json.ok || !Array.isArray(json.purchasingPower)) throw new Error("failed");
      setDesk(json);
      setReleaseId((current) => current || json.targets?.[0]?.id || "");
      setPhase((current) => resolveSupportLoadPhase(current, generation, loadGeneration.current, "ready"));
      setError(false);
    } catch (error) {
      if (generation !== loadGeneration.current) return;
      setPhase((current) => resolveSupportLoadPhase(current, generation, loadGeneration.current, "failed"));
      throw error;
    }
  }, []);

  useEffect(() => {
    load().catch(() => undefined);
    return () => {
      loadGeneration.current += 1;
    };
  }, [load]);

  function requestAcceptedFocus(assignmentId: string) {
    focusAssignmentId.current = assignmentId;
    focusedAssignment.current = false;
  }

  async function onAccept(mission: FanView["missions"][number]) {
    setError(false);
    setAcceptError(null);
    const outcome = await acceptMissionThenReload({
      accept: async () => {
        const json = await post({ command: "acceptMission", missionId: mission.id });
        return json.value;
      },
      reload: () => load(),
    });
    if (!outcome.ok) {
      setAcceptError({ missionId: mission.id, message: acceptErrorMessage(outcome.code, t) });
      return;
    }
    setAccepted({
      assignmentId: outcome.assignmentId,
      missionTitle: mission.title,
      evidenceTemplate: mission.evidenceTemplate,
    });
    if (outcome.reloaded) {
      setAcceptReloadPending(false);
      requestAcceptedFocus(outcome.assignmentId);
      return;
    }
    setAcceptReloadPending(true);
  }

  async function refreshAcceptedStatus() {
    try {
      await load();
      setAcceptReloadPending(false);
      if (accepted) requestAcceptedFocus(accepted.assignmentId);
    } catch {
      // Keep the accepted confirmation until the desk can refresh.
    }
  }

  async function onEvidence(event: FormEvent, assignmentId: string) {
    event.preventDefault();
    setError(false);
    setEvidenceError(null);
    setEvidenceReloadId(null);
    if (savedEvidenceIds.current.has(assignmentId)) return;
    if (!tryClaimAction(sendingEvidenceLock, assignmentId)) return;
    setSendingEvidenceId(assignmentId);
    const outcome = await submitEvidenceThenReload({
      submit: async () => {
        await post({
          command: "submitEvidence",
          assignmentId,
          statement: statements[assignmentId] ?? "",
        });
      },
      onSaved: () => {
        savedEvidenceIds.current.add(assignmentId);
        setEvidenceSavedId(assignmentId);
      },
      reload: () => load(),
    });
    if (!outcome.ok) {
      sendingEvidenceLock.current = null;
      setSendingEvidenceId(null);
      setEvidenceError({ assignmentId, message: evidenceErrorMessage(outcome.code, t) });
      return;
    }
    savedEvidenceIds.current.add(assignmentId);
    setStatements((current) => ({ ...current, [assignmentId]: "" }));
    setEvidenceSavedId(assignmentId);
    if (!outcome.reloaded) setEvidenceReloadId(assignmentId);
    sendingEvidenceLock.current = null;
    setSendingEvidenceId(null);
  }

  async function refreshEvidenceStatus() {
    try {
      await load();
      setEvidenceReloadId(null);
      setEvidenceSavedId(null);
    } catch {
      // Keep the saved confirmation until the desk can refresh.
    }
  }

  async function onRedeem(event: FormEvent, reward: NonNullable<FanView["assignments"][number]["reward"]>) {
    event.preventDefault();
    if (pendingSupportRef.current) return;
    let units: bigint;
    try {
      units = amount.trim() ? decimalToUnits(amount, reward.scale) : BigInt(reward.remaining.units);
    } catch {
      setError(true);
      return;
    }
    const allowed = supportSubmitAllowed({
      pending: false,
      releaseId,
      remainingUnits: BigInt(reward.remaining.units),
      amountUnits: units,
    });
    if (!allowed) {
      setError(true);
      return;
    }
    const intent = beginSupportIntent(
      supportIntentRef.current,
      { releaseId, units: units.toString() },
      () => `redeem-${crypto.randomUUID().slice(0, 12)}`
    );
    supportIntentRef.current = intent;
    pendingSupportRef.current = true;
    setPendingSupport(true);
    setError(false);
    try {
      await post({
        command: "redeemReward",
        rewardEntitlementId: reward.id,
        releaseId,
        units: units.toString(),
        scale: reward.scale,
        asset: reward.asset,
        redemptionId: intent.id,
      });
      await load();
      supportIntentRef.current = null;
      setJustSupported(intent.id);
      setAmount("");
    } catch {
      setError(true);
    } finally {
      pendingSupportRef.current = false;
      setPendingSupport(false);
    }
  }

  const power = desk?.purchasingPower[0] ?? null;
  const earned = desk?.assignments.find((assignment) => assignment.reward && assignment.reward.remaining.units !== "0");
  const supportGroups = groupSupportHistory(desk?.redemptions ?? []);
  const supportLabel = pendingSupport
    ? t.registeringSupport
    : earned
      ? `${t.supportWith} ${amount.trim() ? `$${amount.trim()}` : dollars(earned.reward!.remaining.units, earned.reward!.scale)}`
      : t.redeem;
  const supportAmountUnits = (() => {
    if (!earned?.reward) return null;
    if (!amount.trim()) return BigInt(earned.reward.remaining.units);
    try {
      return decimalToUnits(amount, earned.reward.scale);
    } catch {
      return null;
    }
  })();
  const supportAllowed =
    earned?.reward && supportAmountUnits !== null
      ? supportSubmitAllowed({
          pending: pendingSupport,
          releaseId,
          remainingUnits: BigInt(earned.reward.remaining.units),
          amountUnits: supportAmountUnits,
        })
      : false;
  const deskAssignments = desk?.assignments ?? [];
  const visibleAssignments = orderFanAssignments(deskAssignments, accepted?.assignmentId);
  const visibleMissions = orderAvailableMissions(desk?.missions ?? []);
  const pendingAccepted =
    accepted && !deskAssignments.some((assignment) => assignment.id === accepted.assignmentId)
      ? accepted
      : null;
  const hasAssignments = deskAssignments.length > 0 || pendingAccepted !== null;

  useEffect(() => {
    const assignmentId = focusAssignmentId.current;
    if (!assignmentId || focusedAssignment.current || acceptReloadPending) return;
    const heading = document.getElementById(`assignment-heading-${assignmentId}`);
    if (!(heading instanceof HTMLElement)) return;
    heading.focus();
    heading.scrollIntoView({ block: "nearest" });
    focusedAssignment.current = true;
    focusAssignmentId.current = null;
  }, [desk, accepted, acceptReloadPending]);

  return (
    <div>
      <StudioPageHeader eyebrow={t.fanEyebrow} title={t.fanTitle} subtitle={t.fanSubtitle} />
      {fanActorRef ? (
        <section className="mb-6 rounded-2xl border border-border bg-background/80 p-4">
          <p className="text-sm font-medium">{t.fanIdLabel}</p>
          <p className="mt-1 text-xs text-foreground/55">{t.fanIdHint}</p>
          <p className="mt-2 break-all font-mono text-sm">{fanActorRef}</p>
          <button
            type="button"
            className="mt-3 rounded-lg border border-border px-3 py-1.5 text-sm"
            onClick={() => void copyFanIdentifier()}
          >
            {t.copyFanId}
          </button>
          {fanIdCopied ? (
            <p className="mt-2 text-sm font-medium" role="status">
              {t.fanIdCopied}
            </p>
          ) : null}
        </section>
      ) : null}
      {phase === "loading" ? <StudioLoading label={t.fanEyebrow} /> : null}
      {supportLoadFailureVisible(phase, desk !== null, error) ? (
        <div className="mb-4">
          <p className="text-sm text-red-400">{t.failed}</p>
          <button
            type="button"
            className="mt-2 rounded-lg border border-border px-3 py-1.5 text-sm"
            onClick={() => void load().catch(() => undefined)}
          >
            {t.refreshStatus}
          </button>
        </div>
      ) : null}

      <section id="fan-available-missions" className="mb-8">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-[0.14em] text-foreground/55">{t.missionsAvailable}</h2>
        {phase !== "ready" || !desk ? null : desk.missions.length === 0 ? (
          <StudioEmptyState
            title={hasAssignments ? t.emptyMissionsAccepted : t.emptyMissions}
            description={t.fanSubtitle}
          />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {visibleMissions.map((mission) => (
              <li key={mission.id} className="rounded-2xl border border-border bg-background/80 p-4">
                <p className="text-xs uppercase tracking-wide text-foreground/45">{mission.artistName ?? t.artist}</p>
                <p className="mt-1 text-lg font-semibold">{mission.title}</p>
                {instawardsDemo ? <p className="text-sm text-foreground/70">{mission.campaignTitle}</p> : null}
                <p className="mt-2 text-sm text-foreground/65">
                  {t.requiredAction}: {mission.criterion}
                </p>
                <p className="mt-2 text-sm text-foreground/65">
                  {mission.evidenceTemplate === "digital-promotion" ? t.sendEvidenceUrlHint : t.sendEvidenceHint}
                </p>
                <p className="mt-1 text-sm text-foreground/55">{t.missionAfterSend}</p>
                <p className="mt-3 text-sm font-medium">{dollars(mission.maximumReward.units, mission.maximumReward.scale)}</p>
                {mission.accessMode === "invite" && mission.seatLimit != null ? (
                  <p className="mt-2 text-sm text-foreground/70">
                    {mission.seatsExhausted
                      ? t.seatsExhausted
                      : seatsCopy(t.seatsRemaining, mission.seatsRemaining ?? 0, mission.seatLimit)}
                  </p>
                ) : null}
                <button
                  type="button"
                  className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background disabled:opacity-60"
                  disabled={mission.seatsExhausted === true}
                  aria-describedby={acceptError?.missionId === mission.id ? `accept-error-${mission.id}` : undefined}
                  onClick={() => void onAccept(mission)}
                >
                  {mission.seatsExhausted ? t.seatsExhausted : t.participate}
                </button>
                {acceptError?.missionId === mission.id ? (
                  <p id={`accept-error-${mission.id}`} className="mt-2 text-sm text-red-400" role="alert">
                    {acceptError.message}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {hasAssignments ? (
        <section className="mb-8 space-y-4">
          <h2 className="text-sm font-medium uppercase tracking-[0.14em] text-foreground/55">{t.myMissions}</h2>
          {pendingAccepted ? (
            <article className="rounded-2xl border border-border bg-background/80 p-4">
              <h3
                id={`assignment-heading-${pendingAccepted.assignmentId}`}
                tabIndex={-1}
                className="font-medium focus:outline focus:outline-2 focus:outline-accent"
              >
                {pendingAccepted.missionTitle}
              </h3>
              <div className="mt-3 space-y-2 text-sm" role="status">
                <p className="font-medium text-foreground/90">{t.missionAccepted}</p>
                <p className="text-foreground/60">{t.missionAcceptedReload}</p>
                <button
                  type="button"
                  className="rounded-lg border border-border px-3 py-1.5"
                  onClick={() => void refreshAcceptedStatus()}
                >
                  {t.refreshStatus}
                </button>
              </div>
            </article>
          ) : null}
          {visibleAssignments.map((assignment) => (
            <article key={assignment.id} className="rounded-2xl border border-border bg-background/80 p-4">
              <h3
                id={`assignment-heading-${assignment.id}`}
                tabIndex={-1}
                className="font-medium focus:outline focus:outline-2 focus:outline-accent"
              >
                {assignment.missionTitle}
              </h3>
              {accepted?.assignmentId === assignment.id ? (
                <p className="mt-2 text-sm font-medium text-foreground/90" role="status">
                  {t.missionAccepted}
                </p>
              ) : null}
              {evidenceReloadId === assignment.id || (evidenceSavedId === assignment.id && assignment.state === "active") ? (
                <div className="mt-3 space-y-2 text-sm" role="status">
                  <p className="font-medium text-foreground/90">{t.evidenceSaved}</p>
                  {evidenceReloadId === assignment.id ? (
                    <>
                      <p className="text-foreground/60">{t.evidenceSavedReload}</p>
                      <button
                        type="button"
                        className="rounded-lg border border-border px-3 py-1.5"
                        onClick={() => void refreshEvidenceStatus()}
                      >
                        {t.refreshStatus}
                      </button>
                    </>
                  ) : (
                    <p className="text-foreground/60">{t.evidenceSubmittedInReview}</p>
                  )}
                </div>
              ) : null}
              {assignment.state === "active" && evidenceReloadId !== assignment.id && evidenceSavedId !== assignment.id ? (
                <>
                  {accepted?.assignmentId === assignment.id ? null : (
                    <>
                      {instawardsDemo ? <p className="mt-2 text-sm text-emerald-300">{demoCopy.joined}</p> : null}
                      <p className="mt-2 text-sm text-foreground/65">
                        {assignment.evidenceTemplate === "digital-promotion" ? t.sendEvidenceUrlHint : t.sendEvidenceHint}
                      </p>
                      <p className="mt-1 text-sm text-foreground/55">{t.missionAfterSend}</p>
                    </>
                  )}
                  <form onSubmit={(event) => onEvidence(event, assignment.id)} className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <label className="flex-1 text-sm">
                      <span className="mb-1 block text-foreground/70">
                        {assignment.evidenceTemplate === "digital-promotion" ? t.evidenceUrl : t.evidence}
                      </span>
                      <input
                        id={`evidence-${assignment.id}`}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                        aria-invalid={evidenceError?.assignmentId === assignment.id}
                        aria-describedby={
                          evidenceError?.assignmentId === assignment.id
                            ? `evidence-error-${assignment.id}`
                            : undefined
                        }
                        placeholder={assignment.evidenceTemplate === "digital-promotion" ? t.evidenceUrl : t.evidence}
                        value={statements[assignment.id] ?? ""}
                        disabled={sendingEvidenceId !== null}
                        onChange={(event) =>
                          setStatements((current) => ({ ...current, [assignment.id]: event.target.value }))
                        }
                        required
                      />
                    </label>
                    <button
                      className="rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-60 sm:self-end"
                      type="submit"
                      disabled={sendingEvidenceId !== null}
                      aria-busy={sendingEvidenceId === assignment.id}
                    >
                      {sendingEvidenceId === assignment.id ? t.evidenceSending : t.sendEvidence}
                    </button>
                  </form>
                  {accepted?.assignmentId === assignment.id ? (
                    <>
                      <p className="mt-2 text-sm text-foreground/65">
                        {assignment.evidenceTemplate === "digital-promotion" ? t.sendEvidenceUrlHint : t.sendEvidenceHint}
                      </p>
                      <p className="mt-1 text-sm text-foreground/55">{t.missionAfterSend}</p>
                    </>
                  ) : null}
                  {evidenceError?.assignmentId === assignment.id ? (
                    <p id={`evidence-error-${assignment.id}`} className="mt-2 text-sm text-red-400" role="alert">
                      {evidenceError.message}
                    </p>
                  ) : null}
                </>
              ) : null}
              {assignment.state === "evidence-submitted" ? (
                <div className="mt-3 space-y-1 text-sm" role="status">
                  <p className="font-medium text-foreground/90">{t.evidenceSubmittedInReview}</p>
                  <p className="text-foreground/60">{t.evidenceAwaitingReview}</p>
                  {assignment.evidenceText ? (
                    <div className="mt-2">
                      <p className="text-xs uppercase tracking-wide text-foreground/45">{t.evidence}</p>
                      <EvidenceBody text={assignment.evidenceText} openLabel={t.openEvidenceLink} />
                    </div>
                  ) : null}
                </div>
              ) : null}
              {assignment.state === "verified" && !assignment.reward ? (
                <div className="mt-3 space-y-1 text-sm" role="status">
                  <p className="font-medium text-foreground/90">{t.approvedRewardPending}</p>
                </div>
              ) : null}
              {assignment.state === "rejected" ? (
                <div className="mt-3 space-y-2 text-sm">
                  <p className="text-foreground/60">{t.stateRejected}</p>
                  {assignment.rejectionReason ? (
                    <p className="text-foreground/80">
                      {t.rejectionReason}: {assignment.rejectionReason}
                    </p>
                  ) : null}
                  <p className="text-foreground/70">{t.participationClosed}</p>
                  {desk && desk.missions.length > 0 ? (
                    <button
                      type="button"
                      className="rounded-lg border border-border px-3 py-1.5"
                      onClick={() =>
                        document.getElementById("fan-available-missions")?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        })
                      }
                    >
                      {t.viewAvailableMissions}
                    </button>
                  ) : (
                    <p className="text-foreground/60">{t.noMissionsAvailable}</p>
                  )}
                </div>
              ) : null}
              {assignment.reward ? (
                <div className="mt-3 space-y-1 text-sm" role="status">
                  <p className="font-medium text-emerald-300">{t.stateRewardAuthorized}</p>
                  <p className="text-lg font-semibold">
                    {dollars(assignment.reward.authorized.units, assignment.reward.authorized.scale)}
                  </p>
                </div>
              ) : null}
              {desk?.stellar?.payouts
                ?.filter((payout) => payout.rewardEntitlementId === assignment.reward?.id)
                .map((payout) => <PayoutStatus key={payout.id} payout={payout} />)}
            </article>
          ))}
        </section>
      ) : null}

      {phase === "ready" && desk ? (
        <div className="mb-8 grid gap-4 md:grid-cols-2">
          {earned?.reward ? (
            <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
              <p className="text-xs uppercase tracking-[0.16em] text-foreground/55">{t.rewardEarned}</p>
              <p className="mt-2 text-4xl font-semibold tracking-tight">
                {dollars(earned.reward.authorized.units, earned.reward.authorized.scale)}
              </p>
            </section>
          ) : null}
          <section className="rounded-2xl border border-accent/40 bg-accent/10 p-6">
            <p className="text-xs uppercase tracking-[0.16em] text-foreground/55">{t.available}</p>
            <p className="mt-2 text-4xl font-semibold tracking-tight">
              {power ? dollars(power.units, power.scale) : "$0"}
            </p>
            {!power ? <p className="mt-2 text-sm text-foreground/60">{t.emptyPower}</p> : null}
          </section>
        </div>
      ) : null}

      {!instawardsDemo && earned?.reward ? (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-[0.14em] text-foreground/55">{t.chooseRelease}</h2>
          {!desk || desk.targets.length === 0 ? (
            <p className="text-sm text-foreground/60">{t.noReleases}</p>
          ) : (
            <form
              onSubmit={(event) => onRedeem(event, earned.reward!)}
              aria-busy={pendingSupport}
              className="grid gap-3 md:grid-cols-2"
            >
              {desk.targets.map((target) => (
                <label
                  key={target.id}
                  className={`rounded-2xl border p-4 ${pendingSupport ? "" : "cursor-pointer"} ${target.id === releaseId ? "border-accent" : "border-border"}`}
                >
                  <input
                    className="sr-only"
                    type="radio"
                    name="release"
                    checked={target.id === releaseId}
                    disabled={pendingSupport}
                    onChange={() => {
                      if (pendingSupportRef.current) return;
                      setReleaseId(target.id);
                    }}
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={releaseCoverSrc(target.coverUrl)}
                    alt=""
                    className="mb-3 h-36 w-full rounded-xl object-cover bg-border/30"
                  />
                  <p className="font-semibold">{target.title}</p>
                  <p className="text-sm text-foreground/60">{target.artistName ?? t.artist}</p>
                </label>
              ))}
              <div className="md:col-span-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm sm:w-40 disabled:opacity-60"
                  aria-label={t.amount}
                  placeholder={t.amount}
                  value={amount}
                  disabled={pendingSupport}
                  onChange={(event) => setAmount(event.target.value)}
                />
                <button
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background disabled:opacity-60"
                  type="submit"
                  disabled={!supportAllowed}
                >
                  {supportLabel}
                </button>
              </div>
            </form>
          )}
        </section>
      ) : null}

      <div className="mt-8">
        <StellarFanPanel stellar={desk?.stellar ?? null} onChanged={load} />
        {instawardsDemo ? (
          <p className="mb-8 text-sm text-foreground/70">{demoCopy.fanNotice}</p>
        ) : (
          <TestnetProof story="fan" />
        )}
      </div>

      {supportGroups.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-sm font-medium uppercase tracking-[0.14em] text-foreground/55">{t.yourSupports}</h2>
          <div className="mt-4 space-y-4">
            {supportGroups.map((group) => (
              <article key={group.releaseId} className="rounded-2xl border border-border bg-background/80 p-5">
                <h3 className="text-lg font-semibold">{group.releaseTitle}</h3>
                {group.total ? (
                  <p className="mt-1 text-sm font-medium">
                    {t.totalSupported}: {supportMoney(group.total)}
                  </p>
                ) : null}
                <ul className="mt-4 space-y-3">
                  {group.rows.map((row) => (
                    <li
                      key={row.redemptionId}
                      className={`rounded-xl px-4 py-3 ${row.redemptionId === justSupported ? "bg-accent/10" : "bg-border/20"}`}
                    >
                      <p className="text-xs uppercase tracking-[0.14em] text-foreground/45">{t.supportRegistered}</p>
                      <p className="mt-1 text-lg font-semibold">
                        {supportMoney(row.amount)} → {group.releaseTitle}
                      </p>
                      <ul className="mt-2 space-y-1 text-sm text-foreground/70">
                        {row.participants.map((participant, index) => (
                          <li key={`${row.redemptionId}-${participant.name ?? "participant"}-${index}`}>
                            {participant.name ?? t.artist}
                            {typeof participant.shareBps === "number" ? ` · ${participant.shareBps / 100}%` : ""}
                          </li>
                        ))}
                      </ul>
                      <StellarProofCard redemptionId={row.redemptionId} />
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
