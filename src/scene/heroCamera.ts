// 히어로 감상실 카메라 기본값 — <참고1>(defaultCamera, CAMERA_LIMITS)과 동일
//  기본 시점: yaw 14°(왼손 좌표계라 부호 반대) · pitch 4° · 거리 1.75m · FOV 38°
//  범위: yaw ±85°, pitch -60°~75°, 거리 0.12~6m. 이동(타깃)·충돌 제한은 없다.
import type { OrbitLimits, OrbitPose } from "@/gpu/controllers/orbit";
import { HERO_TARGET } from "./layout";

export const HERO_CAMERA_DEFAULT: OrbitPose = {
  target: [HERO_TARGET[0], HERO_TARGET[1], HERO_TARGET[2]],
  yaw: -14,
  pitch: 4,
  distance: 1.75,
};

export const HERO_CAMERA_LIMITS: OrbitLimits = {
  yaw: [-85, 85],
  pitch: [-60, 75],
  distance: [0.12, 6],
};
