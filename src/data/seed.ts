// 샘플 데이터 (1단계 목업). 이미지는 public/ 의 임시 작품·상세 이미지.
import type { Course, Kit, StudentWork } from "./types";

const W = (n: number) => `/art/works/work-${String(n).padStart(2, "0")}.webp`;
const D = (name: string) => `/samples/${name}.webp`;

export const SEED_COURSES: Course[] = [
  {
    id: "c-oneday",
    slug: "first-impasto",
    type: "offline",
    title: "나의 첫 임파스토",
    subtitle: "원데이 클래스 · 나이프 하나로 시작하기",
    summary:
      "처음 오신 분도 나이프 쥐는 법부터 차근차근. 30×30cm 캔버스 한 점을 완성해 가져갑니다. 앞치마와 모든 재료가 준비되어 있어요.",
    price: 68000,
    thumbnail: "/art/courses/course-oneday.webp",
    detailImages: [D("detail-oneday-1"), D("detail-oneday-2"), D("detail-common-place")],
    level: "입문",
    capacity: 6,
    place: "로그아웃 아틀리에 2층 화실",
    kitIds: [],
    sections: [
      {
        id: "s-oneday",
        title: "12월 회차",
        lessons: [
          { id: "l-od-1", title: "토요일 오후반", durationMin: 150, preview: false, schedule: { date: "2026-12-05", start: "14:00", end: "16:30", place: "로그아웃 아틀리에 2층 화실" } },
          { id: "l-od-2", title: "수요일 저녁반", durationMin: 150, preview: false, schedule: { date: "2026-12-09", start: "19:30", end: "22:00", place: "로그아웃 아틀리에 2층 화실" } },
          { id: "l-od-3", title: "토요일 오후반", durationMin: 150, preview: false, schedule: { date: "2026-12-12", start: "14:00", end: "16:30", place: "로그아웃 아틀리에 2층 화실" } },
          { id: "l-od-4", title: "일요일 오전반", durationMin: 150, preview: false, schedule: { date: "2026-12-20", start: "10:30", end: "13:00", place: "로그아웃 아틀리에 2층 화실" } },
        ],
      },
    ],
    published: true,
    createdAt: "2026-10-01",
  },
  {
    id: "c-regular",
    slug: "texture-of-feelings",
    type: "offline",
    title: "감정의 결을 그리다",
    subtitle: "정규 클래스 · 4주 과정 · 주 1회",
    summary:
      "매주 한 번, 두 시간 반. 밑칠부터 두꺼운 마무리 층까지 'fat over lean' 순서로 나만의 작품 한 점을 천천히 완성합니다.",
    price: 240000,
    thumbnail: "/art/courses/course-regular.webp",
    detailImages: [D("detail-regular-1"), D("detail-regular-2"), D("detail-common-place")],
    level: "초급",
    capacity: 5,
    place: "로그아웃 아틀리에 2층 화실",
    kitIds: [],
    sections: [
      {
        id: "s-reg-1",
        title: "1–2주차 · 바탕 만들기",
        lessons: [
          { id: "l-rg-1", title: "색을 고르는 시간 — 오늘의 감정 팔레트", durationMin: 150, preview: false, schedule: { date: "2027-01-07", start: "19:30", end: "22:00", place: "로그아웃 아틀리에 2층 화실" } },
          { id: "l-rg-2", title: "얇은 밑칠 · 구도 잡기", durationMin: 150, preview: false, schedule: { date: "2027-01-14", start: "19:30", end: "22:00", place: "로그아웃 아틀리에 2층 화실" } },
        ],
      },
      {
        id: "s-reg-2",
        title: "3–4주차 · 두께 올리기",
        lessons: [
          { id: "l-rg-3", title: "나이프로 쌓기 — 누르고, 밀고, 멈추기", durationMin: 150, preview: false, schedule: { date: "2027-01-21", start: "19:30", end: "22:00", place: "로그아웃 아틀리에 2층 화실" } },
          { id: "l-rg-4", title: "마무리 층과 빛 확인 · 작품 사진 촬영", durationMin: 150, preview: false, schedule: { date: "2027-01-28", start: "19:30", end: "22:00", place: "로그아웃 아틀리에 2층 화실" } },
        ],
      },
    ],
    published: true,
    createdAt: "2026-10-05",
  },
  {
    id: "c-online-basic",
    slug: "knife-at-home",
    type: "online",
    title: "집에서 시작하는 나이프 페인팅",
    subtitle: "온라인 VOD · DIY 키트와 함께",
    summary:
      "퇴근 후 식탁 위에서. DIY 키트 하나와 영상 8편이면 충분합니다. 나이프 각도와 힘 조절을 클로즈업 영상으로 보여 드려요.",
    price: 49000,
    thumbnail: "/art/courses/course-online-basic.webp",
    detailImages: [D("detail-online-1"), D("detail-online-2")],
    level: "입문",
    kitIds: ["k-starter"],
    sections: [
      {
        id: "s-on-1",
        title: "준비",
        lessons: [
          { id: "l-on-1", title: "키트 열어 보기 · 작업 자리 만들기", durationMin: 6, preview: true },
          { id: "l-on-2", title: "나이프 쥐는 법과 세 가지 기본 동작", durationMin: 11, preview: true },
        ],
      },
      {
        id: "s-on-2",
        title: "그리기",
        lessons: [
          { id: "l-on-3", title: "배경 — 얇게, 넓게", durationMin: 14, preview: false },
          { id: "l-on-4", title: "꽃잎 하나 — 떠서 누르고 들어 올리기", durationMin: 18, preview: false },
          { id: "l-on-5", title: "줄기와 결 — 긁어내기", durationMin: 12, preview: false },
          { id: "l-on-6", title: "두께 올리기 — 가장 밝은 곳부터", durationMin: 16, preview: false },
        ],
      },
      {
        id: "s-on-3",
        title: "마무리",
        lessons: [
          { id: "l-on-7", title: "말리기와 보관 — 몇 주를 기다리는 이유", durationMin: 7, preview: false },
          { id: "l-on-8", title: "창가에 걸어 보기 · 빛에 따라 달라지는 그림", durationMin: 5, preview: false },
        ],
      },
    ],
    published: true,
    createdAt: "2026-10-10",
  },
  {
    id: "c-online-color",
    slug: "color-of-today",
    type: "online",
    title: "오늘의 색 — 감정 팔레트 만들기",
    subtitle: "온라인 VOD · 짧은 영상 5편",
    summary: "그날의 기분을 세 가지 색으로 골라 섞는 연습. 정답 없는 색 조합을 편하게 시도해 봅니다.",
    price: 29000,
    thumbnail: "/art/courses/course-online-color.webp",
    detailImages: [D("detail-online-2")],
    level: "입문",
    kitIds: ["k-color"],
    sections: [
      {
        id: "s-co-1",
        title: "색 고르기",
        lessons: [
          { id: "l-co-1", title: "세 가지 색만 고르기", durationMin: 8, preview: true },
          { id: "l-co-2", title: "따뜻한 색 · 차가운 색 섞기", durationMin: 12, preview: false },
          { id: "l-co-3", title: "흰색으로 밝히기, 회색으로 가라앉히기", durationMin: 10, preview: false },
          { id: "l-co-4", title: "작은 캔버스 세 장 연습", durationMin: 15, preview: false },
          { id: "l-co-5", title: "오늘의 색 기록하기", durationMin: 6, preview: false },
        ],
      },
    ],
    published: true,
    createdAt: "2026-10-18",
  },
];

