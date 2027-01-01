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
export async function detectText(content: Buffer, width: number, height: number): Promise<Box[]> {
  const python = process.env.WEEKLY_PHOTO_PYTHON;
  if (!python || !isAbsolute(python)) throw Error("Photo screening unavailable");
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(python, ["-I", "-B", join(process.cwd(), "scripts/weekly-photo-regions.py")],
      { env: { NODE_ENV: process.env.NODE_ENV, OPENBLAS_NUM_THREADS: "1" }, timeout: 15000, maxBuffer: 8192 },
      (err, stdout) => err ? reject(Error("Photo screening unavailable")) : resolve(stdout));
    child.stdin?.on("error", () => reject(Error("Photo screening interrupted")));
    child.stdin?.end(content);
  });
  const result = JSON.parse(output);
  if (result?.width !== width || result.height !== height || !validBoxes(result.boxes, width, height))
    throw Error("Invalid photo review");
  return result.boxes;
}

// Confirm positive detection before leasing any due accounts. A successful
// process exit alone cannot prove that the detector found visible lettering.
export async function photoReviewReady() {
  try {
    const { default: sharp } = await import("sharp");
    const fixture = await sharp(Buffer.from(
      '<svg width="480" height="240" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="white"/><text x="30" y="140" font-size="44" fill="black">DEALER 12345</text></svg>',
    )).png().toBuffer();
    return (await detectText(fixture, 480, 240)).some(
      ([left, top, right, bottom]) => left < 360 && right > 30 && bottom > 100 && top < 140,
    );
  } catch {
    return false;
  }
}
