// 공간 배치 (미터). 좌표계: 왼손, x = right, y = up, z = forward. 바닥은 y = 0.
import type { float3 } from "@/math/types";
import { artworkStore } from "./artworkStore";

/** 캔버스(나무틀을 감싼 천) 공통 치수 */
export const CANVAS = {
  depth: 0.038,
  bevel: 0.004,
  wallGap: 0.012,
};

// ── 전시실: 긴 복도. 시작 벽 z = 0, 끝 벽 z = length, 작품은 왼쪽 벽(x = -width/2, 처음 시점 기준) ──
export const GALLERY = {
  width: 4.2,
  height: 3.4,
  length: 27.6,
  firstZ: 3.6,
  spacing: 2.6,
  centerY: 1.5,
  gridCenterY: 1.72,
  gridCell: 0.66, // 3x3 그리드 한 칸(작품 긴 변)
  gridGap: 0.16,
  eyeY: 1.55,
  startZ: 0.9,
};

/** 작품이 걸린 벽 (왼쪽 벽) */
export const WALL_X = -GALLERY.width / 2;
/** 작품 벽에서 복도 안쪽을 향하는 x 부호 */
export const WALL_INWARD = 1;

/** 작품의 실제 크기 (m) — 관리자 "전시 작품" 탭에서 바꾼 값 반영 */
export function paintingSize(i: number): [number, number] {
  const a = artworkStore.get()[i];
  return [a.widthCm / 100, a.heightCm / 100];
}

/** 벽 작품 앞면 중심 */
export function paintingCenter(i: number): float3 {
  return [WALL_X + WALL_INWARD * (CANVAS.wallGap + CANVAS.depth), GALLERY.centerY, GALLERY.firstZ + i * GALLERY.spacing];
}

export interface Placement {
  /** 캔버스 뒷면 중심 (로컬 원점) */
  position: float3;
  /** 로컬 +z(벽 안쪽)가 향하는 월드 방향 */
  forward: float3;
  size: [number, number];
}

/** 벽 작품: 로컬 +z(벽 안쪽) → 월드 -x (왼쪽 벽) */
export function wallPlacement(i: number): Placement {
  return {
    position: [WALL_X + WALL_INWARD * CANVAS.wallGap, GALLERY.centerY, GALLERY.firstZ + i * GALLERY.spacing],
    forward: [-WALL_INWARD, 0, 0],
    size: paintingSize(i),
  };
}

/** 끝 벽 3x3 그리드: 로컬 +z → 월드 +z. 긴 변을 gridCell 에 맞춰 축소 */
export function gridPlacement(i: number): Placement {
  const [w, h] = paintingSize(i);
  const s = GALLERY.gridCell / Math.max(w, h);
  const col = i % 3;
  const row = Math.floor(i / 3);
  const step = GALLERY.gridCell + GALLERY.gridGap;
  return {
    position: [(col - 1) * step, GALLERY.gridCenterY + (1 - row) * step, GALLERY.length - CANVAS.wallGap],
    forward: [0, 0, 1],
    size: [w * s, h * s],
  };
}

export function gridViewpoint(): { pos: float3; target: float3 } {
  return {
    pos: [0, GALLERY.eyeY, GALLERY.length - 3.4],
    target: [0, GALLERY.gridCenterY, GALLERY.length],
  };
}

export function startViewpoint(): { pos: float3; target: float3 } {
  return {
    pos: [0, GALLERY.eyeY, GALLERY.startZ],
    target: [0, GALLERY.eyeY, GALLERY.length],
  };
}

/** 카메라 이동 범위 (수동 조작) */
export const GALLERY_BOUNDS = {
  min: [-GALLERY.width / 2 + 0.75, 0.9, 0.45] as float3,
  max: [GALLERY.width / 2 - 0.45, 2.4, GALLERY.length - 0.6] as float3,
};

// ── 히어로 감상실: 작품 벽 z = 0 (관람자 쪽 = -z), 작품 중심 높이 1.45 (눈높이) ──
// 전시실처럼 벽 4면 + 천장으로 닫힌 방: x ∈ [-wallHalfW, wallHalfW], y ∈ [0, height], z ∈ [-floorDepth, 0]
export const HERO = {
  paintW: 0.9,
  paintH: 0.9,
  centerY: 1.45,
  wallHalfW: 4,
  height: 3.4,
  floorDepth: 7,
};

/** 히어로 작품 배치. size = 캔버스 가로·세로 (m) — 작품마다 다르고, 중심 높이는 눈높이(1.45m) 고정 */
export function heroPlacement(size: [number, number] = [HERO.paintW, HERO.paintH]): Placement {
  return {
    position: [0, HERO.centerY, -CANVAS.wallGap],
    forward: [0, 0, 1],
    size,
  };
}

export const HERO_TARGET: float3 = [0, HERO.centerY, -CANVAS.wallGap - CANVAS.depth];
