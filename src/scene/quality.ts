// 품질 프리셋. GPU 리소스 크기를 결정하는 항목(프로필). 세부 값은 관리자 설정이 우선하되 상한은 프로필을 따른다.
import type { QualitySetting } from "./settings";

export type QualityLevel = "low" | "medium" | "high";

export interface QualityProfile {
  level: QualityLevel;
  maxDpr: number;
  msaa: 1 | 4;
  heroGridSegments: number;
  heroTextureSize: number;
  artTextureSize: number;
  maxShadowResolution: number;
  pcfSamples: 8 | 12 | 16;
  maxReflectionScale: number;
}

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  high: {
    level: "high",
    maxDpr: 2,
    msaa: 4,
    heroGridSegments: 512,
    heroTextureSize: 2048,
    artTextureSize: 1024,
    maxShadowResolution: 4096,
    pcfSamples: 16,
    maxReflectionScale: 1,
  },
  medium: {
    level: "medium",
    maxDpr: 1.5,
    msaa: 4,
    heroGridSegments: 384,
    heroTextureSize: 2048,
    artTextureSize: 1024,
    maxShadowResolution: 2048,
    pcfSamples: 12,
    maxReflectionScale: 0.5,
  },
  low: {
    level: "low",
    maxDpr: 1.25,
    msaa: 1,
    heroGridSegments: 256,
    heroTextureSize: 1024,
    artTextureSize: 512,
    maxShadowResolution: 1024,
    pcfSamples: 8,
    maxReflectionScale: 0.25,
  },
};

/** 터치 기기 / 화면 크기 / 메모리로 기기 등급 추정 (클라이언트 전용) */
export function detectQuality(): QualityLevel {
  if (typeof window === "undefined") return "high";
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const shortSide = Math.min(window.screen.width, window.screen.height);
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (coarse && shortSide < 820) return "low";
  if (coarse || memory <= 4) return "medium";
  return "high";
}

export function resolveQuality(setting: QualitySetting): QualityProfile {
  return QUALITY_PROFILES[setting === "auto" ? detectQuality() : setting];
}
