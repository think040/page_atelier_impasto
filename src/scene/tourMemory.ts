// 전시실 모아보기(9점 감상 → 끝 벽 그리드 공개) 성공 기억.
// 이 브라우저(localStorage)에 성공 시각만 저장하고, 관리자가 정한 기간(settings.gallery.tour)이 지나면 지운다.
// 3단계(로그인)에서 계정 단위로 옮길 수 있다.

const KEY = "atelier.gallery.revealedAt";

function readAt(): number | null {
  if (typeof window === "undefined") return null;
  const v = Number(window.localStorage.getItem(KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** 성공 시각 기록 (period 가 0 이면 기억하지 않는다) */
export function rememberReveal(periodMs: number, now = Date.now()) {
  if (typeof window === "undefined") return;
  if (periodMs > 0) window.localStorage.setItem(KEY, String(now));
  else window.localStorage.removeItem(KEY);
}

export function forgetReveal() {
  if (typeof window !== "undefined") window.localStorage.removeItem(KEY);
}

/** 기간 안의 성공 기록이 있으면 남은 시간(ms), 없거나 지났으면 null (지난 기록은 지운다) */
export function revealRemaining(periodMs: number, now = Date.now()): number | null {
  const at = readAt();
  if (at === null) return null;
  const left = at + periodMs - now;
  if (periodMs <= 0 || left <= 0) {
    forgetReveal();
    return null;
  }
  return left;
}

/** 남은 시간 표시 (예: "23시간 41분", "3일 2시간", "45초") */
export function formatRemaining(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}일 ${h}시간`;
  if (h > 0) return `${h}시간 ${m}분`;
  if (m > 0) return `${m}분 ${s % 60}초`;
  return `${s}초`;
}
