// 이미지형 상세페이지 샘플 생성 (SVG → webp). 실제 운영에서는 관리자 페이지에서 디자인된 이미지를 업로드한다.
// 실행: node scripts/make-sample-details.mjs
import sharp from "sharp";
import { mkdirSync } from "node:fs";

mkdirSync("public/samples", { recursive: true });

const img = async (n, w, h) => {
  const buf = await sharp(`public/art/${n}.webp`).resize(w, h, { fit: "cover" }).jpeg({ quality: 80 }).toBuffer();
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
};

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

async function panel(name, { kicker, title, lines, work, items, dark }) {
  const W = 1080;
  const bg = dark ? "#1b1815" : "#f4f0e8";
  const ink = dark ? "#efe8dc" : "#1d1a16";
  const sub = dark ? "#a59c8f" : "#6f675b";
  const art = work ? await img(work, 920, 560) : null;
  const font = "Malgun Gothic, Apple SD Gothic Neo, Noto Sans KR, sans-serif";
  const y = art ? 760 : 180;
  const H = Math.max(900, y + 230 + lines.length * 46 + (items?.length ?? 0) * 64 + 80);
  const textLines = lines
    .map((l, i) => `<text x="80" y="${y + 150 + i * 46}" font-size="30" fill="${sub}" font-family="${font}">${esc(l)}</text>`)
    .join("");
  const list = (items ?? [])
    .map(
      (it, i) =>
        `<g transform="translate(80 ${y + 170 + lines.length * 46 + i * 64})"><rect width="920" height="52" rx="8" fill="${dark ? "#26221d" : "#ebe5d9"}"/><text x="24" y="34" font-size="26" fill="${ink}" font-family="${font}">${esc(it)}</text></g>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="100%" height="100%" fill="${bg}"/>
  ${art ? `<image href="${art}" x="80" y="120" width="920" height="560" preserveAspectRatio="xMidYMid slice"/>` : ""}
  <text x="80" y="${y}" font-size="22" letter-spacing="6" fill="${sub}" font-family="${font}">${esc(kicker)}</text>
  <text x="80" y="${y + 80}" font-size="52" font-weight="700" fill="${ink}" font-family="${font}">${esc(title)}</text>
  ${textLines}
  ${list}
  <text x="${W - 80}" y="${H - 50}" text-anchor="end" font-size="20" fill="${sub}" font-family="${font}">SAMPLE · 로그아웃 아틀리에</text>
</svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 82 }).toFile(`public/samples/${name}.webp`);
  console.log(`public/samples/${name}.webp`);
}

await panel("detail-oneday-1", {
  kicker: "ONE DAY CLASS",
  title: "나이프 하나로 시작해요",
  work: "courses/course-oneday",
  lines: ["처음이어도 괜찮습니다. 쥐는 법, 뜨는 법, 누르는 법부터.", "두 시간 반 뒤, 30×30cm 캔버스 한 점을 가져가요."],
});
await panel("detail-oneday-2", {
  kicker: "HOW IT GOES",
  title: "진행 순서",
  lines: ["한 회차 정원은 6명입니다."],
  items: ["1. 오늘의 색 세 가지 고르기 (15분)", "2. 나이프 기본 동작 연습 (25분)", "3. 바탕 칠하기 (30분)", "4. 두께 올리기 (60분)", "5. 빛에 비춰 보고 포장하기 (20분)"],
});
await panel("detail-regular-1", {
  kicker: "REGULAR CLASS · 4 WEEKS",
  title: "한 점을 천천히",
  work: "courses/course-regular",
  lines: ["얇은 밑칠에서 두꺼운 마무리 층까지,", "fat over lean 순서로 4주에 걸쳐 완성합니다."],
});
await panel("detail-regular-2", {
  kicker: "CURRICULUM",
  title: "4주 과정",
  dark: true,
  lines: ["매주 같은 요일, 같은 시간. 작품은 화실에서 말려 둡니다."],
  items: ["1주 · 감정 팔레트와 구도", "2주 · 얇은 밑칠", "3주 · 나이프로 쌓기", "4주 · 마무리 층과 사진 촬영"],
});
await panel("detail-online-1", {
  kicker: "ONLINE · VOD",
  title: "식탁 위의 화실",
  work: "courses/course-online-basic",
  lines: ["DIY 키트와 영상 8편이면 충분합니다.", "나이프 각도와 힘 조절을 클로즈업으로 보여 드려요."],
});
await panel("detail-online-2", {
  kicker: "WHAT YOU NEED",
  title: "준비물",
  lines: ["키트를 함께 구매하면 바로 시작할 수 있어요."],
  items: ["팔레트 나이프 · 유화 물감 · 캔버스", "신문지나 비닐 (식탁 보호)", "환기가 되는 공간", "작품을 말릴 자리 (2~3주)"],
});
await panel("detail-kit-1", {
  kicker: "DIY KIT",
  title: "상자를 열면 바로",
  work: "kits/kit-starter",
  lines: ["온라인 클래스 순서에 맞춰 구성했습니다.", "물감은 임파스토에 맞는 점도 높은 제품으로 골랐어요."],
});
await panel("detail-common-place", {
  kicker: "VISIT",
  title: "오시는 길",
  dark: true,
  lines: ["서울 성동구 성수이로 00, 2층 (샘플 주소)", "성수역 3번 출구 도보 6분", "앞치마와 모든 재료가 준비되어 있어요."],
});

