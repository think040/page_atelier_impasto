// 전시 작품 목록 (샘플 기본값). 사진은 public/art/exhibition/gallery-01~09 —
// 아틀리에 작품 9점(재생 목록 순서)의 Color 사진을 복사한 별도 파일이라 아틀리에 작품을 바꾸거나 지워도 영향이 없다.
// 제목 · 연도 · 재료 · 작가의 한마디는 처음 샘플 내용(docs/sample-art-before.json). 명화 원작 3점은 한마디 끝에 원작 표기.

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
  name: "JSB",
  studio: "로그아웃 아틀리에",
  location: "서울 · 성수",
};

export const DEFAULT_ARTWORKS: Artwork[] = [
  {
    id: "w01",
    title: "퇴근길의 붉은 결",
    year: 2024,
    medium: "Oil, palette knife on linen",
    widthCm: 90,
    heightCm: 60,
    image: "/art/exhibition/gallery-01.webp",
    note: "하루치 말을 삼킨 저녁. 붉은 물감을 나이프 끝으로 밀어 올린 자리마다 빛이 걸린다.",
  },
  {
    id: "w02",
    title: "모니터가 꺼진 뒤",
    year: 2024,
    medium: "Oil on canvas",
    widthCm: 90,
    heightCm: 45,
    image: "/art/exhibition/gallery-02.webp",
    note: "푸른 화면의 잔상을 두껍게 덮었다. 덮을수록 표면은 오히려 밝아졌다.",
  },
  {
    id: "w03",
    title: "창가, 오후 네 시",
    year: 2023,
    medium: "Oil, impasto",
    widthCm: 80,
    heightCm: 80,
    image: "/art/exhibition/gallery-03.webp",
    note: "같은 그림도 해가 기울면 다른 그림이 된다. 오후 네 시의 각도를 기록해 둔 작품.",
  },
  {
    id: "w04",
    title: "겹",
    year: 2023,
    medium: "Oil, cold wax",
    widthCm: 90,
    heightCm: 50.6,
    image: "/art/exhibition/gallery-04.webp",
    note: "fat over lean. 얇은 층 위에 두꺼운 층. 서두르지 않고 마르기를 기다린 시간.",
  },
  {
    id: "w05",
    title: "삼킨 말들",
    year: 2025,
    medium: "Oil, palette knife",
    widthCm: 90,
    heightCm: 45,
    image: "/art/exhibition/gallery-05.webp",
    note: "'네, 알겠습니다'를 백 번쯤 하고 난 날의 색.",
  },
  {
    id: "w06",
    title: "알림 없음",
    year: 2025,
    medium: "Oil on linen",
    widthCm: 90,
    heightCm: 69.5,
    image: "/art/exhibition/gallery-06.webp",
    note: "휴대폰을 가방에 넣어 두고 두 시간. 나이프가 캔버스를 스치는 소리만 남았다.\n\n원작: 빈센트 반 고흐, 「붓꽃」(Irises), 1889 · 퍼블릭 도메인",
  },
  {
    id: "w07",
    title: "새벽의 두께",
    year: 2024,
    medium: "Oil, impasto",
    widthCm: 87,
    heightCm: 90,
    image: "/art/exhibition/gallery-07.webp",
    note: "밤새 꺼지지 않던 생각을 한 겹씩 쌓아 두었다. 아침 빛이 그 결을 따라 흐른다.",
  },
  {
    id: "w08",
    title: "손끝의 온도",
    year: 2025,
    medium: "Oil, palette knife on linen",
    widthCm: 80,
    heightCm: 77,
    image: "/art/exhibition/gallery-08.webp",
    note: "누르는 힘, 미는 방향, 멈춘 자리. 캔버스는 손의 움직임을 그대로 기억한다.\n\n원작: 클로드 모네, 「수련」(Water Lilies), 1906 · 퍼블릭 도메인",
  },
  {
    id: "w09",
    title: "다시, 빛",
    year: 2025,
    medium: "Oil, impasto",
    widthCm: 90,
    heightCm: 71.3,
    image: "/art/exhibition/gallery-09.webp",
    note: "풀어 놓은 감정이 마르고 나면, 그 위에 내려앉는 빛은 새로운 기억이 된다.\n\n원작: 빈센트 반 고흐, 「별이 빛나는 밤」(The Starry Night), 1889 · 퍼블릭 도메인",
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
