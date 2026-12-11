"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TourController, type TourState } from "@/gpu/controllers/tour";
import type { Artwork } from "@/scene/artworks";
import { useArtworks } from "@/scene/useArtworks";
import { useSiteSettings } from "@/scene/useSiteSettings";
import { rememberMs, settingsStore } from "@/scene/settings";
import { forgetReveal, formatRemaining, rememberReveal, revealRemaining } from "@/scene/tourMemory";
import { useSession } from "@/data/session";
import { useSceneEngine, type ControllerFactory } from "./useSceneEngine";
import ArtistNoteViewer from "./ArtistNoteViewer";
import FpsBadge from "./FpsBadge";
import Loader from "./Loader";
import styles from "./gallery.module.css";
import { useSiteInfo } from "@/data/siteInfoStore";
import { DEFAULT_SITE_INFO, type SiteInfo } from "@/lib/siteInfo";


export default function GalleryView({ info: serverInfo = DEFAULT_SITE_INFO }: { info?: SiteInfo }) {
  const artist = useSiteInfo(serverInfo).artist;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tour, setTour] = useState<TourState | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [isDesktop, setIsDesktop] = useState(false);
  const ARTWORKS = useArtworks();
  const N = ARTWORKS.length;
  const gs = useSiteSettings().gallery;
  const { user } = useSession();
  const [hidden, setHidden] = usePanelHidden();
  // 터치 「3D 조작」: 켜면 한 손가락 둘러보기 · 두 손가락 핀치 앞뒤 · 두 손가락 끌기 좌우·높이 (아틀리에와 같은 버튼)
  const [touch3d, setTouch3d] = useState(false);

  useEffect(() => {
    setIsDesktop(window.matchMedia("(pointer: fine)").matches);
  }, []);

  const make = useCallback<ControllerFactory<TourController>>(
    (math, engine, settings) => {
      const c = new TourController(math, engine, settings.camera.fov, settings.camera);
      c.moveSpeed = settings.camera.moveSpeed;
      c.lookSpeed = settings.camera.lookSpeed;
      c.onState = setTour;
      c.onOpenImage = setViewer;
      // 모아보기 성공 기억: 기간 안이면 그리드가 공개된 상태로 시작, 새로 성공하면 시각을 기록
      if (revealRemaining(rememberMs(settings.tour)) !== null) c.restoreRevealed();
      c.onRevealed = () => rememberReveal(rememberMs(settingsStore.get().gallery.tour));
      setTour(c.getState());
      const detach = c.attach(canvasRef.current!);
      return { controller: c, cleanup: detach };
    },
    [],
  );

  const h = useSceneEngine("gallery", canvasRef, make);
  const ctrl = h.controller;

  useEffect(() => {
    if (ctrl) ctrl.freeTouch = touch3d;
  }, [ctrl, touch3d]);

  // 관리자가 처음 위치를 바꾸면 '처음 위치로'의 목적지를 갱신
  const cam = gs.camera;
  useEffect(() => {
    ctrl?.setHome({ position: cam.position, yaw: cam.yaw, pitch: cam.pitch });
  }, [ctrl, cam.position, cam.yaw, cam.pitch]);

  // 강조: 현재 보는 작품
  useEffect(() => {
    h.engine?.setHighlight(tour?.focus ?? -1);
  }, [h.engine, tour?.focus]);

  const visitedCount = tour?.visited.filter(Boolean).length ?? 0;
  const focus = tour?.focus ?? null;
  const art = focus !== null ? ARTWORKS[focus] : null;

  return (
    <div className={styles.root}>
      <canvas ref={canvasRef} className={styles.canvas} aria-label="3D 전시실. 작품을 눌러 감상할 수 있습니다." />

      {gs.render.showFps && user?.role === "instructor" && h.status === "ready" && <FpsBadge stats={h.stats} placement="top-center" />}
      {h.status === "loading" && <Loader ratio={h.progress.ratio} label={h.progress.label} dark />}
      {h.status === "error" && <Fallback message={h.error} onOpen={setViewer} artworks={ARTWORKS} />}

      {h.status === "ready" && tour && ctrl && (
        <>
          <div className={styles.topBar}>
            <div>
              <p className={styles.kicker}>EXHIBITION · 2025–2026</p>
              <p className={styles.title} aria-hidden>손끝의 기록</p>
            </div>
            <div className={styles.progress} aria-label={`9점 중 ${visitedCount}점 감상`}>
              {ARTWORKS.map((a, i) => (
                <button
                  key={a.id}
                  className={`${styles.dot} ${tour.visited[i] ? styles.dotSeen : ""} ${focus === i ? styles.dotNow : ""}`}
                  onClick={() => ctrl.goTo(i)}
                  title={`${i + 1}. ${a.title}`}
                  aria-label={`${i + 1}번 작품으로 이동: ${a.title}`}
                />
              ))}
              <span className={styles.count}>
                {visitedCount}/{N}
              </span>
            </div>
          </div>

          {tour.atHome && visitedCount === 0 && !tour.moving && (
            <div className={styles.intro}>
              <p>왼쪽 벽의 작품을 누르면 그 앞으로 걸어갑니다.</p>
              <button className="btn btn-key" onClick={() => ctrl.goTo(0)}>
                첫 작품부터 보기
              </button>
            </div>
          )}

          {art && focus !== null && !tour.moving && (
            <div className={styles.caption} key={art.id}>
              <div className={styles.captionText}>
                <span className={styles.captionNo}>{String(focus + 1).padStart(2, "0")}</span>
                <div>
                  <h2>{art.title}</h2>
                  <p>
                    {art.year} · {art.medium} · {art.widthCm}×{art.heightCm}cm
                  </p>
                </div>
              </div>
              <div className={styles.captionActions}>
                <button className={styles.iconBtn} onClick={() => ctrl.prev()} disabled={focus === 0} aria-label="이전 작품">
                  ‹
                </button>
                <button className={styles.viewBtn} onClick={() => setViewer(focus)}>
                  이미지로 보기
                </button>
                <button className={styles.iconBtn} onClick={() => ctrl.next()} disabled={focus === N - 1} aria-label="다음 작품">
                  ›
                </button>
              </div>
            </div>
          )}

          {gs.tour.debugPanel && user?.role === "instructor" &&
            (hidden.debug ? (
              <button className={`${styles.panelTab} ${styles.debugTab}`} onClick={() => setHidden("debug", false)} aria-label="디버그 패널 펼치기">
                DEBUG
              </button>
            ) : (
              <DebugPanel
                revealed={tour.revealed}
                periodMs={rememberMs(gs.tour)}
                onGrid={(v) => (v ? ctrl.revealNow() : ctrl.hideGrid())}
                onHide={() => setHidden("debug", true)}
              />
            ))}

          {tour.revealed && !tour.moving && hidden.finale && (
            <button className={`${styles.panelTab} ${styles.finaleTab}`} onClick={() => setHidden("finale", false)} aria-label="모아보기 패널 펼치기">
              ◎ 모아보기
            </button>
          )}

          {tour.revealed && !tour.moving && !hidden.finale && (
            <div className={styles.finale} style={{ "--panel-alpha": gs.tour.panelOpacity } as React.CSSProperties}>
              <div className={styles.panelHead}>
                <span>모아보기</span>
                <button className={styles.panelHide} onClick={() => setHidden("finale", true)} aria-label="모아보기 패널 숨기기" title="숨기기">
                  –
                </button>
              </div>
              {!tour.atGrid ? (
                <>
                  <p>9점을 모두 보셨어요. 복도 끝 벽에 작품이 모였습니다.</p>
                  <div className={styles.finaleBtns}>
                    <button className="btn btn-sm btn-key" onClick={() => ctrl.goGrid()}>
                      모아 보기
                    </button>
                    <button className="btn btn-sm btn-ghost" onClick={() => ctrl.goHome()}>
                      처음 위치로
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>작품을 누르면 크게 볼 수 있어요.</p>
                  <button className="btn btn-sm" onClick={() => ctrl.goHome()}>
                    처음 위치로
                  </button>
                </>
              )}
            </div>
          )}

          <div className={styles.toolbar}>
            {!tour.atHome && (
              <button className={styles.toolBtn} onClick={() => ctrl.goHome()} title="처음 위치로">
                ⌂ <span>처음으로</span>
              </button>
            )}
            {!isDesktop && (
              <button
                className={`${styles.toolBtn} ${touch3d ? styles.toolBtnOn : ""}`}
                onClick={() => setTouch3d((v) => !v)}
                aria-pressed={touch3d}
                title="켜면 손가락으로 자유롭게 둘러보고 이동해요"
              >
                <span className={styles.dot} aria-hidden />
                3D 조작
              </button>
            )}
            {isDesktop && <span className={styles.help}>W A S D 이동 · Q E 높이 · 드래그 회전 · 휠 앞뒤</span>}
            {!isDesktop &&
              (touch3d ? (
                <span className={styles.touchHelp}>한 손가락 둘러보기 · 두 손가락 벌리기 앞뒤 · 두 손가락 끌기 좌우·높이</span>
              ) : (
                <span className={styles.help}>작품을 누르거나 좌우로 밀어 보세요</span>
              ))}
          </div>
        </>
      )}

      {viewer !== null && (
        <ArtistNoteViewer artist={artist} artworks={ARTWORKS} index={viewer} onClose={() => setViewer(null)} onIndex={setViewer} />
      )}
    </div>
  );
}

