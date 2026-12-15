import CatalogApp from "@/components/CatalogApp";
import { isAdminAuthEnabled, isAdminSession } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import type { SortOption } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const pick = (k: string) => {
    const v = sp[k];
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };

  const initialFilters = {
    q: pick("q") ?? "",
    tag: pick("tag") ?? "all",
    platform: pick("platform") ?? "all",
    category: pick("category") ?? "all",
    status: pick("status") ?? "all",
    link_status: pick("link_status") ?? "all",
    sender: pick("sender") ?? "all",
  };

  const [initialData, initialIsAdmin] = await Promise.all([
    getDb().listItems({
      q: initialFilters.q || undefined,
      tag: initialFilters.tag !== "all" ? initialFilters.tag : undefined,
      platform:
        initialFilters.platform !== "all" ? initialFilters.platform : undefined,
      category:
        initialFilters.category !== "all" ? initialFilters.category : undefined,
      status:
        initialFilters.status !== "all" ? initialFilters.status : undefined,
      link_status:
        initialFilters.link_status !== "all"
          ? initialFilters.link_status
          : undefined,
      sender:
        initialFilters.sender !== "all" ? initialFilters.sender : undefined,
      sort: (pick("sort") as SortOption) || "sent_desc",
      page: Math.max(1, Number(pick("page") || "1") || 1),
      limit: 20,
    }),
    isAdminSession(),
  ]);

  return (
    <CatalogApp
      initialData={initialData}
      initialIsAdmin={initialIsAdmin}
      authEnabled={isAdminAuthEnabled()}
      initialFilters={initialFilters}
    />
  );
}
