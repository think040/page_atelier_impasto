// 히어로 감상실 카메라 — 조작은 <참고1>(defaultCamera, CAMERA_LIMITS)과 동일, 공간은 닫힌 방 + 캔버스 충돌
//  기본 시점: yaw 14°(왼손 좌표계라 부호 반대) · pitch 4° · 거리 1.75m · FOV 38°
//  범위: yaw ±85°, pitch -60°~75°, 거리 0.12~7.5m (방 안에서는 스프링 암이 벽 앞에서 멈춘다)
//
// 충돌 (구 충돌체, 반경 SPHERE_R)
//  - 방: 벽 4면 · 바닥 · 천장 안쪽
//  - 캔버스 상자: 앞면은 물감 최대 두께까지, 뒤쪽은 벽까지(캔버스-벽 틈 포함) → 캔버스 뒷면·옆 틈으로 들어가지 않는다
//  닿으면 면에 수직인 성분만 없애 면을 따라 미끄러진다 (튕기지 않음).

import type { OrbitCollider, OrbitLimits, OrbitPose } from "@/gpu/controllers/orbit";
import type { float3 } from "@/math/types";
import type { CameraSettings } from "./settings";
import { CANVAS, HERO, HERO_TARGET } from "./layout";

export const HERO_CAMERA_DEFAULT: OrbitPose = {
  target: [HERO_TARGET[0], HERO_TARGET[1], HERO_TARGET[2]],
  yaw: -14,
  pitch: 4,
  distance: 1.75,
};

/**
 * 관리자 설정(기본 시점) → 오빗 포즈. fit = 작품 크기 맞춤 배율 (heroFitScale) — 거리에만 곱한다.
 * 저장되는 Distance 는 기준 작품(90 × 90cm) 거리이고, 실제 거리 = Distance × fit.
 */
export function heroPose(c: CameraSettings, fit = 1): OrbitPose {
  return {
    target: [c.position[0], c.position[1], c.position[2]],
    yaw: c.yaw,
    pitch: c.pitch,
    distance: Math.min(HERO_CAMERA_LIMITS.distance[1], Math.max(HERO_CAMERA_LIMITS.distance[0], c.distance * fit)),
  };
}

/**
 * 작품 크기에 맞춘 기본 시점 거리 배율.
 * 기준 작품(90 × 90cm)이 기본 시점에서 화면을 차지하던 비율을 새 작품도 똑같이 차지하도록 —
 * 세로는 FOV, 가로는 화면 비율로 따져 더 빠듯한 쪽에 맞춘다(작은 작품은 가까이, 큰 작품은 멀리).
 * aspect = 화면(캔버스) 가로/세로, shiftX = 렌즈 이동(소개글 칸만큼 작품을 오른쪽으로 민 양, NDC) → 그만큼 가로가 좁아진다.
 * 꺼져 있으면(fitArtwork === false) 1.
 */
/** 지금 걸린 작품의 맞춤 배율 (화면당 하나 — 관리자 「기본 시점으로 저장/이동」이 같은 값을 쓰도록) */
let currentFit = 1;
export function currentHeroFit(): number {
  return currentFit;
}
export function setCurrentHeroFit(k: number) {
  currentFit = k;
}

/** @param fracY 작품에 쓸 수 있는 세로 비율 (모바일 히어로: 글이 위로 올라가면 아래 남은 칸만) */
export function heroFitScale(c: Pick<CameraSettings, "fitArtwork">, size: readonly [number, number], aspect: number, shiftX = 0, fracY = 1): number {
  if (c.fitArtwork === false) return 1;
  const a = Math.max(0.2, aspect * (1 - Math.min(0.9, Math.abs(shiftX))));
  const fy = Math.min(1, Math.max(0.25, fracY));
  const need = (w: number, h: number) => Math.max(h / fy, w / a);
  return need(size[0], size[1]) / need(HERO.paintW, HERO.paintH);
}

export const HERO_CAMERA_LIMITS: OrbitLimits = {
  yaw: [-85, 85],
  pitch: [-60, 75],
  distance: [0.12, 7.5],
};

/** 카메라·회전 중심 구 충돌체 반경 (m) */
export const SPHERE_R = 0.04;
/** 물감 최대 두께 여유 (Height Scale 최대 12mm) */
const PAINT_MAX = 0.012;

type Box = { min: float3; max: float3 };

const ROOM: Box = {
  min: [-HERO.wallHalfW, 0, -HERO.floorDepth],
  max: [HERO.wallHalfW, HERO.height, 0],
};

