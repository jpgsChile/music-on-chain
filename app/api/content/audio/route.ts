import { createReadStream, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { resolveProtectedFile, verifyCapability } from "@/lib/domain/payments/pilot/contentAccess";
import { pilotAudioRevocations } from "@/lib/domain/payments/pilot/audioRevocation";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const secret = process.env.MOC_CONTENT_URL_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CONTENT_URL_SECRET_MISSING" }, { status: 503 });
  }
  const token = request.nextUrl.searchParams.get("token");
  const assetId = request.nextUrl.searchParams.get("assetId");
  const actorRef = request.nextUrl.searchParams.get("actorRef");
  if (!token || !assetId || !actorRef) {
    return NextResponse.json({ error: "MISSING_AUTHORIZATION" }, { status: 401 });
  }
  const verified = verifyCapability({
    token,
    secret,
    nowMs: Date.now(),
    actorRef,
    assetId,
    revokedJti: pilotAudioRevocations(),
  });
  if (!verified.ok) {
    return NextResponse.json({ error: verified.reason }, { status: 403 });
  }
  try {
    const file = resolveProtectedFile(
      verified.claims.assetId,
      path.join(process.cwd(), "storage/protected-audio"),
    );
    const size = statSync(file).size;
    const range = parseByteRange(request.headers.get("range"), size);
    if (range === "unsatisfiable") {
      return new NextResponse(null, {
        status: 416,
        headers: {
          "Content-Range": `bytes */${size}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "private, no-store",
        },
      });
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? size - 1;
    const stream = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
    const headers: Record<string, string> = {
      "Content-Type": "audio/wav",
      "Cache-Control": "private, no-store",
      "Accept-Ranges": "bytes",
      "Content-Length": String(end - start + 1),
    };
    if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    return new NextResponse(stream, { status: range ? 206 : 200, headers });
  } catch {
    return NextResponse.json({ error: "UNKNOWN_ASSET" }, { status: 404 });
  }
}

function parseByteRange(
  header: string | null,
  size: number,
): { start: number; end: number } | "unsatisfiable" | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || size <= 0) return "unsatisfiable";
  const startRaw = match[1] ?? "";
  const endRaw = match[2] ?? "";
  if (startRaw === "" && endRaw === "") return "unsatisfiable";
  if (startRaw === "") {
    const suffix = Number(endRaw);
    if (!Number.isInteger(suffix) || suffix <= 0) return "unsatisfiable";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(startRaw);
  const end = endRaw === "" ? size - 1 : Number(endRaw);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || start >= size) {
    return "unsatisfiable";
  }
  return { start, end: Math.min(end, size - 1) };
}
