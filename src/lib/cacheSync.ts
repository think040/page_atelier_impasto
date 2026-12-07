import "server-only";

import { updateTag } from "next/cache";
import { after } from "next/server";
import type { CacheTag } from "@/lib/queries/public";

// 저장 후 캐시 만료 — 이 서버 + (설정돼 있으면) 다른 서버(배포 사이트).
//
// `updateTag` 는 그 요청을 처리한 서버의 캐시만 지운다. 개발 서버(localhost) 관리자에서 저장하면
// DB 는 배포 사이트와 같지만 Vercel 의 캐시(cacheLife "hours" = 1시간)는 그대로라 배포 사이트에 늦게 보였다.
// REVALIDATE_TARGET_URL(배포 주소) + REVALIDATE_SECRET 이 있으면 그 서버의 /api/revalidate 에 같은 태그를 보내
// 거기 캐시도 지운다. 실패해도 저장 결과에는 영향 없음. 배포 사이트(Vercel)에는 REVALIDATE_TARGET_URL 을 넣지 않는다.
//
//  - expireAndSync: 관리자 저장용. 배포 사이트 응답까지 기다려 결과(RemoteSync)를 돌려준다 → 관리자 화면에 「배포 사이트 반영 ✓/실패」
//  - expireTags:    그 밖(갤러리 댓글·결제·주문·영상). 응답을 보낸 뒤(after) 보내고 결과는 터미널 로그로만

/** 배포 사이트 캐시 갱신 결과 (대상이 설정되지 않았으면 결과 자체가 없음 = undefined) */
export type RemoteSync =
  | { state: "ok"; tags: CacheTag[]; target: string }
  | { state: "fail"; tags: CacheTag[]; target: string; message: string };

const TIMEOUT_MS = 8000;

/** Server Action 안에서만 호출 (updateTag 제약). 결과를 기다리지 않는다 */
export function expireTags(...tags: CacheTag[]): void {
  for (const tag of tags) updateTag(tag);
  const target = remoteTarget();
  if (target) after(() => notifyRemote(target, tags).then(() => undefined));
}

/** Server Action 안에서만 호출. 이 서버 캐시를 지우고, 배포 사이트 캐시 갱신 결과까지 기다려 돌려준다 */
export async function expireAndSync(...tags: CacheTag[]): Promise<RemoteSync | undefined> {
  for (const tag of tags) updateTag(tag);
  return syncRemote(tags);
}

/** 배포 사이트 캐시만 다시 갱신 (관리자 「다시 시도」) — 대상이 없으면 undefined */
export async function syncRemote(tags: CacheTag[]): Promise<RemoteSync | undefined> {
  const target = remoteTarget();
  return target ? notifyRemote(target, tags) : undefined;
}

function remoteTarget(): { url: string; origin: string; secret: string } | null {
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
  // 배포 사이트(Vercel)에서는 보내지 않는다 (자기 캐시는 updateTag 로 이미 지움 — 변수를 Vercel 에 잘못 넣은 경우 대비).
  // 예전에는 NEXT_PUBLIC_SITE_URL 과 비교했는데, 개발 PC 의 .env.local 에 배포 주소가 들어 있으면
  // 개발 서버가 자기 자신으로 착각해 아무것도 보내지 않았다(2026-12-08 「삭제했는데 배포 사이트 그대로」의 원인).
  if (process.env.VERCEL) return null;
  return { url: `${origin}/api/revalidate`, origin, secret };
}

/** 응답 코드별 안내 (관리자 화면에 그대로 보임 — 비밀 값은 넣지 않는다) */
function explain(status: number): string {
  if (status === 401) return "401 · 비밀 값 불일치 — Vercel 의 REVALIDATE_SECRET 과 .env.local 값이 같은지 확인";
  if (status === 404) return "404 · 배포 사이트에 REVALIDATE_SECRET 이 없거나 새 코드가 아직 배포 전";
  if (status === 400) return "400 · 배포 사이트가 태그를 거부 (코드 버전 차이)";
  return `${status} · 배포 사이트 오류`;
}

async function notifyRemote(target: { url: string; origin: string; secret: string }, tags: CacheTag[]): Promise<RemoteSync> {
  const base = { tags, target: target.origin };
  try {
    const res = await fetch(target.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${target.secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const message = explain(res.status);
      console.warn(`[cacheSync] 배포 사이트 캐시 갱신 실패 (${message}) — 태그: ${tags.join(", ")}`);
      return { state: "fail", ...base, message };
    }
    console.info(`[cacheSync] 배포 사이트 캐시 갱신: ${tags.join(", ")}`);
    return { state: "ok", ...base };
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    const message = timeout ? `응답 없음 (${TIMEOUT_MS / 1000}초) — 네트워크 확인` : "요청 실패 — 네트워크 또는 배포 주소 확인";
    console.warn(`[cacheSync] 배포 사이트 캐시 갱신 요청 실패 (${message}) — 태그: ${tags.join(", ")}`, error);
    return { state: "fail", ...base, message };
  }
}
