"use client";
// 레슨 수강 완료 표시. Supabase 모드: lesson_progress (RLS: 본인 · 수강 등록한 클래스만), 목업: localStorage DB

import { useCallback, useEffect, useState } from "react";
import { setLessonDone, useDb } from "./db";
import { authMode, useSession } from "./session";

export function useLessonProgress(lessonIds: string[]) {
  const { user } = useSession();
  const mock = useDb((s) => s.progress);
  const [remote, setRemote] = useState<{ uid: string; done: Set<string> } | null>(null);
  const [error, setError] = useState("");
  const key = lessonIds.join(",");

  useEffect(() => {
    if (authMode !== "supabase" || !user || !key) return;
    let alive = true;
    void (async () => {
      const { createClient } = await import("@/lib/supabase/client");
      const { data, error } = await createClient().from("lesson_progress").select("lesson_id").eq("user_id", user.id).eq("done", true).in("lesson_id", key.split(","));
      if (error) console.error("[progress] 조회 실패", error);
      if (alive) setRemote({ uid: user.id, done: new Set((data ?? []).map((r) => r.lesson_id as string)) });
    })();
    return () => {
      alive = false;
    };
  }, [user, key]);

  const done =
    authMode === "mock"
      ? new Set(user ? mock.filter((p) => p.userId === user.id && p.done).map((p) => p.lessonId) : [])
      : user && remote?.uid === user.id
        ? remote.done
        : new Set<string>();

  const toggle = useCallback(
    async (lessonId: string, on: boolean) => {
      if (!user) return;
      setError("");
      if (authMode === "mock") return setLessonDone(user.id, lessonId, on);
      const { createClient } = await import("@/lib/supabase/client");
      const sb = createClient();
      const { error } = on
        ? await sb.from("lesson_progress").upsert({ user_id: user.id, lesson_id: lessonId, done: true })
        : await sb.from("lesson_progress").delete().eq("user_id", user.id).eq("lesson_id", lessonId);
      if (error) {
        console.error("[progress] 저장 실패", error);
        setError("완료 표시를 저장하지 못했어요.");
        return;
      }
      setRemote((r) => {
        const next = new Set(r?.done ?? []);
        if (on) next.add(lessonId);
        else next.delete(lessonId);
        return { uid: user.id, done: next };
      });
    },
    [user],
  );

  return { done, toggle, error };
}
