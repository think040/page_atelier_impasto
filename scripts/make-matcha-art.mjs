// 녹차색 샘플 썸네일 16장 — 클래스 4 · DIY 키트 3 · 수강생 갤러리 9
// 재료: 아틀리에 대표 작품 「Green_Tree」(연두 바탕 · 갈색 가지 · 흰 잎)의 Color 사진 한 장.
//       부분 확대 · 잘라내기 · 회전 · 반전 · 비율 조정으로 장마다 다른 구도를 만들고,
//       색은 키 컬러 녹차 아이스크림(#b7cf8f) 계열 그라데이션 맵(진한 올리브 → 녹차 → 미색)으로 통일한다.
// 실행: node scripts/make-matcha-art.mjs <Green_Tree Color 사진 경로>
// 결과: public/art/courses/matcha-* · kits/matcha-* · students/matcha-01~09 (상세 이미지는 make-sample-details.mjs 가 이 썸네일을 씀)
import sharp from "sharp";

const SRC = process.argv[2];
if (!SRC) throw new Error("원본 사진을 주세요: node scripts/make-matcha-art.mjs <Green_Tree color.webp>");
const meta = await sharp(SRC).metadata();

const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));

/** 원본의 일부(비율 0..1)를 잘라 회전 · 반전 */
async function crop(x, y, w, h, { rotate = 0, flop = false, flip = false } = {}) {
  const left = Math.round(x * meta.width), top = Math.round(y * meta.height);
  const width = Math.min(meta.width - left, Math.round(w * meta.width)), height = Math.min(meta.height - top, Math.round(h * meta.height));
  let s = sharp(SRC).extract({ left, top, width, height });
  if (rotate) s = s.rotate(rotate);
  if (flop) s = s.flop();
  if (flip) s = s.flip();
  return s.png().toBuffer();
}

/** 밝기 → 여러 색 사이 그라데이션 맵 (stops: [위치 0..1, "#rrggbb"]) · gamma 로 밝은/어두운 쪽 비중 조절 */
async function gradientMap(input, stops, { gamma = 1, contrast = 1 } = {}) {
  const { data, info } = await sharp(input).greyscale().linear(contrast, 128 * (1 - contrast)).raw().toBuffer({ resolveWithObject: true });
  const cs = stops.map(([p, c]) => [p, hex(c)]);
  const lut = [];
  for (let v = 0; v < 256; v++) {
    const t = Math.pow(v / 255, gamma);
    let k = 0;
    while (k < cs.length - 2 && t > cs[k + 1][0]) k++;
    const [p0, c0] = cs[k], [p1, c1] = cs[k + 1];
    const u = Math.min(1, Math.max(0, (t - p0) / (p1 - p0 || 1)));
    lut.push(c0.map((c, i) => Math.round(c + (c1[i] - c) * u)));
  }
  const out = Buffer.alloc(info.width * info.height * 3);
  for (let p = 0; p < info.width * info.height; p++) {
    const c = lut[data[p * info.channels]];
    out[p * 3] = c[0];
    out[p * 3 + 1] = c[1];
    out[p * 3 + 2] = c[2];
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
}

/** 물감 입자 같은 거친 결 */
async function grain(input, amount, seed) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280) - 0.5;
  for (let p = 0; p < info.width * info.height; p++) {
    const n = rnd() * 255 * amount * 2;
    for (let c = 0; c < 3; c++) data[p * info.channels + c] = Math.max(0, Math.min(255, data[p * info.channels + c] + n));
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).png().toBuffer();
}

// ── 녹차 팔레트 (키 컬러 #b7cf8f 를 가운데에 두고 진하기만 바꿈) ──
const OLIVE = "#23301a", MOSS = "#4f6a31", KEY = "#b7cf8f", CREAM = "#f3f5e6";
const P = {
  base: [[0, OLIVE], [0.45, MOSS], [0.75, KEY], [1, CREAM]], // 기본
  soft: [[0, MOSS], [0.5, KEY], [1, CREAM]], // 밝고 부드럽게
  milk: [[0, "#7f9a5a"], [0.45, KEY], [0.8, "#dfe9c8"], [1, "#fbfcf4"]], // 우유 많이 (흰 잎 강조)
  deep: [[0, "#141c0f"], [0.5, OLIVE], [0.8, MOSS], [1, KEY]], // 어둡게 (밤)
  duo: [[0, MOSS], [1, CREAM]], // 두 색
};

/** 마지막: 크기 맞춤 + (부드럽게) + 입자 + webp */
async function save(input, file, w, h, { median = 0, grainAmt = 0.02, seed = 1 } = {}) {
  let b = await sharp(input).resize(w, h, { fit: "cover" }).png().toBuffer();
  if (median) b = await sharp(b).median(median).png().toBuffer();
  if (grainAmt) b = await grain(b, grainAmt, seed);
  await sharp(b).webp({ quality: 84 }).toFile(file);
  console.log(file);
}