/** 전시실 패널 숨김 상태 (패널별, 이 브라우저에 기억) */
type PanelKey = "finale" | "debug";
const PANELS_KEY = "atelier.gallery.panels";
function usePanelHidden() {
  const [hidden, set] = useState<Partial<Record<PanelKey, boolean>>>({});
  useEffect(() => {
    try {
      set(JSON.parse(window.localStorage.getItem(PANELS_KEY) ?? "{}"));
    } catch {
      /* 무시 */
    }
  }, []);
  const setHidden = useCallback((k: PanelKey, v: boolean) => {
    set((cur) => {
      const next = { ...cur, [k]: v };
      window.localStorage.setItem(PANELS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  return [hidden, setHidden] as const;
}

/** 강사 전용 디버그 패널 (관리자 › 렌더링 › 전시실 › 관람 › 디버그 패널 표시). 방문자에게는 보이지 않는다 */
function DebugPanel({ revealed, periodMs, onGrid, onHide }: { revealed: boolean; periodMs: number; onGrid: (v: boolean) => void; onHide: () => void }) {
  // 남은 기억 시간: 패널이 보일 때만 1초마다 다시 읽는다 (localStorage, 네트워크 없음)
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = revealRemaining(periodMs, now);
  return (
    <div className={styles.debug} role="group" aria-label="디버그 (강사 전용)">
      <div className={styles.panelHead}>
        <span className={styles.debugTitle}>DEBUG · 강사 전용</span>
        <button className={styles.panelHide} onClick={onHide} aria-label="디버그 패널 숨기기" title="숨기기">
          –
        </button>
      </div>
      <label className={styles.debugRow}>
        <input type="checkbox" checked={revealed} onChange={(e) => onGrid(e.target.checked)} />
        그리드 보기
      </label>
      <p className={styles.debugInfo}>
        모아보기 기억: {periodMs <= 0 ? "꺼짐" : left !== null ? `남은 시간 ${formatRemaining(left)}` : "기록 없음"}
      </p>
      <button className={styles.debugBtn} onClick={() => (forgetReveal(), setNow(Date.now()))} disabled={left === null}>
        모아보기 기록 지우기
      </button>
    </div>
  );
}

function Fallback({ message, onOpen, artworks }: { message: string | null; onOpen: (i: number) => void; artworks: Artwork[] }) {
  return (
    <div className={styles.fallback}>
      <div className={styles.fallbackHead}>
        <p className={styles.fallbackTitle} aria-hidden>손끝의 기록</p>
        <p>이 브라우저에서는 3D 전시실을 열 수 없어 이미지로 보여 드립니다.</p>
        {message && <p className={styles.fallbackErr}>{message}</p>}
      </div>
      <div className={styles.fallbackGrid}>
        {artworks.map((a, i) => (
          <button key={a.id} onClick={() => onOpen(i)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.image} alt={a.title} />
            <span>{a.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
