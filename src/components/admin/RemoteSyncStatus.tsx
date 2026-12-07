"use client";

import { retryRemote, useRemoteSync } from "@/data/remoteSync";
import styles from "./admin.module.css";

const time = (ms: number) => new Date(ms).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/**
 * 관리자 탭 줄 오른쪽: 이 화면에서 저장한 내용이 배포 사이트 캐시에도 반영됐는지.
 * 개발 서버에서 REVALIDATE_TARGET_URL 을 설정했을 때만 결과가 오므로, 배포 사이트·설정 없는 PC 에서는 아무것도 안 보인다.
 */
export default function RemoteSyncStatus() {
  const { last, pending, retrying } = useRemoteSync();
  if (!last) return null;
  const host = last.target.replace(/^https?:\/\//, "");

  if (pending.length > 0) {
    const message = last.state === "fail" ? last.message : "";
    return (
      <span className={styles.syncFail} role="alert">
        배포 사이트 반영 실패{message && ` (${message})`}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void retryRemote()} disabled={retrying}>
          {retrying ? "다시 보내는 중…" : "다시 시도"}
        </button>
      </span>
    );
  }
  return (
    <span className={styles.syncOk} title={`${host} 의 캐시를 지웠어요 — 다음 방문부터 새 내용`}>
      ✓ 배포 사이트 반영 {time(last.at)}
    </span>
  );
}
