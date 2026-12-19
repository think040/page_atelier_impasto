// 사이트 기본 공유 이미지 본문 (1200×630 JPEG) = 아틀리에 대표 작품. 메타데이터 주소는 lib/og-default.ts ogDefaultImage()
// (?v= 대표 작품 버전 — 여기서는 읽지 않음). 예전 opengraph-image 파일 규칙 대신 일반 라우트로 둔 이유:
// 파일 규칙은 Next 가 고정 해시(?xxxx)를 붙여 메타데이터보다 우선 적용 → 대표 작품이 바뀌어도 주소가 그대로라 미리보기 캐시가 안 바뀜.
// 대표 작품을 저장하면 settings 태그가 갱신되어 이미지도 다시 만들어진다. 못 읽으면 public/og-default.jpg.

import { cacheLife, cacheTag } from "next/cache";
import { TAG } from "@/lib/queries/public";
import { jpegResponse, ogJpegBytes } from "@/lib/og-image";
import { featuredOgSource } from "@/lib/og-default";
import { SITE } from "@/lib/seo";

async function featuredOgImage(): Promise<Uint8Array<ArrayBuffer>> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG.settings);
  return ogJpegBytes((await featuredOgSource()) ?? SITE.ogImage);
}

export async function GET() {
  return jpegResponse(await featuredOgImage());
}
