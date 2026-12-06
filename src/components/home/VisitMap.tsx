"use client";

import { useEffect, useRef, useState } from "react";
import { kakaoMapKey } from "@/lib/env/public";
import styles from "./visitMap.module.css";

/**
 * 「오시는 길」 지도 — 카카오맵 (JavaScript 키: NEXT_PUBLIC_KAKAO_MAP_KEY).
 * 가상 업체라 실제 건물이 아니라 성수역 근처에 「샘플 위치」 핀을 둔다.
 * 지도 스크립트는 섹션에 가까워질 때만 받는다. 키가 없거나 불러오지 못하면 링크만 보인다.
 * 지도는 휠로 확대되지 않게(페이지 스크롤을 빼앗지 않게) 하고, 확대·이동은 버튼과 드래그로.
 */
export const VISIT = {
  name: "로그아웃 아틀리에 (샘플 위치)",
  // 성수역(2호선) 근처
  lat: 37.5446,
  lng: 127.0559,
};

const linkName = encodeURIComponent(VISIT.name);
export const KAKAO_LINKS = {
  view: `https://map.kakao.com/link/map/${linkName},${VISIT.lat},${VISIT.lng}`,
  route: `https://map.kakao.com/link/to/${linkName},${VISIT.lat},${VISIT.lng}`,
};

type KakaoMaps = {
  load: (cb: () => void) => void;
  LatLng: new (lat: number, lng: number) => unknown;
  Map: new (el: HTMLElement, opts: { center: unknown; level: number }) => {
    setZoomable: (on: boolean) => void;
    addControl: (c: unknown, pos: unknown) => void;
    relayout: () => void;
    setCenter: (c: unknown) => void;
  };
  CustomOverlay: new (opts: { position: unknown; content: HTMLElement; yAnchor: number; map: unknown }) => unknown;
  ZoomControl: new () => unknown;
  ControlPosition: { RIGHT: unknown };
};
type KakaoWindow = Window & { kakao?: { maps: KakaoMaps } };

let sdk: Promise<KakaoMaps> | null = null;
function loadSdk(key: string): Promise<KakaoMaps> {
  sdk ??= new Promise<KakaoMaps>((resolve, reject) => {
    const w = window as KakaoWindow;
    const done = () => w.kakao!.maps.load(() => resolve(w.kakao!.maps));
    if (w.kakao?.maps) return done();
    const s = document.createElement("script");
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false`;
    s.async = true;
    s.onload = () => (w.kakao?.maps ? done() : reject(new Error("카카오맵 SDK 가 없습니다")));
    s.onerror = () => reject(new Error("카카오맵 SDK 를 불러오지 못했습니다"));
    document.head.appendChild(s);
  }).catch((e) => {
    sdk = null;
    throw e;
  });
  return sdk;
}

export default function VisitMap() {
  const boxRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "ready" | "fail">(kakaoMapKey ? "idle" : "fail");

  useEffect(() => {
    const box = boxRef.current;
    if (!box || !kakaoMapKey) return;
    let alive = true;
    let ro: ResizeObserver | null = null;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        loadSdk(kakaoMapKey)
          .then((maps) => {
            if (!alive) return;
            const center = new maps.LatLng(VISIT.lat, VISIT.lng);
            const map = new maps.Map(box, { center, level: 4 });
            map.setZoomable(false);
            map.addControl(new maps.ZoomControl(), maps.ControlPosition.RIGHT);
            const pin = document.createElement("div");
            pin.className = styles.pin;
            pin.innerHTML = `<span>로그아웃 아틀리에</span><em>샘플 위치</em>`;
            new maps.CustomOverlay({ position: center, content: pin, yAnchor: 1, map });
            ro = new ResizeObserver(() => {
              map.relayout();
              map.setCenter(center);
            });
            ro.observe(box);
            setState("ready");
          })
          .catch((e) => {
            console.warn("[오시는 길] 카카오맵을 불러오지 못해 링크만 보여 줍니다:", e);
            if (alive) setState("fail");
          });
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(box);
    return () => {
      alive = false;
      io.disconnect();
      ro?.disconnect();
    };
  }, []);

  return (
    <div className={styles.wrap}>
      <div ref={boxRef} className={styles.map} data-state={state} role="region" aria-label="지도: 성수역 근처 (샘플 위치)">
        {state !== "ready" && (
          <div className={styles.placeholder} aria-hidden>
            <span className={styles.phPin} />
            <p>성수역 근처 · 샘플 위치</p>
          </div>
        )}
      </div>
      <div className={styles.links}>
        <a href={KAKAO_LINKS.view} target="_blank" rel="noopener noreferrer" className="link-line">
          카카오맵에서 보기 ↗
        </a>
        <a href={KAKAO_LINKS.route} target="_blank" rel="noopener noreferrer" className="link-line">
          길찾기 ↗
        </a>
      </div>
    </div>
  );
}