// 원본 구성(1536×1024): 왼쪽 0~0.35 = 연두 바탕 잎 · 가운데 0.15~0.4 아래 = 갈색 가지 · 오른쪽 0.45~1 = 흰 잎 · 오른쪽 아래 = 흰 물감 덩어리
const CO = "public/art/courses", KI = "public/art/kits", ST = "public/art/students";

// ── 클래스 4 · 키트 3 (4:3, 1440×1080) ──
const thumbs = [
  // 원데이: 가지가 갈라지는 가운데 → 그대로, 기본 팔레트
  [`${CO}/matcha-oneday.webp`, async () => gradientMap(await crop(0.08, 0.05, 0.6, 0.6), P.base)],
  // 정규 4주: 흰 잎 겹겹이 → 90° 돌려 층이 쌓이는 모양, 우유 팔레트
  [`${CO}/matcha-regular.webp`, async () => gradientMap(await crop(0.45, 0.0, 0.5, 1, { rotate: 90 }), P.milk, { contrast: 1.15 })],
  // 온라인 기초: 아래쪽 가지 뿌리 → 좌우 반전, 어두운 저녁 톤
  [`${CO}/matcha-online-basic.webp`, async () => gradientMap(await crop(0.0, 0.4, 0.62, 0.6, { flop: true }), P.deep, { gamma: 0.85 })],
  // 오늘의 색: 연두 잎과 흰 잎의 경계 → 180° 회전, 두 색
  [`${CO}/matcha-online-color.webp`, async () => gradientMap(await crop(0.2, 0.1, 0.55, 0.55, { rotate: 180 }), P.duo, { contrast: 1.2 })],
  // 스타터 키트: 오른쪽 아래 흰 물감 덩어리 → 부드러운 팔레트
  [`${KI}/matcha-starter.webp`, async () => gradientMap(await crop(0.38, 0.42, 0.62, 0.58), P.soft, { contrast: 1.1 })],
  // 컬러 키트: 왼쪽 연두 잎 무리 → 위아래 반전, 기본 팔레트
  [`${KI}/matcha-color.webp`, async () => gradientMap(await crop(0.0, 0.0, 0.42, 0.6, { flip: true }), P.base, { contrast: 1.1 })],
  // 리필 세트: 흰 잎 끝 가까이 → 270° 회전, 우유 팔레트(밝게)
  [`${KI}/matcha-refill.webp`, async () => gradientMap(await crop(0.55, 0.05, 0.45, 0.6, { rotate: 270 }), P.milk, { gamma: 0.8 })],
];
for (const [i, [file, make]] of thumbs.entries()) await save(await make(), file, 1440, 1080, { median: 3, seed: i + 11 });

// ── 수강생 작품 9 (3:4, 960×1280 · 조금 서툰 결 — median 크게) ──
const students = [
  async () => gradientMap(await crop(0.0, 0.0, 0.4, 0.8), P.base), // 왼쪽 위 연두 잎
  async () => gradientMap(await crop(0.6, 0.0, 0.4, 0.8, { flop: true }), P.milk), // 오른쪽 위 흰 잎 · 반전
  async () => gradientMap(await crop(0.05, 0.3, 0.45, 0.7, { rotate: 180 }), P.deep), // 가지 아래 · 뒤집기 · 밤
  async () => gradientMap(await crop(0.3, 0.0, 0.5, 0.5, { rotate: 90 }), P.soft), // 가지 끝 · 90°
  async () => gradientMap(await crop(0.45, 0.35, 0.4, 0.65), P.duo, { contrast: 1.25 }), // 흰 물감 덩어리 · 두 색
  async () => gradientMap(await crop(0.15, 0.2, 0.35, 0.7, { flop: true }), P.base, { gamma: 1.2 }), // 가운데 가지 · 반전
  async () => gradientMap(await crop(0.5, 0.4, 0.5, 0.45, { rotate: 270 }), P.milk, { contrast: 1.1 }), // 오른쪽 아래 · 270°
  async () => gradientMap(await crop(0.0, 0.45, 0.4, 0.55, { flip: true }), P.soft, { gamma: 0.9 }), // 왼쪽 아래 · 위아래 반전
  async () => gradientMap(await crop(0.3, 0.1, 0.4, 0.85), P.deep, { gamma: 0.8, contrast: 1.1 }), // 가지 줄기 전체 · 밤
];
for (const [i, make] of students.entries()) await save(await make(), `${ST}/matcha-${String(i + 1).padStart(2, "0")}.webp`, 960, 1280, { median: 7, grainAmt: 0.035, seed: i + 3 });
