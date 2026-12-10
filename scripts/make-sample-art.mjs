// 샘플 사진 25장 생성 — 전시 작품 9 · 수강생 작품 9 · 강좌 썸네일 4 · 키트 썸네일 3
// 재료: 아틀리에(히어로) 작품 9점의 Color 사진. 원본마다 다른 부분을 확대해 자르고, 비율·색조·채도·밝기를 바꾸고,
//       반전 · 회전 · 듀오톤 · 겹치기 · 거친 입자 같은 필터를 섞어 원본과 다른 그림으로 만든다.
//       고흐 · 모네(퍼블릭 도메인)는 원작 구도가 알아보이지 않게 결이 보이는 가까운 부분만 쓴다.
// 실행: node scripts/make-sample-art.mjs <원본 폴더>
//   원본 폴더에는 아틀리에 작품 순서대로 0-*.webp … 8-*.webp
//   (0 결의 시간 · 1 G_wave · 2 Green_Tree · 3 Pink_Lavender · 4 Starry_Night · 5 Monet_Water_Lilies · 6 Monochrome_Impasto · 7 Teal · 8 Irises)
import sharp from "sharp";
import { mkdirSync, readdirSync } from "node:fs";

const SRC_DIR = process.argv[2];
if (!SRC_DIR) throw new Error("원본 폴더를 주세요: node scripts/make-sample-art.mjs <폴더>");
const files = readdirSync(SRC_DIR);
const src = (i) => `${SRC_DIR}/${files.find((f) => f.startsWith(`${i}-`))}`;

// ── 도구 ──
/** 원본의 일부(비율 0..1)를 잘라 sharp 로 */
async function crop(i, x, y, w, h) {
  const m = await sharp(src(i)).metadata();
  const left = Math.round(x * m.width), top = Math.round(y * m.height);
  const width = Math.min(m.width - left, Math.round(w * m.width)), height = Math.min(m.height - top, Math.round(h * m.height));
  return sharp(await sharp(src(i)).extract({ left, top, width, height }).png().toBuffer());
}
const buf = (s) => s.png().toBuffer();
const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));

/** 흑백 → 두 색 사이 (어두운 색, 밝은 색) */
async function duotone(input, dark, light) {
  const { data, info } = await sharp(input).greyscale().raw().toBuffer({ resolveWithObject: true });
  const [d, l] = [hex(dark), hex(light)];
  const out = Buffer.alloc(info.width * info.height * 3);
  for (let p = 0; p < info.width * info.height; p++) {
    const t = data[p * info.channels] / 255;
    for (let c = 0; c < 3; c++) out[p * 3 + c] = Math.round(d[c] + (l[c] - d[c]) * t);
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
}

/** 물감 입자 같은 거친 결 (amount 0..1) */
async function grain(input, amount = 0.06, seed = 1) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280) - 0.5;
  for (let p = 0; p < info.width * info.height; p++) {
    const n = rnd() * 255 * amount * 2;
    for (let c = 0; c < 3; c++) data[p * info.channels + c] = Math.max(0, Math.min(255, data[p * info.channels + c] + n));
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).png().toBuffer();
}

/** 같은 결을 띠로 나눠 띠마다 색조를 바꿈 (팔레트 · 기본색) */
async function stripes(input, hues, { vertical = true, sat = 1.2, bright = 1 } = {}) {
  const m = await sharp(input).metadata();
  const parts = [];
  for (let k = 0; k < hues.length; k++) {
    const a = Math.round(((vertical ? m.width : m.height) * k) / hues.length);
    const b = Math.round(((vertical ? m.width : m.height) * (k + 1)) / hues.length);
    const region = vertical ? { left: a, top: 0, width: b - a, height: m.height } : { left: 0, top: a, width: m.width, height: b - a };
    const piece = await sharp(input).extract(region).modulate({ hue: hues[k], saturation: sat, brightness: bright }).png().toBuffer();
    parts.push({ input: piece, left: region.left, top: region.top });
  }
  return sharp({ create: { width: m.width, height: m.height, channels: 3, background: "#000" } }).composite(parts).png().toBuffer();
}

