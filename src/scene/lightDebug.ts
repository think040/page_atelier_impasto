// 조명 디버그 상태 (관리자 미리보기 · 히어로 인스펙터) — 저장하지 않는다. 새로고침하면 처음 상태.
//  - wallPass: 「벽 통과」를 켠 조명 id. 켜면 구좌표가 벽·바닥·천장·작품 뒤 제한 없이 움직인다(미리보기 전용)
//  - selected: 기즈모를 진하게 그릴 조명 id (관리자 Hierarchy · 히어로 인스펙터 탭에서 고른 조명). null = 모두 같은 세기

type Listener = () => void;

const state = { wallPass: new Set<string>(), selected: null as string | null };
const listeners = new Set<Listener>();
let version = 0;

function emit() {
  version++;
  for (const l of listeners) l();
}

export const lightDebug = {
  wallPass(id: string): boolean {
    return state.wallPass.has(id);
  },
  setWallPass(id: string, on: boolean) {
    if (on === state.wallPass.has(id)) return;
    if (on) state.wallPass.add(id);
    else state.wallPass.delete(id);
    emit();
  },
  selected(): string | null {
    return state.selected;
  },
  setSelected(id: string | null) {
    if (state.selected === id) return;
    state.selected = id;
    emit();
  },
  /** useSyncExternalStore 용 */
  version(): number {
    return version;
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
