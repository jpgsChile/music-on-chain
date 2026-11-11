"use client";

import { useState, useCallback, useMemo, useRef, useEffect } from "react";
import type {
  ReleaseWizardState,
  WizardStep,
  ReleaseValidationErrors,
  ReleaseTrack,
  ReleaseCollaborator,
  PricingModel,
} from "@/types/upload";
import {
  INITIAL_RELEASE_STATE,
  createEmptyTrack,
  createEmptyCollaborator,
} from "@/types/upload";
import { getStepErrors } from "./validation";
import { uploadDurableMedia } from "@/lib/media/durableUpload";

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `draft-${crypto.randomUUID()}`;
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function draftStorageKey(artistProfileId: string) {
  return `moc:studio-draft:${artistProfileId}`;
}

export interface UseReleaseWizardOptions {
  actorRef: string;
  artistProfileId: string | null;
  artistWallet?: string;
  artistName?: string;
  onComplete?: (releaseId: string) => void;
}

export function useReleaseWizard({
  actorRef,
  artistProfileId,
  artistName,
  onComplete,
}: UseReleaseWizardOptions) {
  const [state, setState] = useState<ReleaseWizardState>(() => ({
    ...INITIAL_RELEASE_STATE,
    draftIdempotencyKey: newIdempotencyKey(),
  }));
  const [errors, setErrors] = useState<ReleaseValidationErrors>({});
  const savingLock = useRef(false);
  const profileRef = useRef(artistProfileId);

  useEffect(() => {
    if (profileRef.current && artistProfileId && profileRef.current !== artistProfileId) {
      // Profile switch: reset wizard — never mix releases across profiles.
      setState({
        ...INITIAL_RELEASE_STATE,
        draftIdempotencyKey: newIdempotencyKey(),
      });
      setErrors({});
      savingLock.current = false;
    }
    profileRef.current = artistProfileId;
  }, [artistProfileId]);

  // Resume DRAFT id from sessionStorage (metadata only — Files stay local).
  useEffect(() => {
    if (!artistProfileId || typeof window === "undefined") return;
    try {
      const raw = sessionStorage.getItem(draftStorageKey(artistProfileId));
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        draftId?: string;
        draftIdempotencyKey?: string;
      };
      if (!parsed.draftId || !parsed.draftIdempotencyKey) return;
      setState((s) => ({
        ...s,
        draftId: parsed.draftId!,
        draftIdempotencyKey: parsed.draftIdempotencyKey!,
        publishedId: parsed.draftId!,
        draftStatus: "saved",
      }));
      void (async () => {
        const res = await fetch(
          `/api/releases/${encodeURIComponent(parsed.draftId!)}?artistProfileId=${encodeURIComponent(artistProfileId)}`,
          { credentials: "include" }
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok || !json.value) return;
        const v = json.value as {
          id: string;
          title: string;
          releaseType: string;
          language: string;
          primaryGenre: string;
          secondaryGenre?: string;
          description?: string;
          soloCreator?: boolean;
          coverMediaAssetId?: string | null;
          status?: string;
          tracks?: {
            title: string;
            version?: string;
            durationSec?: number | null;
            explicit?: boolean;
            lyrics?: string;
            masterMediaAssetId?: string | null;
            previewMediaAssetId?: string | null;
          }[];
        };
        if (v.status && v.status !== "DRAFT") return;
        setState((s) => ({
          ...s,
          draftId: v.id,
          publishedId: v.id,
          draftStatus: "saved",
          title: v.title ?? s.title,
          releaseType: (v.releaseType as ReleaseWizardState["releaseType"]) || s.releaseType,
          language: v.language || s.language,
          primaryGenre: v.primaryGenre || s.primaryGenre,
          secondaryGenre: v.secondaryGenre ?? s.secondaryGenre,
          description: v.description ?? s.description,
          soloCreator: v.soloCreator ?? s.soloCreator,
          coverMediaAssetId: v.coverMediaAssetId ?? s.coverMediaAssetId,
          coverUploadPhase: v.coverMediaAssetId ? "ready" : s.coverUploadPhase,
          tracks:
            Array.isArray(v.tracks) && v.tracks.length
              ? v.tracks.map((t) => ({
                  ...createEmptyTrack(),
                  title: t.title,
                  version: t.version ?? "",
                  durationSec: t.durationSec ?? null,
                  explicit: Boolean(t.explicit),
                  lyrics: t.lyrics ?? "",
                  masterMediaAssetId: t.masterMediaAssetId ?? null,
                  previewMediaAssetId: t.previewMediaAssetId ?? null,
                  mediaAssetId: t.masterMediaAssetId ?? null,
                  masterUploadPhase: t.masterMediaAssetId ? "ready" : "idle",
                  previewUploadPhase: t.previewMediaAssetId ? "ready" : "idle",
                }))
              : s.tracks,
        }));
      })();
    } catch {
      /* ignore corrupt session preference */
    }
  }, [artistProfileId]);

  const setStep = useCallback((step: WizardStep) => {
    setState((s) => ({ ...s, step }));
    setErrors({});
  }, []);

  const update = useCallback(
    <K extends keyof ReleaseWizardState>(key: K, value: ReleaseWizardState[K]) => {
      setState((s) => ({ ...s, [key]: value }));
      setErrors((e) => {
        const next = { ...e };
        delete next[key as keyof ReleaseValidationErrors];
        return next;
      });
    },
    []
  );

  const patch = useCallback((partial: Partial<ReleaseWizardState>) => {
    setState((s) => ({ ...s, ...partial }));
  }, []);

  const currentErrors = useMemo(() => getStepErrors(state.step, state), [state]);

  const canProceed = useMemo(
    () => Object.keys(getStepErrors(state.step, state)).length === 0,
    [state]
  );

  const royaltyTotal = useMemo(() => {
    if (state.soloCreator) return 100;
    return state.collaborators.reduce((a, c) => a + (Number(c.percentage) || 0), 0);
  }, [state.soloCreator, state.collaborators]);

  const goNext = useCallback(() => {
    const stepErrors = getStepErrors(state.step, state);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    if (state.step < 5) setStep((state.step + 1) as WizardStep);
  }, [state, setStep]);

  const goBack = useCallback(() => {
    if (state.step > 1) setStep((state.step - 1) as WizardStep);
  }, [state.step, setStep]);

  const addTrack = useCallback(() => {
    setState((s) => ({ ...s, tracks: [...s.tracks, createEmptyTrack()] }));
  }, []);

  const updateTrack = useCallback((id: string, partial: Partial<ReleaseTrack>) => {
    setState((s) => ({
      ...s,
      tracks: s.tracks.map((t) => (t.id === id ? { ...t, ...partial } : t)),
    }));
    setErrors((e) => {
      const next = { ...e };
      delete next.tracks;
      delete next.trackFile;
      delete next.trackTitle;
      return next;
    });
  }, []);

  const removeTrack = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      tracks: s.tracks.length <= 1 ? s.tracks : s.tracks.filter((t) => t.id !== id),
    }));
  }, []);

  const addCollaborator = useCallback(() => {
    setState((s) => ({
      ...s,
      soloCreator: false,
      collaborators:
        s.collaborators.length === 0
          ? [createEmptyCollaborator("composer", 100)]
          : [...s.collaborators, createEmptyCollaborator("author", 0)],
    }));
  }, []);

  const updateCollaborator = useCallback(
    (id: string, partial: Partial<ReleaseCollaborator>) => {
      setState((s) => ({
        ...s,
        collaborators: s.collaborators.map((c) =>
          c.id === id ? { ...c, ...partial } : c
        ),
      }));
      setErrors((e) => {
        const next = { ...e };
        delete next.collaborators;
        return next;
      });
    },
    []
  );

  const removeCollaborator = useCallback((id: string) => {
    setState((s) => {
      const next = s.collaborators.filter((c) => c.id !== id);
      return {
        ...s,
        collaborators: next,
        soloCreator: next.length === 0 ? true : s.soloCreator,
      };
    });
  }, []);

  const togglePricingModel = useCallback((model: PricingModel) => {
    setState((s) => {
      const has = s.pricingModels.includes(model);
      const next = has
        ? s.pricingModels.filter((m) => m !== model)
        : [...s.pricingModels, model];
      return { ...s, pricingModels: next };
    });
    setErrors((e) => {
      const next = { ...e };
      delete next.pricingModels;
      return next;
    });
  }, []);

  /**
   * Save DRAFT — durable media + API. No mint. No PUBLISHED. No commercial unlock.
   */
  const saveDraft = useCallback(async () => {
    if (savingLock.current) return;
    const stepErrors = {
      ...getStepErrors(1, state),
      ...getStepErrors(2, state),
      ...getStepErrors(3, state),
      ...getStepErrors(4, state),
    };
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    if (!artistProfileId) {
      update("publishError", "ARTIST_PROFILE_REQUIRED");
      return;
    }

    savingLock.current = true;
    update("isPublishing", true);
    update("publishError", null);
    update("draftStatus", "saving");

    try {
      let coverMediaAssetId = state.coverMediaAssetId;
      if (state.coverFile && !coverMediaAssetId) {
        update("coverUploadPhase", "uploading");
        try {
          const cover = await uploadDurableMedia({
            artistProfileId,
            mediaKind: "COVER",
            file: state.coverFile,
            idempotencyKey: `${state.draftIdempotencyKey}:cover`,
          });
          coverMediaAssetId = cover.mediaAssetId;
          setState((s) => ({
            ...s,
            coverMediaAssetId,
            coverUploadPhase: "ready",
            coverError: null,
          }));
        } catch (e) {
          const msg = e instanceof Error ? e.message : "COVER_UPLOAD_FAILED";
          setState((s) => ({
            ...s,
            coverUploadPhase: "error",
            coverError: msg,
          }));
          throw e;
        }
      }

      const trackPayload: {
        title: string;
        version: string;
        durationSec: number | null;
        explicit: boolean;
        lyrics: string;
        masterMediaAssetId: string | null;
        previewMediaAssetId: string | null;
      }[] = [];

      const nextTracks = [...state.tracks];
      for (let i = 0; i < nextTracks.length; i++) {
        const track = nextTracks[i];
        let masterId = track.masterMediaAssetId ?? track.mediaAssetId;
        let previewId = track.previewMediaAssetId;

        if (track.file && !masterId) {
          nextTracks[i] = {
            ...track,
            masterUploadPhase: "uploading",
            mediaError: null,
          };
          setState((s) => ({
            ...s,
            tracks: s.tracks.map((t) =>
              t.id === track.id
                ? { ...t, masterUploadPhase: "uploading", mediaError: null }
                : t
            ),
          }));
          try {
            const master = await uploadDurableMedia({
              artistProfileId,
              mediaKind: "MASTER",
              file: track.file,
              idempotencyKey: `${state.draftIdempotencyKey}:master:${track.id}`,
            });
            masterId = master.mediaAssetId;
            nextTracks[i] = {
              ...nextTracks[i],
              masterMediaAssetId: masterId,
              mediaAssetId: masterId,
              masterUploadPhase: "ready",
            };
          } catch (e) {
            const msg = e instanceof Error ? e.message : "MASTER_UPLOAD_FAILED";
            nextTracks[i] = {
              ...nextTracks[i],
              masterUploadPhase: "error",
              mediaError: msg,
            };
            setState((s) => ({ ...s, tracks: nextTracks }));
            throw e;
          }
        }

        // PREVIEW is optional for incomplete DRAFT — never invent from MASTER without approval.
        trackPayload.push({
          title: track.title,
          version: track.version,
          durationSec: track.durationSec,
          explicit: track.explicit,
          lyrics: track.lyrics,
          masterMediaAssetId: masterId,
          previewMediaAssetId: previewId,
        });
      }
      setState((s) => ({ ...s, tracks: nextTracks }));

      const body = {
        artistProfileId,
        draftIdempotencyKey: state.draftIdempotencyKey,
        title: state.title,
        releaseType: state.releaseType,
        language: state.language,
        primaryGenre: state.primaryGenre,
        secondaryGenre: state.secondaryGenre,
        description: state.description,
        soloCreator: state.soloCreator,
        primaryDisplayName: artistName,
        collaborators: state.soloCreator ? [] : state.collaborators,
        coverMediaAssetId,
        tracks: trackPayload,
      };

      let releaseId = state.draftId;
      if (!releaseId) {
        const persisted = await fetch("/api/releases", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const persistedJson = await persisted.json().catch(() => ({}));
        if (!persisted.ok || !persistedJson?.ok) {
          throw new Error(
            persistedJson.error ?? "DRAFT_CREATE_FAILED"
          );
        }
        releaseId = persistedJson.value.id as string;
        if (persistedJson.value.status !== "DRAFT") {
          throw new Error("UNEXPECTED_RELEASE_STATUS");
        }
        if (persistedJson.value.publishedAt) {
          throw new Error("UNEXPECTED_PUBLISHED_AT");
        }
      } else {
        const patched = await fetch(`/api/releases/${encodeURIComponent(releaseId)}`, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            artistProfileId,
            title: state.title,
            description: state.description,
            coverMediaAssetId,
            tracks: trackPayload,
          }),
        });
        const patchedJson = await patched.json().catch(() => ({}));
        if (!patched.ok || !patchedJson?.ok) {
          throw new Error(patchedJson.error ?? "DRAFT_UPDATE_FAILED");
        }
      }

      try {
        sessionStorage.setItem(
          draftStorageKey(artistProfileId),
          JSON.stringify({
            draftId: releaseId,
            draftIdempotencyKey: state.draftIdempotencyKey,
          })
        );
      } catch {
        /* non-authoritative preference only */
      }

      setState((s) => ({
        ...s,
        draftId: releaseId,
        publishedId: releaseId,
        coverMediaAssetId,
        draftStatus: "saved",
        publishError: null,
      }));
      onComplete?.(releaseId!);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "DRAFT_SAVE_FAILED";
      setState((s) => ({
        ...s,
        publishError: msg,
        draftStatus: "error",
      }));
    } finally {
      savingLock.current = false;
      update("isPublishing", false);
    }
  }, [state, artistProfileId, artistName, update, onComplete]);

  /** @deprecated Publish is fail-closed; use saveDraft. Kept as alias for StepReview wiring. */
  const publish = saveDraft;

  const reset = useCallback(() => {
    if (artistProfileId) {
      try {
        sessionStorage.removeItem(draftStorageKey(artistProfileId));
      } catch {
        /* ignore */
      }
    }
    setState({
      ...INITIAL_RELEASE_STATE,
      draftIdempotencyKey: newIdempotencyKey(),
    });
    setErrors({});
    savingLock.current = false;
  }, [artistProfileId]);

  return {
    state,
    update,
    patch,
    errors: { ...currentErrors, ...errors },
    setErrors,
    canProceed,
    royaltyTotal,
    setStep,
    goNext,
    goBack,
    addTrack,
    updateTrack,
    removeTrack,
    addCollaborator,
    updateCollaborator,
    removeCollaborator,
    togglePricingModel,
    saveDraft,
    publish,
    reset,
  };
}

/** @deprecated */
export const useSongUploadWizard = useReleaseWizard;
