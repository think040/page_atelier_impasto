// 검색 최적화 공통: 사이트 정보 · 검색 노출 스위치 · 구조화 데이터(JSON-LD) 생성.
// 가상 업체(샘플)라 주소·전화가 들어가는 LocalBusiness 는 만들지 않는다.

import type { Course, Kit } from "@/data/types";
import { siteUrl } from "@/lib/env/public";

export const SITE = {
  name: "로그아웃 아틀리에",
  nameEn: "LOGOUT ATELIER",
  description: "화면의 빛에서 잠시 로그아웃. 나이프로 물감을 쌓아 올리는 임파스토 화실 공방 (샘플 페이지)",
  locale: "ko_KR",
  /** 대체 공유 이미지 — 대표 작품을 못 읽을 때 (scripts/make-og-default.mjs 로 생성). 평소는 app/opengraph-image.tsx */
  ogImage: "/og-default.jpg",
} as const;

/** 검색 노출 허용 여부. 기본은 차단(샘플 사이트) — 배포 때 NEXT_PUBLIC_ALLOW_INDEXING=true 로 켠다 */
export const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";

export const absUrl = (path: string) => (/^https?:\/\//.test(path) ? path : `${siteUrl()}${path.startsWith("/") ? "" : "/"}${path}`);

/** 메타 설명용: 공백 정리 + 길이 제한 (검색 결과에 잘리지 않게 ~150자) */
export function clip(text: string, max = 150): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

const ORG = () => ({ "@type": "Organization", name: SITE.name, url: siteUrl() });

export function breadcrumbLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: absUrl(it.path) })),
  };
}

/** 한국 시간 ISO (YYYY-MM-DDTHH:mm:00+09:00) */
const kst = (date: string, time: string) => `${date}T${time}:00+09:00`;

export function courseLd(c: Course) {
  const url = absUrl(`/class/${c.slug}`);
  const lessons = c.sections.flatMap((s) => s.lessons);
  const totalMin = lessons.reduce((n, l) => n + l.durationMin, 0);
  const instances =
    c.type === "online"
      ? [{ "@type": "CourseInstance", courseMode: "Online", courseWorkload: `PT${totalMin}M` }]
      : lessons
          .filter((l) => l.schedule)
          .map((l) => ({
            "@type": "CourseInstance",
            name: l.title,
            courseMode: "Onsite",
            startDate: kst(l.schedule!.date, l.schedule!.start),
            endDate: kst(l.schedule!.date, l.schedule!.end),
            location: { "@type": "Place", name: l.schedule!.place || c.place || SITE.name },
          }));
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: c.title,
    description: clip(`${c.subtitle} ${c.summary}`, 300),
    url,
    image: absUrl(c.thumbnail),
    inLanguage: "ko",
    educationalLevel: c.level,
    provider: ORG(),
    offers: {
      "@type": "Offer",
      category: "Paid",
      price: c.price,
      priceCurrency: "KRW",
      availability: "https://schema.org/InStock",
      url,
    },
    hasCourseInstance: instances,
  };
}

export function productLd(k: Kit) {
  const url = absUrl(`/kits/${k.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: k.name,
    description: clip(k.description, 300),
    image: [absUrl(k.thumbnail)],
    sku: k.id,
    brand: { "@type": "Brand", name: SITE.name },
    offers: {
      "@type": "Offer",
      price: k.price,
      priceCurrency: "KRW",
      availability: k.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      url,
    },
  };
}

export function courseListLd(courses: Course[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: courses.map((c, i) => ({ "@type": "ListItem", position: i + 1, url: absUrl(`/class/${c.slug}`), name: c.title })),
  };
}

/** 사이트 기본 공유 이미지 (app/opengraph-image.tsx — 아틀리에 대표 작품) */
export const OG_DEFAULT_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: `${SITE.name} — 아틀리에 대표 작품 (임파스토 유화)`,
};

/**
 * 페이지별 openGraph. Next.js 는 openGraph 를 얕게 합치므로(자식이 부모를 통째로 대체 — 루트 opengraph-image 파일 이미지도 사라짐)
 * 사이트 이름 · 기본 이미지(루트 opengraph-image = 아틀리에 대표 작품)를 매번 함께 넣는다.
 */
export function og(page: { url: string; title?: string; description?: string }, opts: { ownImage?: boolean } = {}) {
  return {
    type: "website" as const,
    locale: SITE.locale,
    siteName: SITE.name,
    // ownImage: 이 경로에 opengraph-image 파일이 있음(클래스 · 키트 상세 썸네일) → 여기서 images 를 넣으면 그 파일을 덮어쓰므로 생략
    ...(opts.ownImage ? {} : { images: [OG_DEFAULT_IMAGE] }),
    ...page,
  };
}
