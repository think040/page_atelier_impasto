"use server";

// 관리자: 레슨 영상(Mux). 업로드 주소 발급 · 상태 확인 · 영상 빼기
// 강사 확인 → Mux 식별자는 service role 로만 쓴다(브라우저에는 열 권한이 없음).

import { expireTags } from "@/lib/cacheSync";
import { getCurrentUser } from "@/lib/auth/server";
import { muxConfigured } from "@/lib/env/server";
import { createLessonDirectUpload, deleteMuxAssetQuietly, syncLessonFromMux, updateLessonVideo, type VideoStatus } from "@/lib/mux";
import { TAG } from "@/lib/queries/public";
import { createAdminClient } from "@/lib/supabase/admin";

type R<T> = { ok: true; data: T } | { ok: false; error: string };

async function guard(lessonId: string): Promise<{ error: string } | { ok: true }> {
  const user = await getCurrentUser();
  if (!user || user.role !== "instructor") return { error: "강사 계정만 영상을 올릴 수 있어요." };
  if (!muxConfigured().api) return { error: "Mux 키가 없어요. .env.local 에 MUX_TOKEN_ID · MUX_TOKEN_SECRET 을 넣고 서버를 다시 시작해 주세요." };
  const { data } = await createAdminClient().from("lessons").select("id").eq("id", lessonId).maybeSingle();
  if (!data) return { error: "먼저 클래스를 저장한 뒤 영상을 올려 주세요 (새 레슨은 저장해야 생겨요)." };
  return { ok: true };
}

/** 브라우저가 Mux 로 바로 올릴 주소 발급 */
export async function createLessonUpload(lessonId: string): Promise<R<{ url: string }>> {
  const g = await guard(lessonId);
  if ("error" in g) return { ok: false, error: g.error };
  try {
    const upload = await createLessonDirectUpload(lessonId);
    await updateLessonVideo({ lessonId }, { mux_upload_id: upload.id, video_status: "waiting" });
    if (!upload.url) throw new Error("업로드 주소가 비어 있어요");
    return { ok: true, data: { url: upload.url } };
  } catch (e) {
    console.error("[mux] 업로드 주소 발급 실패", e);
    return { ok: false, error: "업로드 주소를 받지 못했어요. Mux 키를 확인해 주세요." };
  }
}

/** Mux 에서 상태를 직접 읽어 반영 (웹훅이 오지 않는 로컬 개발에서도 동작) */
export async function syncLessonVideo(lessonId: string): Promise<R<{ status: VideoStatus }>> {
  const g = await guard(lessonId);
  if ("error" in g) return { ok: false, error: g.error };
  try {
    const status = await syncLessonFromMux(lessonId);
    if (status === "ready" || status === "errored") expireTags(TAG.courses);
    return { ok: true, data: { status } };
  } catch (e) {
    console.error("[mux] 상태 확인 실패", e);
    return { ok: false, error: "영상 상태를 확인하지 못했어요." };
  }
}

/** 레슨에서 영상 빼기 (Mux asset 도 삭제) */
export async function removeLessonVideo(lessonId: string): Promise<R<null>> {
  const g = await guard(lessonId);
  if ("error" in g) return { ok: false, error: g.error };
  const { data } = await createAdminClient().from("lessons").select("mux_asset_id").eq("id", lessonId).maybeSingle();
  await updateLessonVideo({ lessonId }, { mux_upload_id: null, mux_asset_id: null, mux_playback_id: null, video_status: "none" });
  await deleteMuxAssetQuietly(data?.mux_asset_id as string | null);
  expireTags(TAG.courses);
  return { ok: true, data: null };
}
