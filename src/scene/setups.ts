// 엔진에 넘길 장면 구성 (캔버스 인스턴스, 이미지, 그림자 범위)
import type { WasmMath } from "@/math/wasm";
import type { SceneSetup } from "@/gpu/engine";
import { artworkStore } from "./artworkStore";
import { heroArtworkStore, heroCanvasSize, type HeroArtwork } from "./heroArtworks";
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

/** 전시실 구성. 작품 크기·사진은 artworkStore(관리자 편집값)를 따른다 */
export function gallerySetup(math: WasmMath): SceneSetup {
  const arts = artworkStore.get();
  const canvases = [
    ...arts.map((_, i) => ({ instance: instanceFrom(math, wallPlacement(i), i, 0), withFront: true })),
    ...arts.map((_, i) => ({ instance: instanceFrom(math, gridPlacement(i), i, 1), withFront: true })),
  ];
  return {
    kind: "gallery",
    images: arts.map((a) => a.image),
    canvases,
    dirShadowCenter: [0, 1.5, GALLERY.length / 2],
    dirShadowHalf: GALLERY.length / 2,
    clearColor: { r: 0.02, g: 0.018, b: 0.016, a: 1 },
    zFar: 60,
  };
}

/** 아틀리에 구성. art = 걸 작품 (기본: 관리자 미리보기 선택 → 대표 작품) */
export function heroSetup(math: WasmMath, art: HeroArtwork = heroArtworkStore.initial()): SceneSetup {
  const size = heroCanvasSize(art);
  return {
    kind: "hero",
    images: [art.color],
    heroHeight: art.height,
    canvases: [{ instance: instanceFrom(math, heroPlacement(size), 0, 2), withFront: false }],
    dirShadowCenter: [HERO_TARGET[0], HERO_TARGET[1], -0.03],
    // 그림자 영역: 작품이 크면 넓힌다 (90cm 이하는 이전과 같은 1.25m)
    dirShadowHalf: Math.max(1.25, Math.max(size[0], size[1]) / 2 + 0.5),
    clearColor: { r: 0.018, g: 0.016, b: 0.014, a: 1 },
    zFar: 40,
  };
}
