"use client";
// 이 클래스를 수강 중인지 (강의실 입장 버튼 등 표시용 — 실제 재생 권한은 서버가 판단)
//  - Supabase 모드: 내 enrollments 행 (RLS 로 본인 것만 읽힘)
//  - 목업 모드: localStorage DB

import { useEffect, useState } from "react";
import { useDb } from "./db";
import { authMode, useSession } from "./session";

export function useEnrolled(courseId: string): boolean {
  const { user } = useSession();
  const mock = useDb((s) => !!user && s.enrollments.some((e) => e.userId === user.id && e.courseId === courseId));
  const [remote, setRemote] = useState<{ key: string; value: boolean } | null>(null);
  const key = user ? `${user.id}:${courseId}` : "";

  useEffect(() => {
    if (authMode !== "supabase" || !user) return;
    let alive = true;
    void (async () => {
      const { createClient } = await import("@/lib/supabase/client");
      const { data, error } = await createClient()
        .from("enrollments")
        .select("course_id")
        .eq("user_id", user.id)
        .eq("course_id", courseId)
        .maybeSingle();
      if (error) console.error("[enrollment] 조회 실패", error);
      if (alive) setRemote({ key: `${user.id}:${courseId}`, value: !!data });
    })();
    return () => {
      alive = false;
    };
  }, [user, courseId]);

  if (authMode === "mock") return mock;
  return !!user && remote?.key === key && remote.value;
}
