"use client";

import { useMemo, useState } from "react";
import { classifySource, GROUPS, type SourceGroup } from "@/lib/analytics/sources";
import type { GaDashboard } from "@/lib/analytics/types";
import { delta, fmt, pct } from "./labels";
import styles from "./dashboard.module.css";

interface Leaf {
  name: string;
  sessions: number;
  prev: number;
  purchase: number;
  inquiry: number;
  raw: Set<string>;
}

interface Group extends Omit<Leaf, "name" | "raw"> {
  key: SourceGroup;
  label: string;
  hint: string;
  children: Leaf[];
}

/**
 * 유입 경로 2단계 — 그룹(검색 · SNS · 블로그·카페 · 메신저 · 직접 · 기타) → 서비스(네이버 · 인스타그램 …).
 * 그룹을 누르면 펼쳐진다. 「로그인·결제 복귀」는 새 유입이 아니라 비율 계산에서 빼고 맨 아래에 따로.
 */
export default function Sources({ data }: { data: GaDashboard }) {
  const [open, setOpen] = useState<SourceGroup | null>("search");

  const { groups, total } = useMemo(() => {
    const leaves = new Map<string, Leaf & { group: SourceGroup }>();
    const get = (source: string, medium: string) => {
      const info = classifySource(source, medium);
      const k = `${info.group}:${info.name}`;
      let l = leaves.get(k);
      if (!l) {
        l = { group: info.group, name: info.name, sessions: 0, prev: 0, purchase: 0, inquiry: 0, raw: new Set() };
        leaves.set(k, l);
      }
      l.raw.add(medium && medium !== "(none)" ? `${source} / ${medium}` : source);
      return l;
    };
    for (const s of data.sources) {
      const l = get(s.source, s.medium);
      l.sessions += s.sessions;
      l.prev += s.prevSessions;
    }
    for (const e of data.eventsBySource) {
      const l = get(e.source, e.medium);
      if (e.name === "purchase") l.purchase += e.count;
      if (e.name === "inquiry_click") l.inquiry += e.count;
    }
    const groups: Group[] = GROUPS.map((g) => {
      const children = [...leaves.values()].filter((l) => l.group === g.key && (l.sessions || l.prev)).sort((a, b) => b.sessions - a.sessions);
      const sum = (k: "sessions" | "prev" | "purchase" | "inquiry") => children.reduce((a, c) => a + c[k], 0);
      return { ...g, children, sessions: sum("sessions"), prev: sum("prev"), purchase: sum("purchase"), inquiry: sum("inquiry") };
    }).filter((g) => g.sessions || g.prev);
    const total = groups.filter((g) => g.key !== "internal").reduce((a, g) => a + g.sessions, 0);
    return { groups, total };
  }, [data]);

  if (!groups.length) return <p className={styles.empty}>아직 유입 데이터가 없어요.</p>;

  return (
    <div className={styles.sources}>
      <div className={styles.srcHead} aria-hidden>
        <span>경로</span>
        <span>방문(세션)</span>
        <span>앞 기간 대비</span>
        <span>결제 · 문의</span>
      </div>
      {groups.map((g) => {
        const isOpen = open === g.key;
        const share = g.key === "internal" || !total ? null : g.sessions / total;
        return (
          <div key={g.key} className={`${styles.srcGroup} ${isOpen ? styles.srcOpen : ""} ${g.key === "internal" ? styles.srcMuted : ""}`}>
            <button
              type="button"
              className={styles.srcRow}
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : g.key)}
              title={g.hint}
            >
              <span className={styles.srcName}>
                <span className={styles.chev} aria-hidden>
                  ›
                </span>
                {g.label}
                {share !== null && <em>{pct(share, 0)}</em>}
              </span>
              <span className={styles.srcNum}>{fmt(g.sessions)}</span>
              <Delta cur={g.sessions} prev={g.prev} />
              <span className={styles.srcConv}>
                {g.purchase || g.inquiry ? `${fmt(g.purchase)} · ${fmt(g.inquiry)}` : "–"}
              </span>
              {share !== null && (
                <span className={styles.srcBar} aria-hidden>
                  <span style={{ width: `${share * 100}%` }} />
                </span>
              )}
            </button>
            <div className={styles.srcBody}>
              <div>
                <p className={styles.srcHint}>{g.hint}</p>
                {g.children.map((c) => {
                  const inGroup = g.sessions ? c.sessions / g.sessions : 0;
                  return (
                    <div key={c.name} className={styles.srcChild} title={[...c.raw].join("\n")}>
                      <span className={styles.srcName}>
                        {c.name}
                        <em>{pct(inGroup, 0)}</em>
                      </span>
                      <span className={styles.srcNum}>{fmt(c.sessions)}</span>
                      <Delta cur={c.sessions} prev={c.prev} />
                      <span className={styles.srcConv}>{c.purchase || c.inquiry ? `${fmt(c.purchase)} · ${fmt(c.inquiry)}` : "–"}</span>
                      <span className={styles.srcBar} aria-hidden>
                        <span style={{ width: `${inGroup * 100}%` }} />
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Delta({ cur, prev, kind = "count", invert = false }: { cur: number; prev: number; kind?: "count" | "rate"; invert?: boolean }) {
  const d = delta(cur, prev, kind);
  const good = d.dir === "flat" ? "" : (d.dir === "up") !== invert ? styles.good : styles.bad;
  return (
    <span className={`${styles.delta} ${good}`}>
      {d.dir === "up" ? "▲ " : d.dir === "down" ? "▼ " : ""}
      {d.text}
    </span>
  );
}
