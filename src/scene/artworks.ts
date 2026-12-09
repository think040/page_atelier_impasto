// 전시 작품 목록 (샘플). 이미지는 public/art/works/ 의 파일을 교체하면 바로 반영된다.
// 지금 파일은 히어로 작품(color.webp)을 잘라 색조를 바꾼 임시 이미지다 (scripts/make-placeholder-art.mjs).

export interface Artwork {
  id: string;
  title: string;
  year: number;
  medium: string;
  /** 실제 크기 (cm) — 3D 캔버스 크기에 그대로 쓴다 */
  widthCm: number;
  heightCm: number;
  image: string;
  note: string;
}

export const ARTIST = {
  name: "한결",
  studio: "로그아웃 아틀리에",
  location: "서울 · 성수",
};

export const DEFAULT_ARTWORKS: Artwork[] = [
  {
    id: "w01",
    title: "분홍 소음",
    year: 2025,
    medium: "Oil, palette knife on linen",
    widthCm: 60,
    heightCm: 80,
    image: "/art/exhibition/ex-01.webp",
    note: "사무실의 웅성거림을 분홍으로 바꿔 칠했다. 소리가 많던 날일수록 결이 길어진다.",
  },
  {
    id: "w02",
    title: "호박색 소용돌이",
    year: 2024,
    medium: "Oil, impasto on canvas",
    widthCm: 90,
    heightCm: 60,
    image: "/art/exhibition/ex-02.webp",
    note: "퇴근 버스 창에 번지던 가로등 빛. 맴돌던 생각이 한 자리로 모여드는 모양을 그렸다.",
  },
  {
    id: "w03",
    title: "보랏빛 수면",
    year: 2025,
    medium: "Oil on canvas",
    widthCm: 80,
    heightCm: 80,
    image: "/art/exhibition/ex-03.webp",
    note: "가라앉히려 할수록 떠오르는 것들이 있다. 해가 진 연못의 색으로 그 마음을 덮었다.",
  },
  {
    id: "w04",
    title: "녹슨 서랍",
    year: 2023,
    medium: "Oil, cold wax on panel",
    widthCm: 72,
    heightCm: 90,
    image: "/art/exhibition/ex-04.webp",
    note: "오래 열지 않은 서랍 속의 마음. 쌓아 올린 붓 자국마다 지난 계절이 묻어 있다.",
  },
  {
    id: "w05",
    title: "겨울 파도",
    year: 2024,
    medium: "Oil, palette knife on linen",
    widthCm: 96,
    heightCm: 60,
    image: "/art/exhibition/ex-05.webp",
    note: "소리를 지운 바다. 하얗게 부서지는 물마루만 남겨 두었다.",
  },
  {
    id: "w06",
    title: "서리 잎",
    year: 2025,
    medium: "Oil, impasto on canvas",
    widthCm: 60,
    heightCm: 90,
    image: "/art/exhibition/ex-06.webp",
    note: "색을 모두 걷어 내니 잎의 두께만 남았다. 빛이 비스듬히 들 때 가장 잘 보이는 그림.",
  },
  {
    id: "w07",
    title: "야근의 정원",
    year: 2024,
    medium: "Oil, palette knife on canvas",
    widthCm: 90,
    heightCm: 72,
    image: "/art/exhibition/ex-07.webp",
    note: "불 꺼진 사무실 창밖에 피어 있던 꽃. 어둠 속이라 주황이 더 선명했다.",
  },
  {
    id: "w08",
    title: "경계",
    year: 2023,
    medium: "Oil, mixed media on linen",
    widthCm: 80,
    heightCm: 80,
    image: "/art/exhibition/ex-08.webp",
    note: "해야 하는 일과 하고 싶은 일 사이. 찢긴 선 하나로 두 땅을 나눴다.",
  },
  {
    id: "w09",
    title: "라벤더 오후",
    year: 2025,
    medium: "Oil, palette knife on linen",
    widthCm: 72,
    heightCm: 90,
    image: "/art/exhibition/ex-09.webp",
    note: "아무 약속 없는 오후의 빛. 흩어진 꽃잎을 굳이 정리하지 않았다.",
  },
];

export const HERO_ARTWORK = {
  title: "결의 시간",
  year: 2025,
  medium: "Oil, palette knife on linen",
  color: "/art/hero/color.webp",
  height: "/art/hero/height.webp",
};

export const ARTWORK_COUNT = DEFAULT_ARTWORKS.length;
