import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import {
  extractTextFromZip,
  parseWhatsAppExport,
} from "@/lib/whatsapp-parser";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const denied = await requireAdmin(request);
    if (denied) return denied;

    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    let rawText = "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const textField = formData.get("text");

      if (file instanceof File) {
        const lowerName = file.name.toLowerCase();
        if (lowerName.endsWith(".zip")) {
          const buffer = await file.arrayBuffer();
          rawText = await extractTextFromZip(buffer);
        } else {
          rawText = await file.text();
        }
      } else if (typeof textField === "string") {
        rawText = textField;
      }
    } else {
      const body = (await request.json()) as { text?: string };
      rawText = body.text ?? "";
    }

    if (!rawText.trim()) {
      return NextResponse.json(
        { error: "Nenhum conteúdo de texto ou arquivo válido foi enviado." },
        { status: 400 }
      );
    }

    const parsed = parseWhatsAppExport(rawText);
    const existingSet = await getDb().getExistingNormalizedUrls(
      parsed.entries.map((e) => e.normalized_url)
    );

    const entries = parsed.entries.map((entry) => ({
      ...entry,
      alreadyExists: existingSet.has(entry.normalized_url),
    }));

    const existingCount = entries.filter((e) => e.alreadyExists).length;
    return NextResponse.json({
      entries,
      stats: {
        messagesCount: parsed.messagesCount,
        totalFound: entries.length,
        newCount: entries.length - existingCount,
        existingCount,
      },
    });
  } catch (err) {
    console.error("POST /api/import/parse error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Erro ao processar o histórico do WhatsApp.",
      },
      { status: 400 }
    );
  }
}