/** 띠마다 한 색으로 (흑백 결 위에 색) */
async function tintBands(input, colors, vertical = true) {
  const m = await sharp(input).metadata();
  const parts = [];
  for (let k = 0; k < colors.length; k++) {
    const a = Math.round(((vertical ? m.width : m.height) * k) / colors.length);
    const b = Math.round(((vertical ? m.width : m.height) * (k + 1)) / colors.length);
    const region = vertical ? { left: a, top: 0, width: b - a, height: m.height } : { left: 0, top: a, width: m.width, height: b - a };
    const [r, g, bl] = hex(colors[k]);
    const piece = await sharp(input).extract(region).modulate({ saturation: 0 }).tint({ r, g, b: bl }).png().toBuffer();
    parts.push({ input: piece, left: region.left, top: region.top });
  }
  return sharp({ create: { width: m.width, height: m.height, channels: 3, background: "#000" } }).composite(parts).png().toBuffer();
}
const tinted = (s, hexColor, sat = 0) => { const [r, g, b] = hex(hexColor); return s.modulate({ saturation: sat }).tint({ r, g, b }); };

/** 마지막: 크기 맞춤 + webp */
async function save(input, file, w, h, { median = 0, grainAmt = 0, seed = 1 } = {}) {
  let b = await sharp(input).resize(w, h, { fit: "cover" }).png().toBuffer();
  if (median) b = await sharp(b).median(median).png().toBuffer();
  if (grainAmt) b = await grain(b, grainAmt, seed);
  mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  await sharp(b).webp({ quality: 84 }).toFile(file);
  console.log(file);
}
/** 실제 크기(cm) → 긴 변 1400px */
const px = (wCm, hCm, long = 1400) => (wCm >= hCm ? [long, Math.round((long * hCm) / wCm)] : [Math.round((long * wCm) / hCm), long]);

const EX = "public/art/exhibition", ST = "public/art/students", CO = "public/art/courses", KI = "public/art/kits";

// ── 전시 작품 9 (작가 「JSB」) ── 크기(cm)는 src/scene/artworks.ts 와 같아야 한다
const exhibition = [
  // 01 붓꽃 잎 · 붉은 흙 → 90° 돌려 구릿빛
  ["ex-01", 60, 80, async () => buf((await crop(8, 0.0, 0.5, 0.42, 0.41)).rotate(90).modulate({ hue: 200, saturation: 1.05, brightness: 1.02 }))],
  // 02 언덕 위 구름 결 → 뒤집어 불씨 빛 듀오톤
  ["ex-02", 90, 60, async () => duotone(await buf((await crop(4, 0.5, 0.36, 0.45, 0.38)).rotate(180).linear(1.3, -30)), "#1c0704", "#ffc46b")],
  // 03 수련 연못 수면 → 위아래 뒤집어 해 질 녘 보랏빛
  ["ex-03", 80, 80, async () => buf((await crop(5, 0.25, 0.3, 0.5, 0.52)).flip().modulate({ hue: 70, saturation: 1.2, brightness: 1.08 }))],
  // 04 청록 붓 자국 → 가로 결로 돌려 녹슨 흙빛 듀오톤
  ["ex-04", 72, 90, async () => duotone(await buf((await crop(7, 0.15, 0.0, 0.5625, 0.8)).rotate(90).linear(1.25, -25)), "#2a120a", "#efd2a8")],
  // 05 파도 → 좌우 반전, 밤바다
  ["ex-05", 96, 60, async () => duotone(await buf((await crop(1, 0.33, 0.44, 0.47, 0.56)).flop().linear(1.2, -20)), "#060b22", "#d9e2ff")],
  // 06 흰 잎 부조 → 세로로 돌려 차가운 회청색
  ["ex-06", 60, 90, async () => buf((await crop(2, 0.4, 0.1, 0.58, 0.58)).rotate(-90).modulate({ saturation: 0.25, brightness: 1.0 }).tint({ r: 170, g: 190, b: 210 }))],
  // 07 들꽃 → 색 반전한 밤의 들꽃
  ["ex-07", 90, 72, async () => buf((await crop(0, 0.5, 0.45, 0.5, 0.4)).negate({ alpha: false }).modulate({ hue: 160, saturation: 1.1, brightness: 0.95 }).linear(1.1, -10))],
  // 08 찢긴 경계(모노크롬) × 수련 잎 결 → 황토 위 검은 땅
  [
    "ex-08",
    80,
    80,
    async () => {
      const base = await buf((await crop(5, 0.05, 0.0, 0.5, 0.52)).resize(1400, 1400, { fit: "cover" }).modulate({ hue: 160, saturation: 0.8, brightness: 1.15 }));
      const mask = await sharp(src(6)).rotate(90).flop().resize(1400, 1400, { fit: "cover" }).png().toBuffer();
      return sharp(base).composite([{ input: mask, blend: "multiply" }]).png().toBuffer();
    },
  ],
  // 09 들꽃 윗부분 → 좌우 반전, 황토 바탕의 붉은 꽃 + 라벤더 빛 번짐
  [
    "ex-09",
    72,
    90,
    async () => {
      const base = await buf((await crop(0, 0.02, 0.0, 0.4, 0.5)).flop().modulate({ hue: 200, saturation: 2.4, brightness: 0.9 }).resize(1120, 1400, { fit: "cover" }));
      const glow = await sharp(src(3)).rotate(90).resize(1120, 1400, { fit: "cover" }).blur(20).png().toBuffer();
      return sharp(base).composite([{ input: glow, blend: "soft-light" }]).png().toBuffer();
    },
  ],
];

