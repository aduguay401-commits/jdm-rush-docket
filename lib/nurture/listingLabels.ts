import { mentionsSource } from "../pipeline/sourcePrivacy";
// Translate structured fields only. Free-form seller text can contain claims
// about condition or modifications that we cannot verify.
const colours: Record<string, string> = {
  ホワイト: "White",
  白: "White",
  パール: "Pearl",
  パールホワイト: "Pearl White",
  ホワイトパール: "Pearl White",
  ブラック: "Black",
  黒: "Black",
  グレー: "Grey",
  シルバー: "Silver",
  銀: "Silver",
  グリーン: "Green",
  ブルー: "Blue",
  レッド: "Red",
  ブラウン: "Brown",
  ワイン: "Wine",
  ゴールド: "Gold",
  ベージュ: "Beige",
  イエロー: "Yellow",
  パープル: "Purple",
  その他: "Other",
};

function english(value: string) {
  if (mentionsSource(value)) return undefined;
  return /^[a-z0-9][a-z0-9 .+/()-]{0,49}$/i.test(value) ? value : undefined;
}

export function paintLabel(raw?: string) {
  const text = raw?.normalize("NFKC").trim() ?? "";
  const paint = text.replace(/色替有|色替え|全P/gi, "").trim();
  const label = Object.hasOwn(colours, paint) ? colours[paint] : english(paint);
  if (paint === text) return label;
  const change = /色替/.test(text) ? "colour changed" : "repainted";
  return label ? label + " (" + change + ")" : change;
}

export function trimLabel(raw?: string) {
  const text =
    raw
      ?.normalize("NFKC")
      .trim()
      .replace(/^[★☆]+/, "")
      .split(/[★☆、]/)[0] ?? "";
  const translated = text
    .replaceAll("ツアラー", " Tourer ")
    .replaceAll("アバンテ", " Avante ")
    .replaceAll("ロードリー", "Lordly")
    .replaceAll("ターボ", "Turbo")
    .replaceAll("グランドパッケージ", " Grand Package")
    .replaceAll("スポーツ", " Sports")
    .replaceAll("エディション", " Edition")
    .replaceAll("リミテッド", " Limited")
    .replace(/\s+/g, " ")
    .trim();
  return english(translated);
}

export function transmissionCode(raw?: string) {
  const code = raw?.normalize("NFKC").trim().toUpperCase();
  if (!code) return undefined;
  if (/^[FIC]AT$/.test(code)) return "AT";
  if (/^[FIC]MT$/.test(code)) return "MT";
  const gear = code.match(/^[FIC]([AM])([3-9])$/);
  if (gear) return gear[1] + "T" + gear[2];
  return /^(?:[AM]T[3-9]?|[3-9][AM]T|CVT|AUTOMATIC|MANUAL)$/.test(code)
    ? code
    : undefined;
}

export function transmissionLabel(raw?: string) {
  const code = transmissionCode(raw);
  if (!code || code === "CVT") return code;
  const gears = code.match(/[3-9]/)?.[0];
  const manual = code.includes("M") && code !== "AUTOMATIC";
  return gears
    ? gears + "-speed " + (manual ? "manual" : "automatic")
    : manual
      ? "Manual"
      : "Automatic";
}
