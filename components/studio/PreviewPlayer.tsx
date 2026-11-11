"use client";

import { useEffect, useRef, useState } from "react";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import {
  fetchPreviewPlaybackGrant,
  grantNeedsRenewal,
} from "@/lib/media/previewPlayback";

type PlayerState = "idle" | "loading" | "playing" | "paused" | "error";

/**
 * Minimal authenticated PREVIEW player for Artist Studio / DEV harness.
 * Does not persist signed URLs. Does not poll. Renews only on play when near expiry.
 */
export function PreviewPlayer(props: {
  artistProfileId: string;
  mediaAssetId: string;
}) {
  const locale = useLocale();
  const t = getTranslations(locale).previewPlayer;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const grantRef = useRef<{ url: string; expiresAt: string } | null>(null);
  const [state, setState] = useState<PlayerState>("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.setAttribute("referrerpolicy", "no-referrer");
    }
    return () => {
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      grantRef.current = null;
    };
  }, []);

  async function ensureGrant(): Promise<string> {
    const current = grantRef.current;
    if (current && !grantNeedsRenewal(current.expiresAt)) {
      return current.url;
    }
    const grant = await fetchPreviewPlaybackGrant({
      artistProfileId: props.artistProfileId,
      mediaAssetId: props.mediaAssetId,
    });
    grantRef.current = { url: grant.url, expiresAt: grant.expiresAt };
    return grant.url;
  }

  async function onPlayClick() {
    setError(null);
    setState("loading");
    try {
      const url = await ensureGrant();
      const audio = audioRef.current;
      if (!audio) throw new Error("AUDIO_MISSING");
      if (audio.src !== url) {
        audio.src = url;
      }
      await audio.play();
      setState("playing");
    } catch (e) {
      setState("error");
      setError(e instanceof Error ? e.message : t.error);
      grantRef.current = null;
    }
  }

  function onPauseClick() {
    audioRef.current?.pause();
    setState("paused");
  }

  return (
    <div className="space-y-3">
      <audio
        ref={audioRef}
        preload="none"
        controls={false}
        onEnded={() => setState("idle")}
        onPause={() => {
          if (state === "playing") setState("paused");
        }}
        onPlay={() => setState("playing")}
        onError={() => {
          setState("error");
          setError(t.error);
          grantRef.current = null;
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {state === "playing" ? (
          <button
            type="button"
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background"
            onClick={onPauseClick}
          >
            {t.pause}
          </button>
        ) : (
          <button
            type="button"
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background disabled:opacity-60"
            onClick={onPlayClick}
            disabled={state === "loading" || !props.artistProfileId || !props.mediaAssetId}
          >
            {state === "loading" ? t.loading : t.play}
          </button>
        )}
        <span className="text-sm text-foreground/60" role="status">
          {state === "idle" && t.idle}
          {state === "loading" && t.loading}
          {state === "playing" && t.playing}
          {state === "paused" && t.paused}
          {state === "error" && (error || t.error)}
        </span>
      </div>
    </div>
  );
}
