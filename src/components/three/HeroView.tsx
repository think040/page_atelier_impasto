"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { OrbitController } from "@/gpu/controllers/orbit";
import { HeroInspector } from "@/components/hero/HeroInspector";
import { HERO_CAMERA_LIMITS, HERO_COLLIDER, heroPose } from "@/scene/heroCamera";
import { resolveQuality } from "@/scene/quality";
import { settingsStore, type SceneSettings } from "@/scene/settings";
import { useSiteSettings } from "@/scene/useSiteSettings";
import { artworkPaint, changedPaintKeys, omitPaint, PAINT_KEYS, withPaint, type PaintKey } from "@/scene/paintSurface";
import { useSession } from "@/data/session";
import { useSiteInfo } from "@/data/siteInfoStore";
import { DEFAULT_SITE_INFO, type SiteInfo } from "@/lib/siteInfo";
import { useSceneEngine, type ControllerFactory } from "./useSceneEngine";
import { useHeroArtwork, useHeroHomeFit } from "./useHeroArtwork";
import { heroArtworkStore } from "@/scene/heroArtworks";
import { HeroInfoCard, SiteNoticeBanner } from "./HeroInfo";
import { HeroPlayer, type HeroPlayState } from "./HeroPlayer";
import type { HeroPlayerApi } from "./useHeroArtwork";
import Loader from "./Loader";
import FpsBadge from "./FpsBadge";
import styles from "./hero.module.css";

/**
 * 소개 페이지 히어로: 임파스토 작품 한 점을 위한 3D 감상실 (Raster + Directional + 바닥 반사)
 * 카메라·인스펙터는 <참고1>(page_wgpu_hmap)과 같은 방식. 인스펙터 값은 저장되지 않는 체험용이다.
 */
/** 모바일 나눔 배치: 글을 위로 dy 만큼, 작품은 아래 칸(세로 비율 fracY)의 가운데로 렌즈 이동 shiftY */
interface SplitLayout {
  dy: number;
  /** 옮긴 뒤 글 아래 끝 (그라데이션 기준) */
  textBottom: number;
  shiftY: number;
  fracY: number;
}
/** 나눈 뒤 글 위쪽 여백 · 글과 작품 사이 · 작품과 버튼 줄 사이 (px) */
const SPLIT_TOP = 18;
const SPLIT_GAP = 10;
const MOBILE_MQ = "(max-width: 900px)";

