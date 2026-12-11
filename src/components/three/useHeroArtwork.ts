"use client";
// 아틀리에(히어로)에 걸 작품을 정하고 엔진에 반영한다.
//  - site(방문자): 재생 목록 첫 작품(대표 작품)부터. 자동 전환이 켜져 있으면 주기마다 다음 작품 (차례대로 / 무작위).
//    시간은 히어로가 화면에 30% 이상 보이고 탭이 보일 때만 센다 → 안 보는 동안 사진을 받지 않는다.
//  - admin(관리자 미리보기): 「지금 이 작품 보기」로 고른 작품, 없으면 대표 작품. 크기(Scale)를 바꾸면 바로 반영.
// 작품이 바뀌면 캔버스 충돌 상자도 그 크기로 바꾼다.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Engine } from "@/gpu/engine";
import type { OrbitController } from "@/gpu/controllers/orbit";
import type { CameraSettings } from "@/scene/settings";
import { featuredArtwork, heroArtworkStore, heroCanvasSize, playlistItems, type HeroArtwork, type HeroGallery } from "@/scene/heroArtworks";
import { heroFitScale, heroPose, setCurrentHeroFit, setHeroCanvasSize } from "@/scene/heroCamera";
import { heroSetup } from "@/scene/setups";
import { artworkPaint, omitPaint, paintSig, type PaintKey } from "@/scene/paintSurface";
import { useSiteSettings } from "@/scene/useSiteSettings";

function useHeroGallery(): { gallery: HeroGallery; previewId: string | null } {
  const gallery = useSyncExternalStore(
    (l) => heroArtworkStore.subscribe(l),
    () => heroArtworkStore.get(),
    () => heroArtworkStore.serverSnapshot(),
  );
  const previewId = useSyncExternalStore(
    (l) => heroArtworkStore.subscribe(l),
    () => heroArtworkStore.previewId(),
    () => null,
  );
  return { gallery, previewId };
}

/** 히어로 재생 컨트롤이 쓰는 조작 · 상태 (useHeroArtwork 가 채움) */
export interface HeroPlayerApi {
  /** 재생 목록에서 지금 순번 (0부터) · 전체 수 */
  index: number;
  count: number;
  /** 지금 작품이 화면에 다 나타났는가 (전환 중이면 false — 이전 · 다음 잠깐 비활성) */
  ready: boolean;
  /** 다음 · 이전 작품 (시계는 처음부터) */
  step: (d: 1 | -1) => void;
  /** 대표 작품(첫 작품)으로 · 시계 처음부터 */
  rewind: () => void;
  /** 다음 전환까지 진행 정도 0..1 (재생 중이 아니면 멈춘 자리) */
  progress: () => number;
}

