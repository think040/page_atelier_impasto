"use server";

import { expireTags } from "@/lib/cacheSync";
import { TAG } from "@/lib/queries/public";
import { createClient } from "@/lib/supabase/server";

// 수강생 갤러리 회원 활동. 권한은 RLS 가 최종 판단(로그인·공개 작품·본인 댓글).
// 성공하면 갤러리 캐시를 바로 만료(updateTag) → 작성자가 자기 댓글을 즉시 본다.

export type ActionResult = { ok: true } | { ok: false; error: string };

async function signedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims.sub as string | undefined) ?? null };
}

export async function toggleLike(workId: string, like: boolean): Promise<ActionResult> {
  const { supabase, userId } = await signedIn();
  if (!userId) return { ok: false, error: "로그인이 필요해요." };

  const { error } = like
    ? await supabase.from("work_likes").upsert({ work_id: workId, user_id: userId }, { onConflict: "work_id,user_id", ignoreDuplicates: true })
    : await supabase.from("work_likes").delete().eq("work_id", workId).eq("user_id", userId);
  if (error) {
    console.error("[community] 좋아요 실패", error);
    return { ok: false, error: "좋아요를 저장하지 못했어요." };
  }
  expireTags(TAG.community);
  return { ok: true };
}

export async function addComment(workId: string, body: string): Promise<ActionResult> {
  const text = body.trim();
  if (!text) return { ok: false, error: "내용을 입력해 주세요." };
  if (text.length > 500) return { ok: false, error: "댓글은 500자까지 쓸 수 있어요." };

  const { supabase, userId } = await signedIn();
  if (!userId) return { ok: false, error: "로그인이 필요해요." };

  const { error } = await supabase.from("work_comments").insert({ work_id: workId, user_id: userId, body: text });
  if (error) {
    console.error("[community] 댓글 실패", error);
    return { ok: false, error: "댓글을 저장하지 못했어요." };
  }
  expireTags(TAG.community);
  return { ok: true };
}

export async function deleteComment(commentId: string): Promise<ActionResult> {
  const { supabase, userId } = await signedIn();
  if (!userId) return { ok: false, error: "로그인이 필요해요." };

  // RLS: 본인 댓글 또는 강사만 지워진다 → 지워진 행이 없으면 권한 없음
  const { data, error } = await supabase.from("work_comments").delete().eq("id", commentId).select("id");
  if (error || !data?.length) {
    if (error) console.error("[community] 댓글 삭제 실패", error);
    return { ok: false, error: "댓글을 지우지 못했어요." };
  }
  expireTags(TAG.community);
  return { ok: true };
}