export default function HeroView({ children, info: serverInfo = DEFAULT_SITE_INFO }: { children?: ReactNode; info?: SiteInfo }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** 관리자 「사이트 설정」: 모바일에서 글 · 작품을 겹쳐 보여 주는 시간(초) */
  const introSec = useSiteInfo(serverInfo).heroIntroSec;
  /** 「3D 조작」 — 터치: 손가락으로 회전·줌 / PC: 휠 줌·방향키. 꺼져 있으면 휠·터치·방향키는 페이지 스크롤 (드래그 회전은 늘 됨) */
  const [touch3d, setTouch3d] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  // 「작품 설명」 카드 (열려 있는 동안 자동 전환 멈춤) · 사이트 안내 배너 — 관리자 Artworks 에서 끄고 켬
  const [infoOpen, setInfoOpen] = useState(false);
  const gallery = useSyncExternalStore(
    (l) => heroArtworkStore.subscribe(l),
    () => heroArtworkStore.get(),
    () => heroArtworkStore.serverSnapshot(),
  );
  const showInfo = gallery.showInfo !== false;
  const showNotice = gallery.showNotice !== false;
  // 재생 컨트롤 (관리자 「Play 버튼」 — PC 는 늘, 모바일은 3D 조작을 켰을 때) — 방문자가 누른 상태는 저장하지 않음
  const playerOn = !!gallery.player && gallery.autoplay && gallery.order !== "shuffle";
  const [playState, setPlayState] = useState<HeroPlayState>("playing");
  const playerApi = useRef<HeroPlayerApi | null>(null);
  const [focused, setFocused] = useState(false);
  const touchRef = useRef(false);
  touchRef.current = touch3d;

  // 체험용 로컬 설정 (저장된 사이트 설정에서 시작)
  const [local, setLocal] = useState<SceneSettings>(() => settingsStore.get().hero);
  const [dirty, setDirty] = useState(false);
  // 체험 패널에서 방문자가 건드린 Paint Surface 항목 — 작품별 값보다 우선 (작품이 바뀌어도 그 값 유지) — scene/paintSurface.ts
  const [paintTouched, setPaintTouched] = useState<PaintKey[]>([]);
  const localRef = useRef(local);
  localRef.current = local;

  // 사용자가 손대기 전이면 관리자가 저장한 값을 따라간다
  useEffect(() => {
    if (dirty) return;
    setLocal(settingsStore.get().hero);
    return settingsStore.subscribe((s) => setLocal(s.hero));
  }, [dirty]);

  const make = useCallback<ControllerFactory<OrbitController>>((math, engine, settings) => {
    const c = new OrbitController(math, { ...heroPose(settings.camera), fov: settings.camera.fov }, HERO_CAMERA_LIMITS, () => engine.canvasAspect(), HERO_COLLIDER);
    const detach = c.attach(canvasRef.current!, { allowTouch: () => touchRef.current, allowWheel: () => touchRef.current });
    return { controller: c, cleanup: detach };
  }, []);

  const h = useSceneEngine("hero", canvasRef, make, {
    followStore: false,
    initialSettings: () => localRef.current,
    restartKey: local.render.quality,
    heroArtwork: () => artRef.current,
  });

  useEffect(() => {
    h.engine?.setSettings(local);
  }, [local, h.engine]);

  // 걸린 작품 (재생 목록 · 자동 전환)
  const stageRef = useRef<HTMLDivElement>(null);
  const art = useHeroArtwork(h.engine, stageRef, "site", { paintOmit: paintTouched, paused: (infoOpen && showInfo) || (playerOn && playState !== "playing"), api: playerApi });
  // 엔진을 (다시) 만들 때 지금 재생 중인 작품으로 (위 useSceneEngine 이 비동기로 읽는다)
  const artRef = useRef(art);
  artRef.current = art;

  // 조명 애니메이션: 「동작 줄이기」를 켠 방문자는 멈춘 상태로. 체험 패널에서 직접 켜면 그대로 움직인다
  const [animForced, setAnimForced] = useState(false);
  useEffect(() => {
    const eng = h.engine;
    if (!eng) return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => eng.setAnimAllowed(animForced || !mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [h.engine, animForced]);

  // 관리자가 기본 시점을 바꾸면 '기본 시점' 버튼의 목적지를 갱신 (fps 표시도 관리자 설정을 따른다)
  const site = useSiteSettings().hero;
  // FPS 표시는 설정이 켜져 있어도 관리자(강사) 계정에게만
  const isAdmin = useSession().user?.role === "instructor";
  const cam = site.camera;

  // 소개글이 겹치는 넓은 화면에서는 작품을 오른쪽으로 민다 (렌즈 이동 — 회전·줌 중심은 작품 그대로).
  // 글 칸 폭만큼 밀어 작품이 글 오른쪽 빈 곳의 가운데쯤 오게. 좁은 화면(글이 아래)·인스펙터를 열었을 때는 가운데
  const hasOverlay = !!children;
  useEffect(() => {
    const ctrl = h.controller;
    const eng = h.engine;
    const stage = stageRef.current;
    if (!ctrl || !eng || !stage) return;
    let raf = 0;
    const target = () => {
      const w = stage.clientWidth;
      if (!hasOverlay || panelOpen || w <= 900) return 0;
      const text = stage.querySelector<HTMLElement>(`.${styles.overlay} > *`)?.offsetWidth ?? 520;
      return Math.min(text / w, 0.32);
    };
    const go = (animate: boolean) => {
      cancelAnimationFrame(raf);
      const from = ctrl.camera.shiftX ?? 0;
      const to = target();
      if (Math.abs(to - from) < 1e-4) return;
      if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        ctrl.camera.shiftX = to;
        eng.requestRender();
        return;
      }
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 450);
        const e = 1 - (1 - k) ** 3;
        ctrl.camera.shiftX = from + (to - from) * e;
        eng.requestRender();
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    go(ctrl.camera.shiftX !== undefined); // 처음엔 바로, 인스펙터 열고 닫을 땐 부드럽게
    const ro = new ResizeObserver(() => go(false));
    ro.observe(stage);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [h.controller, h.engine, panelOpen, hasOverlay]);

  // 기본 시점을 작품 크기·화면 비율에 맞춘다 (렌즈 이동을 정한 뒤 — 그래서 위 효과 다음에 둔다)
  // ── 모바일: 처음 N초는 글 · 작품을 겹쳐 보여 주고, 이후 글은 위 · 작품은 아래로 나눈다 ──
  // 만지거나 · 스크롤하거나 · 3D 조작을 켜면 바로 나눈다. 「동작 줄이기」 · 0초면 처음부터 나눈 상태
  const [mobile, setMobile] = useState(false);
  const [split, setSplit] = useState(false);
  const [layout, setLayout] = useState<SplitLayout | null>(null);
  useEffect(() => {
    const mq = matchMedia(MOBILE_MQ);
    const on = () => setMobile(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const splitOn = hasOverlay && mobile && split;
  // 3D 가 안 되는 기기(사진으로 대신 보여 줌)도 같은 시간 뒤에 나눈다
  const ready = h.status === "ready" || h.status === "error";
  useEffect(() => {
    if (!mobile || split || !hasOverlay) return;
    const now = () => setSplit(true);
    if (introSec <= 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) return now();
    const stage = stageRef.current;
    const onScroll = () => window.scrollY > 8 && now();
    stage?.addEventListener("pointerdown", now);
    window.addEventListener("scroll", onScroll, { passive: true });
    // 시간은 작품이 보이기 시작할 때부터 센다 (로딩 시간은 빼고)
    const t = ready ? window.setTimeout(now, introSec * 1000) : 0;
    return () => {
      stage?.removeEventListener("pointerdown", now);
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(t);
    };
  }, [mobile, split, introSec, ready, hasOverlay]);
  useEffect(() => {
    if (touch3d) setSplit(true);
  }, [touch3d]);

  // 모바일: 3D 조작을 켜면 소개글 자리(위쪽)에 재생 컨트롤 — 끄면 소개글로 돌아오고 자동 재생으로 되돌린다
  // (끄면 버튼이 없어 다시 재생할 방법이 없으므로)
  const mobilePlayer = mobile && touch3d;
  const wasMobilePlayer = useRef(false);
  useEffect(() => {
    if (wasMobilePlayer.current && !mobilePlayer) setPlayState("playing");
    wasMobilePlayer.current = mobilePlayer;
  }, [mobilePlayer]);

  // 나눈 배치 계산 (글 높이 · 버튼 줄 위치는 화면 · 글꼴에 따라 달라서 잰다 — transform 과 무관한 offset 값으로)
  useEffect(() => {
    const stage = stageRef.current;
    if (!splitOn || !stage) return setLayout(null);
    const measure = () => {
      const text = stage.querySelector<HTMLElement>(`.${styles.overlay} > *`);
      const first = text?.firstElementChild as HTMLElement | null;
      const last = text?.lastElementChild as HTMLElement | null;
      if (!text || !first || !last) return;
      const H = stage.clientHeight;
      const top = text.offsetTop + first.offsetTop;
      const bottom = text.offsetTop + last.offsetTop + last.offsetHeight;
      const dy = SPLIT_TOP - top;
      const controls = stage.querySelector<HTMLElement>(`.${styles.controls}`);
      const floor = controls ? controls.offsetTop : H - 72;
      const from = bottom + dy + SPLIT_GAP;
      const to = Math.max(from + 40, floor - SPLIT_GAP);
      const center = (from + to) / 2;
      setLayout({ dy, textBottom: bottom + dy, shiftY: -((center - H / 2) / (H / 2)), fracY: (to - from) / H });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    const text = stage.querySelector<HTMLElement>(`.${styles.overlay} > *`);
    if (text) ro.observe(text);
    return () => ro.disconnect();
  }, [splitOn, ready]);

  // 작품을 아래 칸으로 (세로 렌즈 이동 — 회전 · 줌 중심은 그대로, 캔버스 크기도 그대로라 다시 그리지 않는다)
  const targetY = splitOn && layout ? layout.shiftY : 0;
  useEffect(() => {
    const ctrl = h.controller;
    const eng = h.engine;
    if (!ctrl || !eng) return;
    const from = ctrl.camera.shiftY ?? 0;
    if (Math.abs(targetY - from) < 1e-4) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      ctrl.camera.shiftY = targetY;
      eng.requestRender();
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 800);
      const e = 1 - (1 - k) ** 3;
      ctrl.camera.shiftY = from + (targetY - from) * e;
      eng.requestRender();
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetY, h.controller, h.engine]);

  useHeroHomeFit(h.controller, h.engine, cam, art, stageRef, splitOn && layout ? layout.fracY : 1);

  // 3D 조작을 켠 채 아래로 스크롤해 히어로가 거의 안 보이면 자동으로 끈다 (돌아왔을 때 휠이 갇히지 않게)
  useEffect(() => {
    const stage = stageRef.current;
    if (!touch3d || !stage) return;
    const io = new IntersectionObserver(([e]) => e.intersectionRatio < 0.3 && setTouch3d(false), { threshold: [0, 0.3] });
    io.observe(stage);
    return () => io.disconnect();
  }, [touch3d]);

  // 체험 패널에는 지금 작품에 실제로 쓰이는 값을 보여 준다 (작품별 Paint Surface 값 포함)
  const shown = withPaint(local, omitPaint(artworkPaint(art.paint, site.render.paintUnified), paintTouched));
  const change = (next: SceneSettings) => {
    const touched = changedPaintKeys(shown.render, next.render);
    const all = [...new Set([...paintTouched, ...touched])];
    // 건드리지 않은 Paint 항목은 local(사이트 값) 그대로 둔다 — 화면에 보인 작품 값이 섞여 들어가면 다른 작품으로 바뀐 뒤에도 남는다
    const keep: Partial<SceneSettings["render"]> = {};
    for (const k of PAINT_KEYS) if (!all.includes(k)) Object.assign(keep, { [k]: local.render[k] });
    setLocal({ ...next, render: { ...next.render, ...keep } });
    if (touched.length) setPaintTouched(all);
    setDirty(true);
  };

  return (
    <div ref={stageRef} className={`${styles.stage} ${mobilePlayer ? styles.stage3d : ""}`}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        style={{ touchAction: touch3d ? "none" : "pan-y" }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label={`3D 작품 감상실: ${art.title}. 드래그해서 각도를 바꿀 수 있고, 「3D 조작」을 켜면 휠로 가까이 볼 수 있습니다.`}
      />
      {/* 3D 위에 겹치는 소개글 (홈에서 넘겨줌). 글 영역은 마우스를 통과시키고, 인스펙터를 열면 비켜 준다 */}
      {children && (
        <div
          className={`${styles.overlay} ${splitOn && layout ? styles.overlaySplit : ""} ${panelOpen || (mobile && touch3d) ? styles.overlayAway : ""}`}
          aria-hidden={panelOpen || undefined}
          style={layout ? ({ "--split-dy": `${layout.dy}px`, "--split-h": `${layout.textBottom}px` } as React.CSSProperties) : undefined}
        >
          {children}
        </div>
      )}
      {site.render.showFps && isAdmin && h.status === "ready" && <FpsBadge stats={h.stats} />}
      {h.status === "loading" && <Loader ratio={h.progress.ratio} label={h.progress.label} dark />}
      {h.status === "error" && (
        <div className={styles.fallback}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art.color} alt={art.title} />
        </div>
      )}
      {h.status === "ready" && (
        <div className={styles.controls}>
          <span className={styles.plate}>
            {art.title}, {art.year} · {art.medium}
            <span className={styles.hint}>
              {touch3d
                ? focused
                  ? " · 휠 줌 · 우클릭 이동 · WASD/QE"
                  : " · 휠 줌 · 우클릭 이동"
                : " · 드래그 회전 · 「3D 조작」을 켜면 휠로 가까이"}
            </span>
          </span>
          <div className={styles.buttons}>
            <button
              className={`${styles.chip} ${touch3d ? styles.chipOn : ""}`}
              onClick={() => setTouch3d((v) => !v)}
              aria-pressed={touch3d}
              title={touch3d ? "끄면 휠·방향키가 다시 페이지를 스크롤해요" : "켜면 휠로 가까이 보고, 방향키·WASD 로 움직일 수 있어요"}
            >
              <span className={styles.dot} aria-hidden />
              3D 조작
            </button>
            <button className={styles.chip} onClick={() => h.controller?.reset(true)}>
              기본 시점
            </button>
            {showInfo && (
              <button
                className={`${styles.chip} ${infoOpen ? styles.chipOn : ""}`}
                onClick={() => {
                  setInfoOpen((v) => !v);
                  setPanelOpen(false);
                }}
                aria-pressed={infoOpen}
                aria-expanded={infoOpen}
                title="지금 작품의 설명 · 원작 · 출처"
              >
                <span className={styles.dot} aria-hidden />
                작품 설명
              </button>
            )}
            {!panelOpen && (
              <button
                className={styles.chip}
                onClick={() => {
                  setPanelOpen(true);
                  setInfoOpen(false);
                }}
              >
                조명 · 렌더 설정
              </button>
            )}
            {playerOn && playerApi.current && playerApi.current.count > 1 && <HeroPlayer api={playerApi.current} state={playState} onState={setPlayState} />}
          </div>
        </div>
      )}
      {h.status === "ready" && mobilePlayer && playerOn && playerApi.current && playerApi.current.count > 1 && (
        // 관리자 FPS 표시(왼쪽 위)와 겹치지 않게 그때는 조금 아래로
        <div className={styles.mobilePlayer} style={site.render.showFps && isAdmin ? { top: 46 } : undefined}>
          <HeroPlayer api={playerApi.current} state={playState} onState={setPlayState} mobile />
        </div>
      )}
      {h.status === "ready" && showInfo && infoOpen && <HeroInfoCard art={art} onClose={() => setInfoOpen(false)} />}
      {showNotice && <SiteNoticeBanner onShowInfo={showInfo ? () => (setInfoOpen(true), setPanelOpen(false)) : undefined} />}
      {h.status === "ready" && panelOpen && (
        <HeroInspector
          settings={shown}
          onChange={change}
          stats={h.stats}
          profile={resolveQuality(local.render.quality)}
          dirty={dirty}
          onReset={() => {
            setLocal(settingsStore.get().hero);
            setPaintTouched([]);
            setDirty(false);
          }}
          onClose={() => setPanelOpen(false)}
          onAnimationToggle={setAnimForced}
        />
      )}
    </div>
  );
}
