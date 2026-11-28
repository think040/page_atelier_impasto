// 엔진에 넘길 장면 구성 (캔버스 인스턴스, 이미지, 그림자 범위)
import type { WasmMath } from "@/math/wasm";
import type { SceneSetup } from "@/gpu/engine";
import { ARTWORKS, HERO_ARTWORK } from "./artworks";
import { GALLERY, HERO_TARGET, gridPlacement, heroPlacement, wallPlacement, type Placement } from "./layout";

function instanceFrom(math: WasmMath, p: Placement, layer: number, kind: number) {
  return {
    position: p.position,
    rotation: math.lookRotation(p.forward, [0, 1, 0]),
    scale: [1, 1, 1] as [number, number, number],
    layer,
    kind,
    size: p.size,
    highlight: 0,
  };
}

export function gallerySetup(math: WasmMath): SceneSetup {
  const canvases = [
    ...ARTWORKS.map((_, i) => ({ instance: instanceFrom(math, wallPlacement(i), i, 0), withFront: true })),
    ...ARTWORKS.map((_, i) => ({ instance: instanceFrom(math, gridPlacement(i), i, 1), withFront: true })),
  ];
  return {
    kind: "gallery",
    images: ARTWORKS.map((a) => a.image),
    canvases,
    dirShadowCenter: [0, 1.5, GALLERY.length / 2],
    dirShadowHalf: GALLERY.length / 2,
    clearColor: { r: 0.02, g: 0.018, b: 0.016, a: 1 },
    zFar: 60,
  };
}

export function heroSetup(math: WasmMath): SceneSetup {
  return {
    kind: "hero",
    images: [HERO_ARTWORK.color],
    heroHeight: HERO_ARTWORK.height,
    canvases: [{ instance: instanceFrom(math, heroPlacement(), 0, 2), withFront: false }],
    dirShadowCenter: [HERO_TARGET[0], HERO_TARGET[1], -0.03],
    dirShadowHalf: 1.25,
    clearColor: { r: 0.018, g: 0.016, b: 0.014, a: 1 },
    zFar: 40,
  };
}
