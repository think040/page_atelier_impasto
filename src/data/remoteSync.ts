// 관리자 저장 → 배포 사이트 캐시 갱신 결과 (개발 서버에서 REVALIDATE_TARGET_URL 을 설정했을 때만 결과가 온다).
// 저장 Server Action 이 돌려준 `remote` 를 reportRemote 로 넣으면 관리자 화면 RemoteSyncStatus 가 보여 준다.
// 실패한 태그는 모아 두었다가 「다시 시도」(retryRemoteSync)로 캐시만 다시 지운다 — 데이터는 다시 저장하지 않음.

import { useSyncExternalStore } from "react";
import type { RemoteSync } from "@/lib/cacheSync";

export type RemoteSyncState = {
  /** 마지막 결과 (없으면 아직 저장 안 함 또는 대상 미설정) */
  last: (RemoteSync & { at: number }) | null;
  /** 아직 배포 사이트에 반영되지 못한 태그 */
  pending: string[];
  retrying: boolean;
};

let state: RemoteSyncState = { last: null, pending: [], retrying: false };
const listeners = new Set<() => void>();
const SERVER: RemoteSyncState = { last: null, pending: [], retrying: false };

function set(next: Partial<RemoteSyncState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

/** 저장 결과의 remote 를 넣는다 (undefined = 대상 미설정 → 아무것도 안 함) */
export function reportRemote(remote: RemoteSync | undefined) {
  if (!remote) return;
  const pending = new Set(state.pending);
  if (remote.state === "fail") remote.tags.forEach((t) => pending.add(t));
  else remote.tags.forEach((t) => pending.delete(t));
  set({ last: { ...remote, at: Date.now() }, pending: [...pending] });
}

/** 반영 못 한 태그를 배포 사이트에 다시 보낸다 */
export async function retryRemote() {
  if (state.retrying || state.pending.length === 0) return;
  set({ retrying: true });
  const tags = state.pending;
  try {
    const { retryRemoteSync } = await import("@/app/admin/actions");
    const r = await retryRemoteSync(tags);
    if (!r.ok) {
      set({ last: { state: "fail", tags: tags as RemoteSync["tags"], target: state.last?.target ?? "", message: r.error, at: Date.now() } });
    } else reportRemote(r.remote);
  } catch {
    set({ last: { state: "fail", tags: tags as RemoteSync["tags"], target: state.last?.target ?? "", message: "개발 서버에 요청하지 못했어요", at: Date.now() } });
  } finally {
    set({ retrying: false });
  }
}

export function useRemoteSync(): RemoteSyncState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => SERVER,
  );
}
