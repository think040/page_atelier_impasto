import "server-only";

import Mux from "@mux/mux-node";
import { siteUrl } from "@/lib/env/public";
import { muxApiEnv, muxSigningEnv, muxWebhookEnv } from "@/lib/env/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Mux 서버 기능: 업로드 주소 발급 · 재생 토큰 서명 · 웹훅 검증 · 상태 동기화.
// 재생 정책은 signed — playback id 만으로는 재생할 수 없고, 서버가 서명한 토큰이 있어야 한다.

let client: Mux | undefined;
export function getMux(): Mux {
  if (!client) {
    const env = muxApiEnv();
    client = new Mux({ tokenId: env.MUX_TOKEN_ID, tokenSecret: env.MUX_TOKEN_SECRET });
  }
  return client;
}

/** 브라우저가 Mux 로 직접 올릴 주소 (우리 서버를 거치지 않음). passthrough = 레슨 id */
export async function createLessonDirectUpload(lessonId: string) {
  return getMux().video.uploads.create({
    cors_origin: new URL(siteUrl()).origin,
    timeout: 60 * 60, // 1시간 안에 업로드를 시작하지 않으면 만료
    new_asset_settings: {
      playback_policies: ["signed"],
      passthrough: lessonId,
      video_quality: "basic",
      max_resolution_tier: "1080p",
    },
  });
}

/** 영상 교체·레슨 삭제 때 이전 asset 정리. 실패해도 사용자 작업은 막지 않는다 */
export async function deleteMuxAssetQuietly(assetId: string | null | undefined) {
  if (!assetId) return;
  try {
    await getMux().video.assets.delete(assetId);
  } catch (error) {
    console.error("[mux] asset 삭제 실패 (Mux 대시보드에서 정리 필요)", { assetId, error });
  }
}

let signer: Mux | undefined;
function getSigner(): Mux {
  if (!signer) {
    const env = muxSigningEnv();
    signer = new Mux({
      tokenId: "unused",
      tokenSecret: "unused",
      jwtSigningKey: env.MUX_SIGNING_KEY_ID,
      jwtPrivateKey: env.MUX_SIGNING_PRIVATE_KEY, // base64 인코딩된 PEM 그대로
    });
  }
  return signer;
}

/** 재생 시작 시점에 검사되므로 한 레슨을 보기에 충분하고, 유출돼도 오래 못 쓰게 짧게 */
const PLAYBACK_TOKEN_TTL = "3h";

export interface PlaybackTokens {
  playback: string;
  thumbnail: string;
  storyboard: string;
}

export async function signPlaybackTokens(playbackId: string): Promise<PlaybackTokens> {
  const t = await getSigner().jwt.signPlaybackId(playbackId, {
    type: ["video", "thumbnail", "storyboard"],
    expiration: PLAYBACK_TOKEN_TTL,
  });
  if (!t["playback-token"] || !t["thumbnail-token"] || !t["storyboard-token"]) throw new Error("Mux 재생 토큰이 비어 있어요.");
  return { playback: t["playback-token"], thumbnail: t["thumbnail-token"], storyboard: t["storyboard-token"] };
}

/** 웹훅 서명 검증 (실패하면 throw) */
export async function verifyMuxWebhook(body: string, headers: Headers) {
  const mux = new Mux({ tokenId: "unused", tokenSecret: "unused" });
  await mux.webhooks.verifySignature(body, headers, muxWebhookEnv().MUX_WEBHOOK_SECRET);
}

// ── 레슨 상태 갱신 (웹훅·동기화 공용, 같은 결과를 쓰므로 여러 번 와도 안전) ──
export type VideoStatus = "none" | "waiting" | "processing" | "ready" | "errored";
type LessonVideoUpdate = Partial<{
  mux_upload_id: string | null;
  mux_asset_id: string | null;
  mux_playback_id: string | null;
  video_status: VideoStatus;
  duration_min: number;
  video_updated_at: string;
}>;

/** 준비된 asset → 레슨 값. signed playback id 가 없으면 실패로 */
export function readyUpdate(asset: { id: string; duration?: number | null; playback_ids?: { id: string; policy: string }[] | null }): LessonVideoUpdate {
  const signed = asset.playback_ids?.find((p) => p.policy === "signed");
  if (!signed) {
    console.error("[mux] signed playback id 없음", { assetId: asset.id });
    return { video_status: "errored" };
  }
  return {
    mux_asset_id: asset.id,
    mux_playback_id: signed.id,
    video_status: "ready",
    ...(asset.duration != null ? { duration_min: Math.max(1, Math.round(asset.duration / 60)) } : {}),
  };
}

/** 조건에 맞는 레슨을 갱신하고 갱신된 레슨 id 목록을 돌려준다 (service role) */
export async function updateLessonVideo(match: { lessonId: string } | { uploadId: string } | { assetId: string }, values: LessonVideoUpdate) {
  let q = createAdminClient().from("lessons").update({ ...values, video_updated_at: new Date().toISOString() });
  if ("lessonId" in match) q = q.eq("id", match.lessonId);
  else if ("uploadId" in match) q = q.eq("mux_upload_id", match.uploadId);
  else q = q.eq("mux_asset_id", match.assetId);
  const { data, error } = await q.select("id");
  if (error) throw error;
  return (data ?? []).map((r) => r.id as string);
}

/**
 * 웹훅이 오지 않을 때(로컬 개발 등) Mux API 에서 직접 상태를 읽어 반영한다.
 * @returns 반영된 상태
 */
export async function syncLessonFromMux(lessonId: string): Promise<VideoStatus> {
  const admin = createAdminClient();
  const { data: l, error } = await admin.from("lessons").select("mux_upload_id, mux_asset_id, video_status").eq("id", lessonId).maybeSingle();
  if (error) throw error;
  if (!l) throw new Error("레슨을 찾을 수 없어요.");
  const mux = getMux();

  let assetId = l.mux_asset_id as string | null;
  if (l.mux_upload_id && (l.video_status === "waiting" || !assetId)) {
    const up = await mux.video.uploads.retrieve(l.mux_upload_id as string);
    if (up.status === "errored" || up.status === "cancelled" || up.status === "timed_out") {
      await updateLessonVideo({ lessonId }, { video_status: "errored" });
      return "errored";
    }
    if (!up.asset_id) return "waiting";
    // 영상 교체: 이전 asset 정리
    if (assetId && assetId !== up.asset_id) await deleteMuxAssetQuietly(assetId);
    assetId = up.asset_id;
    await updateLessonVideo({ lessonId }, { mux_asset_id: assetId, video_status: "processing" });
  }
  if (!assetId) return l.video_status as VideoStatus;

  const asset = await mux.video.assets.retrieve(assetId);
  if (asset.status === "ready") {
    const u = readyUpdate(asset);
    await updateLessonVideo({ lessonId }, u);
    return u.video_status ?? "ready";
  }
  if (asset.status === "errored") {
    await updateLessonVideo({ lessonId }, { video_status: "errored" });
    return "errored";
  }
  return "processing";
}
