import { NextRequest, NextResponse } from "next/server";
import { getPublishedPublicProfileByWallet } from "@/lib/artist-profile/publicCatalog";

/**
 * GET /api/artist/profile/[wallet]
 * Public lookup by wallet capability. Not Actor identity.
 * Returns the published public projection only.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ wallet: string }> }
) {
  const { wallet } = await params;
  if (!wallet?.trim()) {
    return NextResponse.json(
      { error: "Wallet address required" },
      { status: 400 }
    );
  }

  try {
    const profile = await getPublishedPublicProfileByWallet(wallet);
    if (!profile) {
      return NextResponse.json(null, { status: 200 });
    }
    return NextResponse.json(profile);
  } catch (e) {
    console.error("[GET /api/artist/profile/[wallet]]", e);
    return NextResponse.json(
      { error: "Failed to fetch profile" },
      { status: 500 }
    );
  }
}
