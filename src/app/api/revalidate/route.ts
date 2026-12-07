import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { TAG } from "@/lib/queries/public";

// 다른 서버(개발 서버 관리자)에서 저장했을 때 이 서버의 캐시 태그를 만료한다 — src/lib/cacheSync.ts 가 호출.
// 인증: Authorization: Bearer <REVALIDATE_SECRET>. 비밀 값이 설정돼 있지 않으면 경로가 없는 것처럼 404.
// 데이터는 바꾸지 않고 캐시만 지우므로(다음 방문 때 DB 에서 다시 읽음) 태그 이름만 받는다.

const bodySchema = z.object({
  tags: z.array(z.enum(Object.values(TAG) as [string, ...string[]])).min(1).max(Object.values(TAG).length),
});

function sameSecret(given: string, expected: string): boolean {
  // 길이가 달라도 같은 시간이 걸리도록 해시끼리 비교
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!secret) return new Response("Not Found", { status: 404 });

  const auth = request.headers.get("authorization") ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!given || !sameSecret(given, secret)) return Response.json({ ok: false }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "tags" }, { status: 400 });

  const tags = [...new Set(parsed.data.tags)];
  // expire 0: 다음 요청이 예전 내용을 받지 않고 바로 새로 만든다 (Server Action 의 updateTag 와 같은 효과)
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  return Response.json({ ok: true, tags });
}