export const SEED_KITS: Kit[] = [
  {
    id: "k-starter",
    slug: "starter-kit",
    name: "나이프 페인팅 스타터 키트",
    price: 39000,
    stock: 24,
    thumbnail: "/art/kits/kit-starter.webp",
    detailImages: [D("detail-kit-1")],
    description: "온라인 클래스 「집에서 시작하는 나이프 페인팅」에 맞춰 구성한 기본 키트입니다.",
    contents: ["팔레트 나이프 2종", "유화 물감 6색 (40ml)", "30×30cm 캔버스 1개", "종이 팔레트", "앞치마", "린시드 오일 · 붓 세척액"],
    published: true,
  },
  {
    id: "k-color",
    slug: "color-kit",
    name: "감정 팔레트 컬러 키트",
    price: 26000,
    stock: 18,
    thumbnail: "/art/kits/kit-color.webp",
    detailImages: [D("detail-kit-1")],
    description: "작은 캔버스 세 장과 혼색 연습용 물감 세트.",
    contents: ["유화 물감 9색 (20ml)", "15×15cm 캔버스 3개", "팔레트 나이프 1개", "색 기록 카드 10장"],
    published: true,
  },
  {
    id: "k-refill",
    slug: "refill-kit",
    name: "두께용 리필 세트",
    price: 18000,
    stock: 40,
    thumbnail: "/art/kits/kit-refill.webp",
    detailImages: [],
    description: "임파스토에 많이 쓰는 흰색과 미디엄을 넉넉하게.",
    contents: ["티타늄 화이트 200ml", "임파스토 미디엄 100ml", "캔버스 30×30cm 1개"],
    published: true,
  },
];

