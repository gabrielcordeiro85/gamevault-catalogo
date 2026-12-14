import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GameDetailPage from "@/components/GameDetailPage";
import { isAdminSession } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const item = await getDb().getItemById(id);
  if (!item) {
    return { title: "Link não encontrado — GameVault" };
  }

  const desc =
    item.description ||
    `${item.site_name} • ${item.platform}${item.file_size ? ` • ${item.file_size}` : ""}`;

  return {
    title: `${item.title} — GameVault`,
    description: desc,
    openGraph: {
      title: item.title,
      description: desc,
      images: item.image_url ? [item.image_url] : undefined,
    },
  };
}

export default async function GamePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const db = getDb();
  const item = await db.getItemById(id);

  if (!item) {
    notFound();
  }

  const [relatedItems, isAdmin] = await Promise.all([
    db.getRelatedItems(item, 6),
    isAdminSession(),
  ]);

  return (
    <GameDetailPage
      initialItem={item}
      relatedItems={relatedItems}
      canEdit={isAdmin}
    />
  );
}
