import "server-only";
import { createHash } from "node:crypto";
import type { Listing, Match } from "./weeklyTypes";

// Hold across angles and merged aliases until staff independently verify the
// listing. Store only a digest of source:lowercase-reference in the repository.
const reviewHolds = new Set([
  // 2027-01-01: the white 1995 Supra at 60,890 km has a red exterior photo.
  "a81509ab557f33b48caec3dc0c7d3351dcf3645eaa913ce2bd2e05e0b59188e4",
]);

export function heldForColour(car: Listing & Partial<Pick<Match, "sources">>) {
  return [car, ...(car.sources ?? [])].some(({ source, ref }) =>
    reviewHolds.has(createHash("sha256").update(source + ":" + ref.trim().toLowerCase()).digest("hex")),
  );
}

type Image = { pixels: Buffer; width: number; height: number };

// A rejection signal only. Do not infer a paint name from a photo. Sample
// the centre, avoiding sky, borders and the stock footer. Require the same
// strong primary hue over most of two bands to ignore small lamps and signs.
export function photoColourConflict(label: string | undefined, image: Image) {
  const paint = label?.trim().toLowerCase();
  if (!paint || !/^(?:white|pearl white|black|silver|gr[ae]y|red|green|blue)$/.test(paint))
    return false;
  const { pixels, width, height } = image;
  const colours = ["red", "green", "blue"];
  const bands = [0, 0, 0];
  for (const top of [0.32, 0.47, 0.62]) {
    const votes = [0, 0, 0];
    // A fixed grid bounds work even for the largest permitted source image.
    for (let row = 0; row < 16; row++) {
      const y = Math.floor(height * (top + 0.15 * (row + 0.5) / 16));
      for (let col = 0; col < 48; col++) {
        const x = Math.floor(width * (0.25 + 0.5 * (col + 0.5) / 48));
        const i = 3 * (y * width + x);
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        if (r > 105 && r - Math.max(g, b) > 65) votes[0]++;
        if (g > 105 && g - Math.max(r, b) > 65) votes[1]++;
        if (b > 105 && b - Math.max(r, g) > 65) votes[2]++;
      }
    }
    for (let i = 0; i < colours.length; i++) {
      if (votes[i] > 16 * 48 / 2) bands[i]++;
    }
  }
  return bands.some((count, i) => count >= 2 && colours[i] !== paint);
}
