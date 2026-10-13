import { notFound } from "next/navigation";
import { getArtistById } from "@/data/mock";
import ArtistCatalog from "./ArtistCatalog";

export default async function ArtistDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!getArtistById(id)) notFound();
  return <ArtistCatalog id={id} />;
}
