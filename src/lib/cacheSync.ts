import "server-only";

import { updateTag } from "next/cache";
import { after } from "next/server";
import { siteUrl } from "@/lib/env/public";
import type { CacheTag } from "@/lib/queries/public";

// 저장 후 캐시 만료 — 이 서버 + (설정돼 있으면) 다른 서버(배포 사이트).
//
// `updateTag` 는 그 요청을 처리한 서버의 캐시만 지운다. 개발 서버(localhost) 관리자에서 저장하면
// DB 는 배포 사이트와 같지만 Vercel 의 캐시(cacheLife "hours" = 1시간)는 그대로라 배포 사이트에 늦게 보였다.
// REVALIDATE_TARGET_URL(배포 주소) + REVALIDATE_SECRET 이 있으면 응답을 보낸 뒤(after)
// 그 서버의 /api/revalidate 에 같은 태그를 보내 거기 캐시도 지운다. 실패해도 저장 결과에는 영향 없음.
// 배포 사이트(Vercel)에는 REVALIDATE_TARGET_URL 을 넣지 않는다(자기 자신만 지우면 됨).

/** Server Action 안에서만 호출 (updateTag 제약) */
export function expireTags(...tags: CacheTag[]): void {
  for (const tag of tags) updateTag(tag);
  const target = remoteTarget();
  if (target) after(() => notifyRemote(target, tags));
}

function remoteTarget(): { url: string; secret: string } | null {
  const raw = process.env.REVALIDATE_TARGET_URL?.trim();
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!raw || !secret) return null;
  let origin: string;
  try {
    origin = new URL(raw).origin;
  } catch {
    console.warn("[cacheSync] REVALIDATE_TARGET_URL 형식이 올바르지 않습니다");
    return null;
  }
  // 자기 자신에게 보내지 않는다 (배포 사이트에 잘못 넣은 경우)
  if (origin === new URL(siteUrl()).origin) return null;
  return { url: `${origin}/api/revalidate`, secret };
}

async function notifyRemote(target: { url: string; secret: string }, tags: CacheTag[]): Promise<void> {
  try {
    const res = await fetch(target.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${target.secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.warn(`[cacheSync] 배포 사이트 캐시 갱신 실패 (${res.status}) — 태그: ${tags.join(", ")}`);
    else console.info(`[cacheSync] 배포 사이트 캐시 갱신: ${tags.join(", ")}`);
  } catch (error) {
    console.warn(`[cacheSync] 배포 사이트 캐시 갱신 요청 실패 — 태그: ${tags.join(", ")}`, error);
  }
}
