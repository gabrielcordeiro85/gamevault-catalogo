export async function lookupPlayStationTitleById(
  rawTitleId: string | null | undefined
): Promise<string | null> {
  if (!rawTitleId) return null;
  const id = rawTitleId.trim().toUpperCase();

  let lookupUrl: string | null = null;
  if (/^PPSA\d{5}$/.test(id)) {
    lookupUrl = `https://prosperopatches.com/${id}`;
  } else if (/^CUSA\d{5}$/.test(id)) {
    lookupUrl = `https://orbispatches.com/${id}`;
  }

  if (!lookupUrl) return null;

  try {
    const res = await fetch(lookupUrl, {
      signal: AbortSignal.timeout(4500),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (!res.ok) return null;

    const html = await res.text();
    const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (!match?.[1]) return null;

    let title = match[1]
      .replace(/&amp;/gi, "&")
      .replace(/&apos;|&#39;/gi, "'")
      .replace(/&quot;/gi, '"')
      .replace(/[®™]/g, "")
      .replace(new RegExp(`^${id}\\s*[:\\-–—]\\s*`, "i"), "")
      .replace(/\s*\|\s*(?:ORBISPatches|PROSPEROPatches).*$/i, "")
      .replace(/\s+/g, " ")
      .trim();

    if (
      !title ||
      title.length < 2 ||
      /^(?:404|not found|error|orbispatches|prosperopatches)/i.test(title) ||
      title.toUpperCase() === id
    ) {
      return null;
    }

    return title.slice(0, 120);
  } catch {
    return null;
  }
}
