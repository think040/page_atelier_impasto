"use server";

// 강의 재생: 시청 권한 확인 → 서명된 재생 토큰 발급.
// 볼 수 있는 경우: ① 공개 클래스의 미리보기 레슨(로그인 불필요) ② 수강 등록한 회원 ③ 강사

import { getCurrentUser } from "@/lib/auth/server";
import { muxConfigured } from "@/lib/env/server";
import { signPlaybackTokens, type PlaybackTokens } from "@/lib/mux";
import { createAdminClient } from "@/lib/supabase/admin";

export type PlaybackResult =
  | { ok: true; playbackId: string; tokens: PlaybackTokens }
  | { ok: false; reason: "login" | "locked" | "expired" | "not-ready" | "not-configured" | "error"; message: string };

export async function getLessonPlayback(lessonId: string): Promise<PlaybackResult> {
  if (typeof lessonId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(lessonId)) {
    return { ok: false, reason: "error", message: "잘못된 레슨이에요." };
  }
  const admin = createAdminClient();
  // Mux 열은 브라우저 권한으로 읽을 수 없으므로 service role 로 읽는다 → 아래에서 권한을 직접 확인
  const { data: l, error } = await admin
    .from("lessons")
    .select("id, course_id, preview, video_status, mux_playback_id, courses!inner(published)")
    .eq("id", lessonId)
    .maybeSingle();
  if (error) {
    console.error("[playback] 레슨 조회 실패", error);
    return { ok: false, reason: "error", message: "영상을 불러오지 못했어요." };
  }
  if (!l) return { ok: false, reason: "error", message: "레슨을 찾을 수 없어요." };

  const published = Boolean((l.courses as unknown as { published: boolean } | null)?.published);
  let allowed = published && Boolean(l.preview);
  if (!allowed) {
    const user = await getCurrentUser();
    if (!user) return { ok: false, reason: "login", message: "로그인 후 볼 수 있어요." };
    if (user.role === "instructor") allowed = true;
    else {
      const { data: e } = await admin.from("enrollments").select("expires_at").eq("user_id", user.id).eq("course_id", l.course_id).maybeSingle();
      // 결제한 수강생은 클래스가 비공개로 바뀌어도 볼 수 있어야 한다 — 단, 수강 기간이 끝나면 못 봄
      if (e?.expires_at && new Date(e.expires_at as string).getTime() <= Date.now()) {
        return { ok: false, reason: "expired", message: "수강 기간이 끝났어요. 다시 신청하면 볼 수 있어요." };
      }
      allowed = Boolean(e);
    }
  }
  if (!allowed) return { ok: false, reason: "locked", message: "수강 신청 후 볼 수 있는 영상이에요." };

  if (l.video_status !== "ready" || !l.mux_playback_id) {
    return { ok: false, reason: "not-ready", message: l.video_status === "processing" ? "영상을 처리하고 있어요. 잠시 후 다시 열어 주세요." : "아직 영상이 올라오지 않았어요." };
  }
  if (!muxConfigured().signing) {
    return { ok: false, reason: "not-configured", message: "재생 서명 키(MUX_SIGNING_KEY_ID · MUX_SIGNING_PRIVATE_KEY)가 설정되지 않았어요." };
  }
  try {
    return { ok: true, playbackId: l.mux_playback_id as string, tokens: await signPlaybackTokens(l.mux_playback_id as string) };
  } catch (e) {
    console.error("[playback] 토큰 서명 실패", e);
    return { ok: false, reason: "error", message: "재생 토큰을 만들지 못했어요." };
  }
}
