// 이미지형 상세페이지 샘플 생성 (SVG → webp). 실제 운영에서는 관리자 페이지에서 디자인된 이미지를 업로드한다.
// 녹차 톤(키 컬러 #b7cf8f) · 퇴근 후 직장인 대상 문구. 그림은 make-matcha-art.mjs 가 만든 녹차색 썸네일.
// 실행: node scripts/make-sample-details.mjs   → public/samples/matcha-*.webp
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
  const bg = dark ? "#23301a" : "#f3f5e6";
  const ink = dark ? "#eef3e2" : "#1f2a16";
  const sub = dark ? "#b3c49b" : "#5d6b4c";
  const key = "#b7cf8f";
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
        `<g transform="translate(80 ${y + 170 + lines.length * 46 + i * 64})"><rect width="920" height="52" rx="8" fill="${dark ? "#2f3f22" : "#e3ebd0"}"/><text x="24" y="34" font-size="26" fill="${ink}" font-family="${font}">${esc(it)}</text></g>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="100%" height="100%" fill="${bg}"/>
  ${art ? `<image href="${art}" x="80" y="120" width="920" height="560" preserveAspectRatio="xMidYMid slice"/>` : ""}
  <rect x="80" y="${y - 44}" width="56" height="6" rx="3" fill="${key}"/>
  <text x="80" y="${y}" font-size="22" letter-spacing="6" fill="${sub}" font-family="${font}">${esc(kicker)}</text>
  <text x="80" y="${y + 80}" font-size="52" font-weight="700" fill="${ink}" font-family="${font}">${esc(title)}</text>
  ${textLines}
  ${list}
  <text x="${W - 80}" y="${H - 50}" text-anchor="end" font-size="20" fill="${sub}" font-family="${font}">SAMPLE · 로그아웃 아틀리에</text>
</svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 82 }).toFile(`public/samples/matcha-${name}.webp`);
  console.log(`public/samples/matcha-${name}.webp`);
}

await panel("oneday-1", {
  kicker: "ONE DAY CLASS · AFTER WORK",
  title: "퇴근길에 들르는 두 시간 반",
  work: "courses/matcha-oneday",
  lines: ["노트북은 가방에 넣고, 손에는 나이프 하나만.", "처음이어도 괜찮아요. 30×30cm 캔버스 한 점을 완성해 가져갑니다."],
});
await panel("oneday-2", {
  kicker: "HOW IT GOES",
  title: "진행 순서",
  lines: ["한 회차 6명 · 앞치마와 토시가 있어 출근 복장 그대로 오셔도 돼요."],
  items: ["1. 오늘 하루를 세 가지 색으로 고르기 (15분)", "2. 나이프 기본 동작 — 누르고, 밀고, 멈추기 (25분)", "3. 바탕 칠하기 (30분)", "4. 두께 올리기 (60분)", "5. 빛에 비춰 보고 포장하기 (20분)"],
});
await panel("regular-1", {
  kicker: "REGULAR CLASS · 4 WEEKS",
  title: "일주일에 한 번, 알림 끄는 저녁",
  work: "courses/matcha-regular",
  lines: ["매주 목요일 19:30–22:00. 야근 없는 저녁을 하나 정해 두세요.", "얇은 밑칠부터 두꺼운 마무리 층까지, 4주에 한 점을 완성합니다."],
});
await panel("regular-2", {
  kicker: "CURRICULUM",
  title: "4주 과정",
  dark: true,
  lines: ["작품은 화실에서 말려 두니, 매주 빈손으로 퇴근길에 오세요."],
  items: ["1주 · 이번 주의 감정 팔레트와 구도", "2주 · 얇은 밑칠 — 서두르지 않기", "3주 · 나이프로 쌓기", "4주 · 마무리 층과 작품 사진 촬영"],
});
await panel("online-1", {
  kicker: "ONLINE · VOD",
  title: "식탁 위의 화실",
  work: "courses/matcha-online-basic",
  lines: ["저녁을 먹고 치운 식탁 위에서. DIY 키트와 영상 8편이면 충분해요.", "한 편 5~18분 — 출근길에 미리 보고, 저녁에 따라 해 보세요."],
});
await panel("online-2", {
  kicker: "WHAT YOU NEED",
  title: "준비물",
  lines: ["키트를 함께 주문하면 받은 날 저녁 바로 시작할 수 있어요."],
  items: ["팔레트 나이프 · 유화 물감 · 캔버스 (키트)", "신문지나 비닐 (식탁 보호)", "창문을 열 수 있는 자리", "출근하는 동안 그림을 말려 둘 자리 (2~3주)"],
});
await panel("kit-1", {
  kicker: "DIY KIT",
  title: "상자를 열면 바로",
  work: "kits/matcha-starter",
  lines: ["퇴근길 택배함에서 꺼내 그날 저녁 바로 시작하도록,", "온라인 클래스 순서대로 필요한 것만 담았습니다."],
});
await panel("common-place", {
  kicker: "VISIT",
  title: "오시는 길",
  dark: true,
  lines: ["서울 성동구 성수이로 00, 2층 (샘플 주소)", "성수역 3번 출구 도보 6분 · 저녁반은 22시에 끝나요", "모든 재료가 준비되어 있어 퇴근길 그대로 오시면 돼요."],
});
