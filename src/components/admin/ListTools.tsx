"use client";
// 관리자 목록 공통 도구: 검색 · 칩 필터 · 선택 필터 · 정렬 · 결과 수 (주문 탭과 같은 모양)
// 목록은 이미 전부 읽혀 있으므로(클래스·키트·작품 — 수십~수백 건) 계산은 브라우저에서 한다.

import type { ReactNode } from "react";
import styles from "./admin.module.css";

export const norm = (s: string) => s.normalize("NFC").toLowerCase();

/** 공백으로 나눈 단어가 모두 들어 있으면 true */
export function matchAll(q: string, ...fields: (string | undefined | null)[]): boolean {
  const tokens = norm(q).split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const hay = norm(fields.filter(Boolean).join(" "));
  return tokens.every((t) => hay.includes(t));
}

export interface ChipGroup<T extends string> {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}

export function Chips<T extends string>({ g }: { g: ChipGroup<T> }) {
  return (
    <div className={styles.chips} role="group" aria-label={g.label}>
      {g.options.map(([v, label]) => (
        <button key={v} type="button" className={`${styles.chip} ${g.value === v ? styles.chipOn : ""}`} aria-pressed={g.value === v} onClick={() => g.onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function ListTools({
  q,
  onQ,
  placeholder,
  children,
  sort,
  sorts,
  onSort,
  shown,
  total,
  onReset,
}: {
  q: string;
  onQ: (v: string) => void;
  placeholder: string;
  /** 칩·선택 필터 */
  children?: ReactNode;
  sort: string;
  sorts: [string, string][];
  onSort: (v: string) => void;
  shown: number;
  total: number;
  /** 필터가 걸려 있을 때만 */
  onReset?: () => void;
}) {
  return (
    <div className={styles.orderFilters} role="search">
      <div className={styles.filterRow}>
        <input className={`input ${styles.filterSearch}`} type="search" value={q} onChange={(e) => onQ(e.target.value)} placeholder={placeholder} aria-label="검색" />
        {children}
        <label className={styles.filterField}>
          <span>정렬</span>
          <select className="select" value={sort} onChange={(e) => onSort(e.target.value)}>
            {sorts.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={styles.filterRow}>
        <span className={styles.muted} role="status">
          <strong style={{ color: "var(--ink)" }}>{shown.toLocaleString("ko-KR")}건</strong>
          {shown !== total && <> / 전체 {total.toLocaleString("ko-KR")}건</>}
        </span>
        {onReset && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={onReset}>
            필터 초기화
          </button>
        )}
      </div>
    </div>
  );
}
