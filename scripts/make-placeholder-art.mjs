// 임시 작품 이미지 9장 생성: 히어로 원화(color.webp)를 서로 다른 영역·비율로 자르고 색조를 바꾼다.
// 실제 작품 사진이 준비되면 public/art/works/work-01.webp … work-09.webp 를 같은 이름으로 교체하면 된다.
// 실행: npm run art
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const SRC = "public/art/hero/color.webp";
const OUT = "public/art/works";
mkdirSync(OUT, { recursive: true });

// [left, top, size] (원본 2048 기준), 비율(w/h), 색조 회전(도), 채도, 밝기
const specs = [
  { x: 0.05, y: 0.08, s: 0.62, aspect: 72 / 90, hue: 0, sat: 1.15, light: 1.0 },
  { x: 0.3, y: 0.35, s: 0.6, aspect: 90 / 72, hue: 180, sat: 0.9, light: 1.0 },
  { x: 0.4, y: 0.05, s: 0.55, aspect: 1, hue: 25, sat: 1.05, light: 1.05 },
  { x: 0.15, y: 0.3, s: 0.66, aspect: 60 / 90, hue: 300, sat: 0.7, light: 0.95 },
  { x: 0.2, y: 0.2, s: 0.7, aspect: 1, hue: 340, sat: 1.25, light: 0.95 },
  { x: 0.5, y: 0.4, s: 0.5, aspect: 72 / 90, hue: 140, sat: 0.75, light: 1.0 },
  { x: 0.02, y: 0.5, s: 0.48, aspect: 90 / 60, hue: 210, sat: 0.8, light: 1.08 },
  { x: 0.35, y: 0.25, s: 0.58, aspect: 1, hue: 40, sat: 1.1, light: 1.02 },
  { x: 0.1, y: 0.12, s: 0.75, aspect: 72 / 90, hue: 60, sat: 0.95, light: 1.1 },
];

const meta = await sharp(SRC).metadata();
const W = meta.width, H = meta.height;

for (let i = 0; i < specs.length; i++) {
  const sp = specs[i];
  const size = Math.round(sp.s * Math.min(W, H));
  let cw = size, ch = size;
  if (sp.aspect > 1) ch = Math.round(size / sp.aspect);
  else cw = Math.round(size * sp.aspect);
  const left = Math.min(W - cw, Math.round(sp.x * W));
  const top = Math.min(H - ch, Math.round(sp.y * H));
  const outW = sp.aspect >= 1 ? 1200 : Math.round(1200 * sp.aspect);
  const outH = sp.aspect >= 1 ? Math.round(1200 / sp.aspect) : 1200;
  const file = `${OUT}/work-${String(i + 1).padStart(2, "0")}.webp`;
  await sharp(SRC)
    .extract({ left, top, width: cw, height: ch })
    .resize(outW, outH)
    .modulate({ hue: sp.hue, saturation: sp.sat, brightness: sp.light })
    .webp({ quality: 82 })
    .toFile(file);
  console.log(`${file}  ${outW}x${outH}`);
}
