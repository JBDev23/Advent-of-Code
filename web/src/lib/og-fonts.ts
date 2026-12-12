import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface OgFont {
  name: string;
  data: Buffer;
  style: "normal";
  weight: 400 | 700;
}

const fontsDir = join(process.cwd(), "src", "assets", "fonts");

export const OG_FONTS: OgFont[] = [
  {
    name: "Anton",
    data: readFileSync(join(fontsDir, "Anton-Regular.ttf")),
    style: "normal",
    weight: 400,
  },
  {
    name: "Space Grotesk",
    data: readFileSync(join(fontsDir, "SpaceGrotesk-Bold.ttf")),
    style: "normal",
    weight: 700,
  },
];
