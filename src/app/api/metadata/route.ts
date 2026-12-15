import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { findAndStoreGameCover } from "@/lib/cover-finder";
import { fetchUrlMetadata } from "@/lib/metadata";
import { cleanGameTitle, isMessyGameTitle, isSafePublicUrl } from "@/lib/url-utils";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const body = (await request.json()) as {
      url?: string;
      original_message?: string;
      title?: string;
    };
    const url = body.url?.trim();
    if (!url || !isSafePublicUrl(url)) {
      return NextResponse.json(
        { error: "Informe uma URL pública válida (http:// ou https://)." },
        { status: 400 }
      );
    }

    const metadata = await fetchUrlMetadata(url, body.original_message);
    const userTitle = body.title?.trim() ? cleanGameTitle(body.title.trim()) : "";

    if (userTitle && !isMessyGameTitle(userTitle)) {
      if (!metadata.title || isMessyGameTitle(metadata.title)) {
        metadata.title = userTitle;
      }
      if (
        !metadata.image_url ||
        /akirabox|vikingfile|vik1ngf1le|mediafire|opengraph-image/i.test(
          metadata.image_url
        )
      ) {
        metadata.image_url = await findAndStoreGameCover(userTitle);
      }
    }

    return NextResponse.json({ metadata });
  } catch (err) {
    console.error("POST /api/metadata error:", err);
    return NextResponse.json(
      { error: "Erro ao buscar metadados da URL." },
      { status: 500 }
    );
  }
}
