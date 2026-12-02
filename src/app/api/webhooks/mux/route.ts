import { revalidateTag } from "next/cache";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deleteMuxAssetQuietly, readyUpdate, updateLessonVideo, verifyMuxWebhook } from "@/lib/mux";
import { TAG } from "@/lib/queries/public";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Mux 웹훅 (Mux 대시보드 › Settings › Webhooks 에 https://<사이트>/api/webhooks/mux 등록).
 *  - 서명이 틀리면 401 (재시도 불필요)
 *  - DB 오류는 500 → Mux 가 다시 보낸다
 *  - 해당 레슨이 없거나 관심 없는 이벤트는 200 (같은 이벤트가 여러 번 와도 결과가 같게)
 */
const payload = z.object({
  type: z.string(),
  data: z
    .object({
      id: z.string(),
      asset_id: z.string().optional(),
      upload_id: z.string().optional(),
      duration: z.number().nullish(),
      playback_ids: z.array(z.object({ id: z.string(), policy: z.string() })).nullish(),
    })
    .passthrough(),
});

export async function POST(request: NextRequest) {
  const body = await request.text();
  try {
    await verifyMuxWebhook(body, request.headers);
  } catch (error) {
    console.error("[mux webhook] 서명 검증 실패", error);
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = payload.safeParse(JSON.parse(body));
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (!parsed.success) return NextResponse.json({ error: "invalid payload" }, { status: 400 });

  const { type, data } = parsed.data;
  // Direct Upload 로 만든 asset 은 upload_id 로 찾는다 (교체 전 업로드의 늦은 이벤트가 덮어쓰지 않게)
  const byAsset = data.upload_id ? { uploadId: data.upload_id } : { assetId: data.id };
  let changed: string[] = [];
  try {
    switch (type) {
      case "video.upload.asset_created": {
        if (!data.asset_id) break;
        const { data: prev } = await createAdminClient().from("lessons").select("mux_asset_id").eq("mux_upload_id", data.id).maybeSingle();
        changed = await updateLessonVideo({ uploadId: data.id }, { mux_asset_id: data.asset_id, video_status: "processing" });
        if (prev?.mux_asset_id && prev.mux_asset_id !== data.asset_id) await deleteMuxAssetQuietly(prev.mux_asset_id as string);
        break;
      }
      case "video.asset.ready":
        changed = await updateLessonVideo(byAsset, readyUpdate(data));
        break;
      case "video.asset.errored":
        changed = await updateLessonVideo(byAsset, { video_status: "errored" });
        break;
      case "video.upload.errored":
      case "video.upload.cancelled":
        changed = await updateLessonVideo({ uploadId: data.id }, { video_status: "errored" });
        break;
      case "video.asset.deleted":
        // 지금 연결된 asset 이 지워졌을 때만 (교체로 지운 이전 asset 은 매칭되지 않음)
        changed = await updateLessonVideo({ assetId: data.id }, { mux_asset_id: null, mux_playback_id: null, video_status: "none" });
        break;
      default:
        break;
    }
  } catch (error) {
    console.error("[mux webhook] 처리 실패", { type, id: data.id, error });
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }

  // 강의 상세의 영상 길이·준비 상태 갱신 (Route Handler 라 updateTag 대신 revalidateTag)
  if (changed.length) revalidateTag(TAG.courses, "max");
  return NextResponse.json({ received: true });
}