// ── 수강생 작품 9 (작은 캔버스 · 조금 서툰 결) ── 색은 제목에 맞춤
const students = [
  ["st-01", async () => buf(tinted(await crop(7, 0.3, 0.0, 0.42, 1), "#9a72c9", 0.25))], // 수요일의 보라
  ["st-02", async () => buf(tinted((await crop(2, 0.0, 0.25, 0.3, 0.6)).rotate(180), "#6fbf4a", 0.45))], // 초록 숨
  ["st-03", async () => duotone(await buf((await crop(7, 0.0, 0.1, 0.42, 0.9)).flop().linear(1.3, -30)), "#070a1c", "#7d93c4")], // 새벽 세 시
  ["st-04", async () => buf(tinted(await crop(0, 0.0, 0.0, 0.45, 0.6), "#ffd65a", 0.35))], // 노란 퇴근
  ["st-05", async () => buf((await crop(1, 0.02, 0.46, 0.25, 0.54)).flop().modulate({ hue: 15, saturation: 1.2 }))], // 바다 생각
  ["st-06", async () => buf((await crop(5, 0.0, 0.5, 0.4, 0.5)).modulate({ hue: 150, saturation: 1.2, brightness: 1.1 }))], // 말 대신
  ["st-07", async () => buf(tinted(await crop(5, 0.5, 0.0, 0.4, 0.55), "#f0b04a", 0.4))], // 오후 네 시
  ["st-08", async () => duotone(await buf(await crop(8, 0.5, 0.45, 0.35, 0.55)), "#6e2608", "#ffc277")], // 주황 연습
  ["st-09", async () => buf(tinted(await crop(2, 0.5, 0.35, 0.35, 0.62), "#d9483b", 0.2))], // 붉은 결
];

// ── 강좌 썸네일 4 · 키트 썸네일 3 (4:3) ──
const courses = [
  ["course-oneday", async () => buf((await crop(0, 0.29, 0.1, 0.22, 0.165)).modulate({ saturation: 1.2, brightness: 1.06 }))], // 꽃잎 하나
  ["course-regular", async () => duotone(await buf((await crop(5, 0.3, 0.55, 0.42, 0.42)).linear(1.3, -30)), "#1d1236", "#e8a27c")], // 여러 층
  ["course-online-basic", async () => buf(tinted(await crop(2, 0.3, 0.3, 0.5, 0.5), "#eaa86a", 0.5))], // 식탁 위 저녁
  ["course-online-color", async () => stripes(await buf((await crop(7, 0.0, 0.0, 1, 0.75)).rotate(90).resize(1440, 1080, { fit: "cover" })), [0, 60, 120, 180, 240, 300], { sat: 1.4 })], // 감정 팔레트
];
const kits = [
  ["kit-starter", async () => tintBands(await buf((await crop(7, 0.1, 0.15, 0.6, 0.6)).resize(1440, 1080, { fit: "cover" })), ["#d8332f", "#f4c430", "#2f4fb0", "#f4efe6"], false)], // 기본색
  ["kit-color", async () => buf((await crop(0, 0.5, 0.5, 0.5, 0.375)).modulate({ hue: 60, saturation: 2.0, brightness: 0.98 }))], // 컬러 키트
  ["kit-refill", async () => buf((await crop(2, 0.45, 0.05, 0.5, 0.56)).modulate({ saturation: 0 }).tint({ r: 243, g: 230, b: 200 }).linear(1.15, -12))], // 리필 (흰·크림)
];

for (const [name, w, h, make] of exhibition) await save(await make(), `${EX}/${name}.webp`, ...px(w, h), { grainAmt: 0.025, seed: w + h });
for (const [i, [name, make]] of students.entries()) await save(await make(), `${ST}/${name}.webp`, 960, 1280, { median: 7, grainAmt: 0.04, seed: i + 3 });
for (const [i, [name, make]] of courses.entries()) await save(await make(), `${CO}/${name}.webp`, 1440, 1080, { median: i === 0 ? 5 : 3, grainAmt: 0.02, seed: i + 11 });
for (const [i, [name, make]] of kits.entries()) await save(await make(), `${KI}/${name}.webp`, 1440, 1080, { median: 3, grainAmt: 0.02, seed: i + 21 });