export function useHeroArtwork(
  engine: Engine | null,
  stageRef: React.RefObject<HTMLElement | null>,
  mode: "site" | "admin",
  opts: {
    /** 작품 값보다 우선할 Paint 항목 (히어로 인스펙터에서 방문자가 건드린 것) */
    paintOmit?: readonly PaintKey[];
    /** 자동 전환 잠시 멈춤 (「작품 설명」 카드를 읽는 동안) */
    paused?: boolean;
    /** 재생 컨트롤(히어로 Play 버튼)에 줄 조작 함수 · 상태 — 훅이 채운다 */
    api?: React.MutableRefObject<HeroPlayerApi | null>;
  } = {},
): HeroArtwork {
  const { gallery, previewId } = useHeroGallery();
  const list = playlistItems(gallery);
  const [index, setIndex] = useState(0);
  // 대표 작품(재생 목록 첫 작품)이 바뀌면 방문자 화면도 대표 작품부터 다시.
  // (재생 위치는 다른 페이지에 갔다 와도 남으므로, 안 그러면 관리자에서 대표를 바꾸고 홈에 와도 보던 순번의 작품이 보였다)
  const featId = list[0]?.id;
  const [seenFeat, setSeenFeat] = useState(featId);
  if (seenFeat !== featId) {
    setSeenFeat(featId);
    setIndex(0);
  }

  const current: HeroArtwork =
    mode === "admin"
      ? (previewId && gallery.items.find((a) => a.id === previewId)) || featuredArtwork(gallery)
      : list[index % list.length] ?? featuredArtwork(gallery);

  // ── 엔진에 반영: 사진·크기가 바뀔 때만 (같으면 엔진이 건너뛴다. 사진이 바뀌면 어두워졌다 밝아짐) ──
  // 반영이 끝나면(밝아짐까지) shown 에 기록 → 자동 전환 시계는 그때부터 잰다
  const key = `${current.color}|${current.height}|${current.aspect}|${current.longCm}`;
  // Paint Surface 작품별 값 (「모든 작품에 적용」이면 없음, 인스펙터에서 건드린 항목은 뺌) — scene/paintSurface.ts
  const unified = useSiteSettings().hero.render.paintUnified;
  const paint = omitPaint(artworkPaint(current.paint, unified), opts.paintOmit ?? []);
  const sig = paintSig(paint);
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const [shown, setShown] = useState<{ engine: Engine; key: string } | null>(null);
  useEffect(() => {
    if (!engine) return;
    let alive = true;
    setHeroCanvasSize(heroCanvasSize(current));
    void engine.setHeroArtwork(heroSetup(engine.math, current), { fade: true, paint: paintRef.current }).then(() => alive && setShown({ engine, key }));
    return () => {
      alive = false;
    };
    // current 는 key 로 대표된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, key]);
  // 같은 작품에서 Paint 값만 바뀌면 바로 반영. 작품이 바뀐 때는 위 setHeroArtwork 가 새 작품과 함께 바꾼다
  // (여기서 먼저 바꾸면 이전 작품의 노멀·AO 를 새 두께로 한 번 더 계산하게 된다)
  const paintSeen = useRef<{ engine: Engine; key: string } | null>(null);
  useEffect(() => {
    if (!engine) return;
    const seen = paintSeen.current;
    paintSeen.current = { engine, key };
    if (!seen || seen.engine !== engine || seen.key !== key) return;
    engine.setPaint(paintRef.current);
  }, [engine, key, sig]);
  const displayed = !!engine && shown?.engine === engine && shown.key === key;

  // ── 방문자: 자동 전환 ──
  // 시계가 가는 조건: 작품이 화면에 다 나타났고(로딩·사진 받기·페이드 중이 아님) + 히어로가 30% 이상 보이고 + 탭이 보일 때.
  // 멈추면 지금까지 잰 시간을 남겨 두고, 다시 가면 남은 시간부터 이어서 잰다 → 어느 작품이든 보이는 시간의 합이 정확히 주기.
  // (다른 페이지에 갔다 오면 Activity 가 이 컴포넌트를 숨겼다 다시 보이는데, ref·state 는 남고 효과만 정리·재실행된다)
  const auto = mode === "site" && gallery.autoplay && list.length > 1;
  const [inView, setInView] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  useEffect(() => {
    const stage = stageRef.current;
    if (!auto || !stage) return;
    const io = new IntersectionObserver(([e]) => setInView(e.intersectionRatio >= 0.3), { threshold: [0, 0.3] });
    io.observe(stage);
    const vis = () => setPageVisible(!document.hidden);
    vis();
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [auto, stageRef]);

  /** 지금 작품을 본 시간 (ms, 멈춘 동안 제외) */
  const elapsed = useRef(0);
  const elapsedFeat = useRef(featId);
  const running = auto && displayed && inView && pageVisible && !opts.paused;
  /** 수동 전환 · 처음으로: 다음에 시계가 갈 때 처음부터 */
  const resetClock = useRef(false);
  /** 지금 재고 있는 구간의 시작 시각 (멈춰 있으면 null) */
  const runStart = useRef<number | null>(null);
  const intervalMs = gallery.intervalSec * 1000;
  const n = list.length;
  const shuffle = gallery.order === "shuffle";
  useEffect(() => {
    if (!running) return;
    if (elapsedFeat.current !== featId) {
      // 대표 작품이 바뀌어 처음부터 → 시계도 처음부터
      elapsedFeat.current = featId;
      elapsed.current = 0;
    }
    if (resetClock.current) {
      resetClock.current = false;
      elapsed.current = 0;
    }
    const t0 = performance.now();
    let fired = false;
    runStart.current = t0;
    const id = window.setTimeout(() => {
      fired = true;
      elapsed.current = 0;
      setIndex((i) => {
        if (shuffle) {
          const r = Math.floor(Math.random() * (n - 1));
          return r >= i % n ? r + 1 : r; // 지금 작품은 빼고 무작위
        }
        return (i + 1) % n;
      });
    }, Math.max(0, intervalMs - elapsed.current));
    return () => {
      window.clearTimeout(id);
      if (!fired) elapsed.current += performance.now() - t0;
      runStart.current = null;
    };
  }, [running, intervalMs, index, n, shuffle, featId]);

  if (opts.api) {
    opts.api.current = {
      index: index % Math.max(1, n),
      count: n,
      ready: displayed,
      step: (d) => {
        if (n < 2) return;
        resetClock.current = true;
        elapsed.current = 0;
        setIndex((i) => (((i % n) + d) % n + n) % n);
      },
      rewind: () => {
        resetClock.current = true;
        elapsed.current = 0;
        setIndex(0);
      },
      progress: () => {
        const e = elapsed.current + (runStart.current !== null ? performance.now() - runStart.current : 0);
        return intervalMs > 0 ? Math.min(1, e / intervalMs) : 0;
      },
    };
  }

  return current;
}

/**
 * 작품 크기에 맞춘 기본 시점 (관리자 Main Camera › 기본 시점 › 「작품 크기에 맞춤」).
 * 작품·기본 시점 설정·화면 크기가 바뀔 때마다 기본 시점(거리)을 다시 계산한다.
 *  - 처음: 그 시점으로 바로
 *  - 작품이 바뀜: 카메라가 기본 시점에 있었으면(조작 안 함) 새 시점으로 부드럽게(ScLERP), 조작했으면 목적지만 바꾼다
 *  - 화면 크기가 바뀜: 기본 시점에 있었으면 바로 맞춘다
 * 돌려주는 값 = 지금 배율 (관리자 화면 표시용)
 */
export function useHeroHomeFit(
  controller: OrbitController | null,
  engine: Engine | null,
  cam: CameraSettings,
  art: HeroArtwork,
  stageRef: React.RefObject<HTMLElement | null>,
  /** 작품에 쓸 수 있는 세로 비율 (모바일 히어로 나눔). 바뀌면 기본 시점을 다시 맞추고 부드럽게 옮긴다 */
  fracY = 1,
): number {
  const [fit, setFit] = useState(1);
  const first = useRef(true);
  const lastArt = useRef("");
  const camRef = useRef(cam);
  camRef.current = cam;
  const fracRef = useRef(fracY);
  fracRef.current = fracY;
  const fracKey = Math.round(fracY * 1000);
  const lastFrac = useRef(fracKey);
  const size = heroCanvasSize(art);
  const artKey = `${art.id}|${size[0]}|${size[1]}`;
  const camKey = `${cam.position.join(",")}|${cam.yaw}|${cam.pitch}|${cam.distance}|${cam.fitArtwork !== false}`;

  useEffect(() => {
    if (!controller || !engine) return;
    const apply = (reason: "art" | "resize" | "cam" | "layout") => {
      const c = camRef.current;
      const k = heroFitScale(c, size, engine.canvasAspect(), controller.camera.shiftX ?? 0, fracRef.current);
      setCurrentHeroFit(k);
      const wasHome = controller.atHome();
      controller.setHome(heroPose(c, k));
      if (first.current) controller.reset(false);
      else if (wasHome) controller.reset(reason === "art" || reason === "layout");
      first.current = false;
      engine.requestRender();
      setFit(Math.round(k * 1000) / 1000);
    };
    apply(lastArt.current && lastArt.current !== artKey ? "art" : lastFrac.current !== fracKey ? "layout" : "cam");
    lastArt.current = artKey;
    lastFrac.current = fracKey;
    // 화면 크기: 렌즈 이동(소개글 칸) 계산이 끝난 다음 프레임에
    let raf = 0;
    let initial = true; // observe 직후 한 번 오는 알림은 크기 변화가 아니다 (작품 전환 이동을 끊지 않게)
    const ro = new ResizeObserver(() => {
      if (initial) {
        initial = false;
        return;
      }
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => apply("resize"));
    });
    if (stageRef.current) ro.observe(stageRef.current);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
    // size 는 artKey 로 대표된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, engine, artKey, camKey, stageRef, fracKey]);

  return fit;
}