function canvasBox(w: number, h: number): Box {
  return {
    min: [-w / 2, HERO.centerY - h / 2, -(CANVAS.wallGap + CANVAS.depth + PAINT_MAX)],
    max: [w / 2, HERO.centerY + h / 2, 0],
  };
}

/** 지금 걸린 작품의 캔버스 상자 (작품을 바꾸거나 크기를 바꾸면 setHeroCanvasSize 로 갱신) */
let CANVAS_BOX: Box = canvasBox(HERO.paintW, HERO.paintH);

/** 캔버스 충돌 상자를 작품 크기(m)에 맞춘다 */
export function setHeroCanvasSize(size: readonly [number, number]) {
  CANVAS_BOX = canvasBox(size[0], size[1]);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function insideRoom(p: float3, r: number): float3 {
  return [
    clamp(p[0], ROOM.min[0] + r, ROOM.max[0] - r),
    clamp(p[1], ROOM.min[1] + r, ROOM.max[1] - r),
    clamp(p[2], ROOM.min[2] + r, ROOM.max[2] - r),
  ];
}

/** 구(중심 p, 반경 r)를 상자 밖으로 밀어낸다 */
function outsideBox(p: float3, b: Box, r: number): float3 {
  const q: float3 = [clamp(p[0], b.min[0], b.max[0]), clamp(p[1], b.min[1], b.max[1]), clamp(p[2], b.min[2], b.max[2])];
  const d: float3 = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  if (len >= r) return p;
  if (len > 1e-6) {
    // 상자 밖이지만 반경 안: 가장 가까운 점에서 반경만큼 바깥으로 (면·모서리를 따라 미끄러짐)
    const s = r / len;
    return [q[0] + d[0] * s, q[1] + d[1] * s, q[2] + d[2] * s];
  }
  // 중심이 상자 안: 가장 얕은 축으로 빼낸다
  let best = Infinity;
  let out: float3 = p;
  for (let a = 0; a < 3; a++) {
    for (const side of [0, 1] as const) {
      const face = side ? b.max[a] : b.min[a];
      const depth = Math.abs(p[a] - face);
      if (depth < best) {
        best = depth;
        out = [p[0], p[1], p[2]];
        out[a] = face + (side ? r : -r);
      }
    }
  }
  return out;
}

/** 광선이 상자에 들어가는 거리 (밖에서 출발할 때만, 안 닿으면 Infinity) */
function rayEnterBox(o: float3, dir: float3, b: Box): number {
  let t0 = -Infinity;
  let t1 = Infinity;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(dir[a]) < 1e-9) {
      if (o[a] < b.min[a] || o[a] > b.max[a]) return Infinity;
      continue;
    }
    const ta = (b.min[a] - o[a]) / dir[a];
    const tb = (b.max[a] - o[a]) / dir[a];
    t0 = Math.max(t0, Math.min(ta, tb));
    t1 = Math.min(t1, Math.max(ta, tb));
  }
  if (t1 < t0 || t1 < 0 || t0 < 0) return Infinity; // 안 닿거나, 이미 안에서 출발
  return t0;
}

/** 방 안에서 출발한 광선이 (반경만큼 안쪽으로 줄인) 방 경계에 닿는 거리 */
function rayExitRoom(o: float3, dir: float3, r: number): number {
  let t = Infinity;
  for (let a = 0; a < 3; a++) {
    if (dir[a] > 1e-9) t = Math.min(t, (ROOM.max[a] - r - o[a]) / dir[a]);
    else if (dir[a] < -1e-9) t = Math.min(t, (ROOM.min[a] + r - o[a]) / dir[a]);
  }
  return Math.max(0, t);
}

const expanded = (b: Box, r: number): Box => ({
  min: [b.min[0] - r, b.min[1] - r, b.min[2] - r],
  max: [b.max[0] + r, b.max[1] + r, b.max[2] + r],
});

export const HERO_COLLIDER: OrbitCollider = {
  resolve(p) {
    // 방 → 캔버스 → 방 (캔버스 밖으로 밀린 위치가 벽을 넘지 않게)
    return insideRoom(outsideBox(insideRoom(p, SPHERE_R), CANVAS_BOX, SPHERE_R), SPHERE_R);
  },
  cast(origin, dir, maxLen) {
    const tRoom = rayExitRoom(origin, dir, SPHERE_R);
    const tCanvas = rayEnterBox(origin, dir, expanded(CANVAS_BOX, SPHERE_R));
    return Math.max(0, Math.min(maxLen, tRoom, tCanvas - 0.002));
  },
};
