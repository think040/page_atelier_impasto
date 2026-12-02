import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import type { Profile } from "@/data/types";
import { createClient } from "@/lib/supabase/server";

/**
 * 현재 로그인 사용자 + 프로필 (서버용). 같은 요청 안에서는 한 번만 조회한다.
 * getClaims() 가 JWT 서명을 검증하므로 쿠키를 위조해도 다른 사람으로 인식되지 않는다.
 */
export const getCurrentUser = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims.sub as string | undefined;
  if (!sub) return null;

  const { data: p, error } = await supabase
    .from("profiles")
    .select("id, name, avatar_url, role, provider")
    .eq("id", sub)
    .maybeSingle();
  if (error) console.error("[auth] 프로필 조회 실패", { sub, error });

  // 프로필이 없으면(트리거 이전 가입 등) 최소 권한으로 취급
  return {
    id: sub,
    name: p?.name ?? "수강생",
    avatar: p?.avatar_url ?? undefined,
    role: p?.role === "instructor" ? "instructor" : "student",
    provider: p?.provider === "google" ? "google" : "kakao",
  };
});

export async function requireUser(next?: string): Promise<Profile> {
  const user = await getCurrentUser();
  if (!user) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return user;
}

export async function requireInstructor(next?: string): Promise<Profile> {
  const user = await requireUser(next);
  if (user.role !== "instructor") redirect("/?error=forbidden");
  return user;
}
