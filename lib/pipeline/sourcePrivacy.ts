import "server-only";

// Check decoded content but never return the decoded copy to the browser.
const privateSource = [
  /asnet|\bas[\W_]+net(?:2)?\b|be[\W_]*forward(?!ed\b|ing\b)/i,
  /\b(?:japan_stock|exhibition_number|auction_count|corner_id)\b/i,
  /\/asdata\/|photos\.jdmrushimports\.ca\/photos\//i,
  // Keep public JRM codes and UUIDs intact.
  /(?<!JRM-)\b(?:B[F-Z]|C[A-Z])\d{6}\b(?!-[a-f0-9]{4}-)/i,
];
export const withheld = "[Private details withheld]";

export function mentionsSource(value: string): boolean {
  let text = value;
  for (let i = 0; i < 3; i++) {
    text = text.replace(/(?:%[a-f0-9]{2})+/gi, part => {
      try { return decodeURIComponent(part); } catch { return part; }
    }).replace(/&#(x[\da-f]+|\d+);?/gi, (_, code: string) => {
      const n = code[0].toLowerCase() === "x" ? parseInt(code.slice(1),16) : Number(code);
      return n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }).replace(/&amp;/gi, "&").replace(/&(?:nbsp|period|hyphen|lowbar);/gi, " ")
      .normalize("NFKC").replace(/\p{Cf}/gu, "");
  }
  const visible = text.replace(/<[^>]*>/g, "");
  return privateSource.some(pattern => pattern.test(text) || pattern.test(visible));
}

export function containsPrivate(value: unknown): boolean {
  if (typeof value === "string") return mentionsSource(value);
  return !!value && typeof value === "object" && Object.values(value).some(containsPrivate);
}