const now = "2026-11-20T10:00:00.000Z";

export const SEED_WORKS: StudentWork[] = [
  { id: "sw1", image: "/art/students/st-01.webp", title: "수요일의 보라", studentName: "김*연", courseTitle: "감정의 결을 그리다", caption: "회의가 길었던 날. 보라색을 세 번 덮었다.", likes: 12, likedBy: [], comments: [{ id: "cm1", userId: "u-x", userName: "박*준", body: "덮은 자국이 그대로 보여서 좋아요.", createdAt: now }], published: true, createdAt: "2026-11-02" },
  { id: "sw2", image: "/art/students/st-02.webp", title: "초록 숨", studentName: "이*호", courseTitle: "나의 첫 임파스토", caption: "처음 잡아 본 나이프. 생각보다 무거웠다.", likes: 8, likedBy: [], comments: [], published: true, createdAt: "2026-11-05" },
  { id: "sw3", image: "/art/students/st-03.webp", title: "새벽 세 시", studentName: "정*아", courseTitle: "집에서 시작하는 나이프 페인팅", caption: "잠이 안 와서 식탁에서. 다음 날 아침 빛에서 다시 보니 다른 그림 같았다.", likes: 21, likedBy: [], comments: [], published: true, createdAt: "2026-11-08" },
  { id: "sw4", image: "/art/students/st-04.webp", title: "노란 퇴근", studentName: "최*민", courseTitle: "감정의 결을 그리다", caption: "", likes: 5, likedBy: [], comments: [], published: true, createdAt: "2026-11-10" },
  { id: "sw5", image: "/art/students/st-05.webp", title: "바다 생각", studentName: "한*솔", courseTitle: "나의 첫 임파스토", caption: "가고 싶었던 바다를 대신 그렸다.", likes: 17, likedBy: [], comments: [], published: true, createdAt: "2026-11-12" },
  { id: "sw6", image: "/art/students/st-06.webp", title: "말 대신", studentName: "윤*서", courseTitle: "감정의 결을 그리다", caption: "하고 싶은 말이 많았던 한 주.", likes: 9, likedBy: [], comments: [], published: true, createdAt: "2026-11-15" },
  { id: "sw7", image: "/art/students/st-07.webp", title: "오후 네 시", studentName: "오*린", courseTitle: "오늘의 색 — 감정 팔레트 만들기", caption: "", likes: 4, likedBy: [], comments: [], published: true, createdAt: "2026-11-18" },
  { id: "sw8", image: "/art/students/st-08.webp", title: "주황 연습", studentName: "강*우", courseTitle: "오늘의 색 — 감정 팔레트 만들기", caption: "세 장 중 제일 마음에 드는 것.", likes: 6, likedBy: [], comments: [], published: true, createdAt: "2026-11-19" },
  { id: "sw9", image: "/art/students/st-09.webp", title: "붉은 결", studentName: "임*경", courseTitle: "나의 첫 임파스토", caption: "선생님이 이 결은 그대로 두자고 하셨다.", likes: 14, likedBy: [], comments: [], published: true, createdAt: "2026-11-21" },
  { id: "sw10", image: W(4), title: "(검토 중)", studentName: "서*현", courseTitle: "감정의 결을 그리다", caption: "", likes: 0, likedBy: [], comments: [], published: false, createdAt: "2026-11-24" },
];
