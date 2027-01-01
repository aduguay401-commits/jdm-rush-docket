import "server-only";
import { execFile } from "node:child_process";
import { isAbsolute, join } from "node:path";

export type Box = [number, number, number, number];

export function validBoxes(boxes: unknown, width: number, height: number): boxes is Box[] {
  return Array.isArray(boxes) && boxes.length <= 64 && boxes.every(box =>
    Array.isArray(box) && box.length === 4 && box.every(Number.isSafeInteger) &&
    0 <= box[0] && box[0] < box[2] && box[2] <= width &&
    0 <= box[1] && box[1] < box[3] && box[3] <= height);
}

// Only the image crosses stdin. No source URL, API keys, customer or vehicle data.
type Mode = "initial" | "rescan";

async function inspect(content: Buffer, width: number, height: number, mode: Mode) {
  const python = process.env.WEEKLY_PHOTO_PYTHON;
  const model = process.env.WEEKLY_PLATE_MODEL;
  if (!python || !isAbsolute(python) || !model || !isAbsolute(model)) throw Error("Photo screening unavailable");
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(python, ["-I", "-B", join(process.cwd(), "scripts/weekly-photo-regions.py"), mode],
      { env: { NODE_ENV: process.env.NODE_ENV, OPENBLAS_NUM_THREADS: "1", WEEKLY_PLATE_MODEL: model }, timeout: 15000, maxBuffer: 8192 },
      (err, stdout) => err ? reject(Error("Photo screening unavailable")) : resolve(stdout));
    child.stdin?.on("error", () => reject(Error("Photo screening interrupted")));
    child.stdin?.end(content);
  });
  const result = JSON.parse(output);
  if (result?.mode !== mode || result.width !== width || result.height !== height ||
      !validBoxes(result.text, width, height) || !validBoxes(result.plates, width, height) ||
      result.text.length + result.plates.length > 64 || (mode === "rescan" && result.plates.length))
    throw Error("Invalid photo review");
  return { text: result.text as Box[], plates: result.plates as Box[] };
}

// A covered plate still has the outline of a plate. Rescan the actual
// encoded file for remaining text after covering the whole original plate.
export async function detectRegions(content: Buffer, width: number, height: number, mode: Mode = "initial") {
  const { text, plates } = await inspect(content, width, height, mode);
  return [...text, ...plates];
}

// Confirm positive detection before leasing any due accounts. A successful
// process exit alone cannot prove that the detector found visible lettering.
export async function photoReviewReady() {
  try {
    const { default: sharp } = await import("sharp");
    const fixture = await sharp(Buffer.from(
      `<svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
        <rect width="640" height="480" fill="#777"/>
        <rect y="100" width="640" height="260" rx="80" fill="#2a3037"/>
        <rect x="80" y="130" width="480" height="90" rx="20" fill="#151515"/>
        <rect x="200" y="240" width="240" height="90" rx="9" fill="#fafafa" stroke="black" stroke-width="5"/>
        <text x="211" y="303" font-size="49" font-weight="bold" font-family="sans-serif" fill="#282828">AB 1234</text>
        </svg>`,
    )).png().toBuffer();
    const { text, plates } = await inspect(fixture, 640, 480, "initial");
    const containsLabel = ([left, top, right, bottom]: Box) =>
      left < 250 && right > 370 && top < 275 && bottom > 285;
    return text.some(containsLabel) && plates.some(containsLabel);
  } catch {
    return false;
  }
}
