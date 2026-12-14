import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { LINK_HEALTH_LABELS, STATUS_LABELS } from "@/lib/types";

export const dynamic = "force-dynamic";

function escapeCsvField(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  const safe = str.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (/[",\n;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function GET(request: NextRequest) {
  try {
    const format = request.nextUrl.searchParams.get("format") || "json";
    const items = await getDb().listAllItems();
    const dateSlug = new Date().toISOString().slice(0, 10);

    if (format === "csv") {
      const headers = [
        "Título",
        "URL",
        "Fonte",
        "Categoria",
        "Plataforma",
        "Title ID",
        "Tamanho",
        "Preço",
        "Status",
        "Status do Link",
        "Erro do Link",
        "Nota",
        "Favorito",
        "Tags",
        "Enviado por",
        "Data envio",
        "Descrição",
        "Notas",
      ];

      const lines = [headers.map(escapeCsvField).join(",")];
      for (const item of items) {
        lines.push(
          [
            item.title,
            item.url,
            item.site_name,
            item.category,
            item.platform,
            item.title_id ?? "",
            item.file_size ?? "",
            item.price_info ?? "",
            STATUS_LABELS[item.status] ?? item.status,
            LINK_HEALTH_LABELS[item.link_status] ?? item.link_status,
            item.link_error ?? "",
            item.rating,
            item.is_favorite ? "Sim" : "Não",
            item.tags.join(" | "),
            item.sender ?? "",
            item.sent_at ?? "",
            item.description,
            item.notes,
          ]
            .map(escapeCsvField)
            .join(",")
        );
      }

      const bom = "\uFEFF";
      return new NextResponse(bom + lines.join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="gamevault-catalogo-${dateSlug}.csv"`,
        },
      });
    }

    return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), total: items.length, items }, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="gamevault-catalogo-${dateSlug}.json"`,
      },
    });
  } catch (err) {
    console.error("GET /api/export error:", err);
    return NextResponse.json(
      { error: "Erro ao exportar catálogo." },
      { status: 500 }
    );
  }
}
