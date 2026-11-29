"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TourController, type TourState } from "@/gpu/controllers/tour";
import type { Artwork } from "@/scene/artworks";
import { useArtworks } from "@/scene/useArtworks";
import { useSiteSettings } from "@/scene/useSiteSettings";
import { useSceneEngine, type ControllerFactory } from "./useSceneEngine";
import ArtistNoteViewer from "./ArtistNoteViewer";
import FpsBadge from "./FpsBadge";
import Loader from "./Loader";
import styles from "./gallery.module.css";


export default function GalleryView() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tour, setTour] = useState<TourState | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [isDesktop, setIsDesktop] = useState(false);
  const ARTWORKS = useArtworks();
  const N = ARTWORKS.length;
  const gs = useSiteSettings().gallery;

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
      setTour(c.getState());
      const detach = c.attach(canvasRef.current!);
      return { controller: c, cleanup: detach };
    },
    [],
  );

  const h = useSceneEngine("gallery", canvasRef, make);
  const ctrl = h.controller;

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

      {gs.render.showFps && h.status === "ready" && <FpsBadge stats={h.stats} className={styles.fps} />}
      {h.status === "loading" && <Loader ratio={h.progress.ratio} label={h.progress.label} dark />}
      {h.status === "error" && <Fallback message={h.error} onOpen={setViewer} artworks={ARTWORKS} />}

      {h.status === "ready" && tour && ctrl && (
        <>
          <div className={styles.topBar}>
            <div>
              <p className={styles.kicker}>EXHIBITION · 2025–2026</p>
              <h1 className={styles.title}>손끝의 기록</h1>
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
              <button className="btn" onClick={() => ctrl.goTo(0)}>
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

          {tour.revealed && !tour.moving && (
            <div className={styles.finale}>
              {!tour.atGrid ? (
                <>
                  <p>9점을 모두 보셨어요. 복도 끝 벽에 작품이 모였습니다.</p>
                  <div className={styles.finaleBtns}>
                    <button className="btn btn-sm" onClick={() => ctrl.goGrid()}>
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
            {isDesktop && <span className={styles.help}>W A S D 이동 · Q E 높이 · 드래그 회전 · 휠 앞뒤</span>}
            {!isDesktop && <span className={styles.help}>작품을 누르거나 좌우로 밀어 보세요</span>}
          </div>
        </>
      )}

      {viewer !== null && (
        <ArtistNoteViewer artworks={ARTWORKS} index={viewer} onClose={() => setViewer(null)} onIndex={setViewer} />
      )}
    </div>
  );
}

function Fallback({ message, onOpen, artworks }: { message: string | null; onOpen: (i: number) => void; artworks: Artwork[] }) {
  return (
    <div className={styles.fallback}>
      <div className={styles.fallbackHead}>
        <h1>손끝의 기록</h1>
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
