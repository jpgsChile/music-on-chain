import { headers } from "next/headers";
import { NextRequest } from "next/server";
import { resolveStudioSyntheticHarnessAccess } from "@/lib/pilot/studioSyntheticHarnessAccess";
import { StudioHarnessClient } from "./StudioHarnessClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function searchParamsToQuery(sp: SearchParams): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(sp || {})) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const v of value) qs.append(key, v);
    } else {
      qs.set(key, value);
    }
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

/**
 * Isolated DEV entrypoint for synthetic Studio identity.
 * Production StudioAuthGate / Privy path is unchanged.
 * Server guard + session verification run before any catalog UI.
 */
export default async function StudioSyntheticHarnessPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const h = await headers();
  const sp = await searchParams;
  const host = h.get("host");
  const cookie = h.get("cookie") ?? "";
  const forwardedHost = h.get("x-forwarded-host");
  const query = searchParamsToQuery(sp);

  const request = new NextRequest(
    `http://${host || "127.0.0.1"}/pilot/studio-harness${query}`,
    {
      headers: {
        host: host ?? "",
        cookie,
        ...(forwardedHost ? { "x-forwarded-host": forwardedHost } : {}),
        ...(h.get("authorization")
          ? { authorization: h.get("authorization")! }
          : {}),
        ...(h.get("x-actor-ref") ? { "x-actor-ref": h.get("x-actor-ref")! } : {}),
      },
    }
  );

  const access = await resolveStudioSyntheticHarnessAccess(request);
  if (!access.ok) {
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-lg font-semibold text-foreground">Harness unavailable</h1>
        <p className="mt-2 text-sm text-foreground/55" data-testid="studio-harness-denied">
          {access.error}
        </p>
        <p className="mt-4 text-xs text-foreground/40">HTTP {access.status}</p>
      </main>
    );
  }

  return (
    <StudioHarnessClient
      actorRef={access.session.actorRef}
      runId={access.runId}
    />
  );
}
