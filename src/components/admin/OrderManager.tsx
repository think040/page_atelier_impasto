"use client";
// 관리자 › 주문: 검색 · 필터 · 정렬 · 클래스별(오프라인은 회차별) 묶어보기 · CSV 내려받기 · 환불
// 주문 전체를 탭을 열 때 한 번 읽고(adminRepo.loadOrders), 이후 계산은 모두 브라우저에서 한다.

import { useDeferredValue, useMemo, useState } from "react";
import { adminApi, useAdminCourses, useAdminKits, useAdminOrders } from "@/data/adminRepo";
import { resetDb } from "@/data/db";
import { authMode } from "@/data/session";
import type { Course, Kit, Lesson, Order } from "@/data/types";
import { won } from "@/lib/format";
import styles from "./admin.module.css";

type Status = Order["status"];
type Sort = "new" | "old" | "amountDesc" | "amountAsc" | "buyer";
type View = "list" | "group";

const STATUSES: Status[] = ["paid", "ready", "failed", "canceled"];
const STATUS_TEXT: Record<Status, string> = { paid: "결제 완료", ready: "결제 대기", failed: "실패", canceled: "취소·환불" };
const SORTS: [Sort, string][] = [
  ["new", "최신순"],
  ["old", "오래된순"],
  ["amountDesc", "금액 높은순"],
  ["amountAsc", "금액 낮은순"],
  ["buyer", "주문자순"],
];
/** 표에 한 번에 그리는 주문 수 (필터 결과가 많을 때) */
const PAGE = 200;
/** 회차 필터 특수 값 */
const FULL = "__full"; // 오프라인 클래스를 회차 없이(전체 과정) 신청한 주문

// ── 주문 항목 한 줄 (현재 카탈로그 + 주문 시점 스냅샷) ──
interface Line {
  kind: "course" | "kit";
  id: string;
  /** 필터 값 `course:<id>` / `kit:<id>` */
  key: string;
  name: string;
  offline: boolean;
  qty: number;
  unitPrice: number;
  scheduleId?: string;
  /** 오프라인 회차 표시 (회차 없으면 「전체 과정」) */
  scheduleLabel?: string;
}

interface Catalog {
  courses: Map<string, Course>;
  kits: Map<string, Kit>;
  /** 레슨 id → 클래스·레슨 (오프라인 회차) */
  lessons: Map<string, { course: Course; lesson: Lesson; order: number }>;
}

const WD = ["일", "월", "화", "수", "목", "금", "토"];
function scheduleText(l: Lesson): string {
  const s = l.schedule;
  if (!s?.date) return l.title;
  const d = new Date(`${s.date}T00:00:00`);
  const day = Number.isNaN(d.getTime()) ? s.date : `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`;
  const time = s.start ? ` ${s.start}${s.end ? `–${s.end}` : ""}` : "";
  return `${l.title} · ${day}${time}${s.place ? ` · ${s.place}` : ""}`;
}

function buildCatalog(courses: Course[], kits: Kit[]): Catalog {
  const lessons: Catalog["lessons"] = new Map();
  for (const c of courses) {
    let n = 0;
    for (const sec of c.sections) for (const l of sec.lessons) lessons.set(l.id, { course: c, lesson: l, order: n++ });
  }
  return { courses: new Map(courses.map((c) => [c.id, c])), kits: new Map(kits.map((k) => [k.id, k])), lessons };
}

function toLine(i: Order["items"][number], cat: Catalog): Line {
  if (i.kind === "kit") {
    const k = cat.kits.get(i.id);
    return { kind: "kit", id: i.id, key: `kit:${i.id}`, name: k?.name ?? i.title ?? `(삭제된 키트) ${i.id}`, offline: false, qty: i.qty || 1, unitPrice: i.unitPrice ?? k?.price ?? 0 };
  }
  const c = cat.courses.get(i.id);
  const offline = c ? c.type === "offline" : Boolean(i.scheduleId);
  const les = i.scheduleId ? cat.lessons.get(i.scheduleId) : undefined;
  return {
    kind: "course",
    id: i.id,
    key: `course:${i.id}`,
    // 스냅샷 제목은 「클래스 (회차)」 형식 → 클래스가 남아 있으면 현재 제목을 쓴다
    name: c?.title ?? i.title ?? `(삭제된 클래스) ${i.id}`,
    offline,
    qty: 1,
    unitPrice: i.unitPrice ?? c?.price ?? 0,
    scheduleId: i.scheduleId,
    scheduleLabel: !offline ? undefined : !i.scheduleId ? "전체 과정 (회차 미선택)" : les ? scheduleText(les.lesson) : "삭제된 회차",
  };
}

/** 날짜(YYYY-MM-DD, 이 브라우저 시간대) */
const localDate = (iso: string) => new Date(iso).toLocaleDateString("sv-SE");
const nf = (s: string) => s.normalize("NFC").toLowerCase();

interface Filters {
  q: string;
  statuses: Status[];
  product: string; // "" | course:<id> | kit:<id>
  schedule: string; // "" | FULL | 레슨 id
  buyer: string; // "" | userId
  from: string;
  to: string;
  method: string;
  shipping: "" | "yes" | "no";
}
const EMPTY: Filters = { q: "", statuses: [], product: "", schedule: "", buyer: "", from: "", to: "", method: "", shipping: "" };

interface Row {
  o: Order;
  lines: Line[];
  /** 검색용 소문자 문자열 */
  hay: string;
}

export default function OrderManager({ initialBuyer = "" }: { initialBuyer?: string }) {
  const { list: orders, loading, error, reload } = useAdminOrders();
  const { list: courses } = useAdminCourses();
  const { list: kits } = useAdminKits();
  const live = authMode === "supabase";

  const [f, setF] = useState<Filters>(() => ({ ...EMPTY, buyer: initialBuyer }));
  const [sort, setSort] = useState<Sort>("new");
  const [view, setView] = useState<View>("list");
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const q = useDeferredValue(f.q);

  const set = (p: Partial<Filters>) => {
    setF((s) => ({ ...s, ...p }));
    setShown(PAGE);
  };

  const cat = useMemo(() => buildCatalog(courses, kits), [courses, kits]);

  const rows: Row[] = useMemo(
    () =>
      orders.map((o) => {
        const lines = o.items.map((i) => toLine(i, cat));
        const s = o.shipping;
        const hay = nf(
          [o.id, o.orderName, o.buyerName, o.method, ...lines.flatMap((l) => [l.name, l.scheduleLabel]), s?.name, s?.phone, s?.phone?.replace(/\D/g, ""), s?.address, s?.detail]
            .filter(Boolean)
            .join(" "),
        );
        return { o, lines, hay };
      }),
    [orders, cat],
  );

  // ── 선택지 (카탈로그 + 주문에만 남은 삭제된 상품) ──
  const productOptions = useMemo(() => {
    const seen = new Map<string, Line>();
    for (const r of rows) for (const l of r.lines) if (!seen.has(l.key)) seen.set(l.key, l);
    const opt = (key: string, label: string) => ({ key, label });
    const offline = courses.filter((c) => c.type === "offline").map((c) => opt(`course:${c.id}`, c.title));
    const online = courses.filter((c) => c.type === "online").map((c) => opt(`course:${c.id}`, c.title));
    const kitOpts = kits.map((k) => opt(`kit:${k.id}`, k.name));
    const known = new Set([...offline, ...online, ...kitOpts].map((o) => o.key));
    const gone = [...seen.values()].filter((l) => !known.has(l.key)).map((l) => opt(l.key, l.name));
    return { offline, online, kits: kitOpts, gone };
  }, [rows, courses, kits]);

  const selCourse = f.product.startsWith("course:") ? cat.courses.get(f.product.slice(7)) : undefined;
  const scheduleOptions = useMemo(() => {
    if (!f.product.startsWith("course:")) return null;
    const c = cat.courses.get(f.product.slice(7));
    const fromOrders = new Map<string, string>();
    for (const r of rows) for (const l of r.lines) if (l.key === f.product && l.scheduleId) fromOrders.set(l.scheduleId, l.scheduleLabel ?? l.scheduleId);
    if (c && c.type !== "offline" && fromOrders.size === 0) return null;
    const list: { id: string; label: string }[] = [];
    for (const sec of c?.sections ?? []) for (const l of sec.lessons) list.push({ id: l.id, label: scheduleText(l) });
    for (const [id, label] of fromOrders) if (!list.some((x) => x.id === id)) list.push({ id, label });
    return list;
  }, [f.product, cat, rows]);

  const methods = useMemo(() => [...new Set(orders.map((o) => o.method).filter((m): m is string => Boolean(m)))].sort(), [orders]);

  const buyerName = useMemo(() => {
    if (!f.buyer) return "";
    const o = orders.find((x) => x.userId === f.buyer);
    return o ? o.buyerName || "(이름 없음)" : orders.length ? "(주문 없음)" : "…";
  }, [f.buyer, orders]);

  // ── 필터 ──
  const lineHit = (l: Line) => {
    if (!f.product) return true;
    if (l.key !== f.product) return false;
    if (!f.schedule) return true;
    return f.schedule === FULL ? !l.scheduleId : l.scheduleId === f.schedule;
  };

  const filtered = useMemo(() => {
    const tokens = nf(q).split(/\s+/).filter(Boolean);
    const statuses = new Set(f.statuses);
    const out = rows.filter(({ o, lines, hay }) => {
      if (statuses.size && !statuses.has(o.status)) return false;
      if (f.buyer && o.userId !== f.buyer) return false;
      if (f.method && o.method !== f.method) return false;
      if (f.shipping) {
        const kit = lines.some((l) => l.kind === "kit");
        if ((f.shipping === "yes") !== kit) return false;
      }
      if (f.from || f.to) {
        const d = localDate(o.createdAt);
        if (f.from && d < f.from) return false;
        if (f.to && d > f.to) return false;
      }
      if (f.product && !lines.some(lineHit)) return false;
      for (const t of tokens) if (!hay.includes(t)) return false;
      return true;
    });
    const by: Record<Sort, (a: Row, b: Row) => number> = {
      new: (a, b) => b.o.createdAt.localeCompare(a.o.createdAt),
      old: (a, b) => a.o.createdAt.localeCompare(b.o.createdAt),
      amountDesc: (a, b) => b.o.amount - a.o.amount || b.o.createdAt.localeCompare(a.o.createdAt),
      amountAsc: (a, b) => a.o.amount - b.o.amount || b.o.createdAt.localeCompare(a.o.createdAt),
      buyer: (a, b) => (a.o.buyerName ?? "").localeCompare(b.o.buyerName ?? "", "ko") || b.o.createdAt.localeCompare(a.o.createdAt),
    };
    return out.sort(by[sort]);
    // lineHit 은 f 로만 바뀐다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, f, sort]);

  const summary = useMemo(() => {
    let paid = 0;
    let paidAmount = 0;
    let lineQty = 0;
    let lineRevenue = 0;
    for (const { o, lines } of filtered) {
      if (o.status !== "paid") continue;
      paid++;
      paidAmount += o.amount;
      if (f.product) for (const l of lines) if (lineHit(l)) (lineQty += l.qty), (lineRevenue += l.qty * l.unitPrice);
    }
    return { paid, paidAmount, lineQty, lineRevenue };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, f.product, f.schedule]);

  const activeCount =
    (f.q ? 1 : 0) + (f.statuses.length ? 1 : 0) + (f.product ? 1 : 0) + (f.buyer ? 1 : 0) + (f.from || f.to ? 1 : 0) + (f.method ? 1 : 0) + (f.shipping ? 1 : 0);

  // ── 동작 ──
  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  const refund = async (orderNo: string, amount: number) => {
    const reason = prompt(
      `${won(amount)} 을(를) 환불합니다. 토스 결제가 전액 취소되고, 수강 신청이 취소되며 키트 재고가 돌아옵니다.
환불 사유를 입력해 주세요.`,
      "고객 요청",
    );
    if (reason === null) return;
    setBusy(orderNo);
    setMsg("");
    const r = await adminApi.refundOrder(orderNo, reason);
    setBusy(null);
    setMsg(r.ok ? `${orderNo} 환불했어요` : r.error);
    if (r.ok) await reload();
  };

  /** 직접 환불: 토스는 건드리지 않고 주문만 정리 (관리자가 계좌이체 등으로 돌려준 경우) */
  const manualRefund = async (o: Order) => {
    const toss = Boolean(o.method) && live;
    const reason = prompt(
      `[직접 환불] ${won(o.amount)}
${toss ? "⚠ 이 주문은 토스로 결제됐어요. 직접 환불은 토스 결제를 취소하지 않습니다 — 카드 결제는 그대로 남아요. 토스로 돌려주려면 「환불」 버튼을 쓰세요.\n\n" : ""}수강생에게 직접(계좌이체·현금 등) 돌려준 뒤에 누르세요. 주문이 「취소·환불」로 바뀌고, 수강 신청이 취소되며 키트 재고가 돌아옵니다.
환불 사유 · 방법을 입력해 주세요.`,
      "계좌이체로 직접 환불",
    );
    if (reason === null) return;
    setBusy(o.id);
    setMsg("");
    const r = await adminApi.manualRefundOrder(o.id, reason);
    setBusy(null);
    setMsg(r.ok ? `${o.id} 직접 환불로 처리했어요` : r.error);
    if (r.ok) await reload();
  };

  const download = () => downloadCsv(filtered, f.product ? lineHit : null);

  const pick = (product: string, schedule = "") => {
    set({ product, schedule });
    setView("list");
  };

  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>주문</h2>
        <div className={styles.orderHeadBtns}>
          {live && (
            <button className="btn btn-sm btn-ghost" onClick={refresh} disabled={refreshing || loading}>
              {refreshing ? "불러오는 중…" : "새로고침"}
            </button>
          )}
          {!live && (
            <button className="btn btn-sm btn-ghost" onClick={() => confirm("샘플 데이터를 처음 상태로 되돌릴까요? (주문·작품·클래스 모두)") && resetDb()}>
              샘플 데이터 초기화
            </button>
          )}
        </div>
      </div>

      {/* ── 필터 ── */}
      <div className={styles.orderFilters} role="search">
        <div className={styles.filterRow}>
          <input
            className={`input ${styles.filterSearch}`}
            type="search"
            value={f.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="검색: 주문번호 · 주문자 · 상품명 · 회차 · 받는 분 · 연락처 · 주소"
            aria-label="주문 검색"
          />
          <div className={styles.chips} role="group" aria-label="상태">
            {STATUSES.map((s) => {
              const on = f.statuses.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  className={`${styles.chip} ${on ? styles.chipOn : ""}`}
                  aria-pressed={on}
                  onClick={() => set({ statuses: on ? f.statuses.filter((x) => x !== s) : [...f.statuses, s] })}
                >
                  {STATUS_TEXT[s]}
                </button>
              );
            })}
          </div>
        </div>
        <div className={styles.filterRow}>
          <label className={styles.filterField}>
            <span>상품</span>
            <select className="select" value={f.product} onChange={(e) => set({ product: e.target.value, schedule: "" })}>
              <option value="">전체</option>
              {productOptions.offline.length > 0 && (
                <optgroup label="오프라인 클래스">
                  {productOptions.offline.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              )}
              {productOptions.online.length > 0 && (
                <optgroup label="온라인 클래스">
                  {productOptions.online.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              )}
              {productOptions.kits.length > 0 && (
                <optgroup label="DIY 키트">
                  {productOptions.kits.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              )}
              {productOptions.gone.length > 0 && (
                <optgroup label="삭제된 상품">
                  {productOptions.gone.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          {scheduleOptions && (
            <label className={styles.filterField}>
              <span>회차</span>
              <select className="select" value={f.schedule} onChange={(e) => set({ schedule: e.target.value })}>
                <option value="">전체 회차</option>
                {scheduleOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
                <option value={FULL}>전체 과정 (회차 미선택)</option>
              </select>
            </label>
          )}
          <label className={styles.filterField}>
            <span>기간</span>
            <span className={styles.dateRange}>
              <input className="input" type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} aria-label="시작일" />
              ~
              <input className="input" type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} aria-label="종료일" />
            </span>
          </label>
          {methods.length > 0 && (
            <label className={styles.filterField}>
              <span>결제수단</span>
              <select className="select" value={f.method} onChange={(e) => set({ method: e.target.value })}>
                <option value="">전체</option>
                {methods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={styles.filterField}>
            <span>배송</span>
            <select className="select" value={f.shipping} onChange={(e) => set({ shipping: e.target.value as Filters["shipping"] })}>
              <option value="">전체</option>
              <option value="yes">키트 포함 (배송 필요)</option>
              <option value="no">배송 없음</option>
            </select>
          </label>
          <label className={styles.filterField}>
            <span>정렬</span>
            <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              {SORTS.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {(f.buyer || activeCount > 0) && (
          <div className={styles.filterRow}>
            {f.buyer && (
              <span className={styles.buyerChip}>
                주문자: <strong>{buyerName}</strong>
                <button type="button" onClick={() => set({ buyer: "" })} aria-label="주문자 필터 해제">
                  ✕
                </button>
              </span>
            )}
            {activeCount > 0 && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => set(EMPTY)}>
                필터 초기화
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── 요약 · 보기 · 내려받기 ── */}
      <div className={styles.orderBar}>
        <p className={styles.orderSummary} role="status">
          {loading ? (
            "불러오는 중…"
          ) : (
            <>
              <strong>{filtered.length.toLocaleString("ko-KR")}건</strong>
              {filtered.length !== orders.length && <> / 전체 {orders.length.toLocaleString("ko-KR")}건</>} · 결제 완료 {summary.paid}건 ·{" "}
              {won(summary.paidAmount)}
              {f.product && (
                <>
                  {" "}
                  · 선택 상품 결제 {summary.lineQty}개 · {won(summary.lineRevenue)}
                </>
              )}
            </>
          )}
        </p>
        <div className={styles.chips} role="group" aria-label="보기">
          <button type="button" className={`${styles.chip} ${view === "list" ? styles.chipOn : ""}`} aria-pressed={view === "list"} onClick={() => setView("list")}>
            주문 목록
          </button>
          <button type="button" className={`${styles.chip} ${view === "group" ? styles.chipOn : ""}`} aria-pressed={view === "group"} onClick={() => setView("group")}>
            클래스별 묶어보기
          </button>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={download}
          disabled={filtered.length === 0}
          title={`지금 필터 결과를 CSV(엑셀)로 저장 — 상품을 골랐으면 그 상품 줄만. 주문자 연락처·주소가 들어 있으니 보관에 주의하세요.`}
        >
          CSV 내려받기
        </button>
      </div>

      <div className={styles.statusBar}>
        {error && <span className={styles.errText}>{error}</span>}
        {msg && <span>{msg}</span>}
      </div>

      {!loading && orders.length === 0 ? (
        <p style={{ color: "var(--ink-2)" }}>아직 주문이 없어요.</p>
      ) : !loading && filtered.length === 0 ? (
        <p style={{ color: "var(--ink-2)" }}>조건에 맞는 주문이 없어요.</p>
      ) : view === "group" ? (
        <GroupView rows={filtered} lineHit={f.product ? lineHit : null} cat={cat} courses={courses} kits={kits} onPick={pick} />
      ) : (
        <>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>주문번호 · 일시</th>
                  <th>주문자</th>
                  <th>내역</th>
                  <th>배송지</th>
                  <th>금액</th>
                  <th>상태</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, shown).map(({ o, lines }) => (
                  <tr key={o.id}>
                    <td>
                      <small>{o.id}</small>
                      <br />
                      {new Date(o.createdAt).toLocaleString("ko-KR")}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={styles.linkBtn}
                        onClick={() => set({ buyer: f.buyer === o.userId ? "" : o.userId })}
                        title={f.buyer === o.userId ? "주문자 필터 해제" : "이 주문자의 주문만 보기"}
                      >
                        {o.buyerName || "(이름 없음)"}
                      </button>
                    </td>
                    <td>
                      <ul className={styles.lineList}>
                        {lines.map((l, i) => (
                          <li key={i} className={f.product && lineHit(l) ? styles.lineHit : undefined}>
                            {l.name}
                            {l.kind === "kit" && ` ×${l.qty}`}
                            {l.scheduleLabel && (
                              <>
                                <br />
                                <small>{l.scheduleLabel}</small>
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td>
                      {o.shipping ? (
                        <small>
                          {o.shipping.name} · {o.shipping.phone}
                          <br />({o.shipping.postcode}) {o.shipping.address} {o.shipping.detail}
                          {o.shipping.memo && (
                            <>
                              <br />
                              메모: {o.shipping.memo}
                            </>
                          )}
                        </small>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className={styles.num}>{won(o.amount)}</td>
                    <td>
                      <span className={`${styles.orderStatus} ${styles[`order_${o.status}`] ?? ""}`}>
                        {STATUS_TEXT[o.status]}
                        {!live && o.status === "paid" && "(목업)"}
                      </span>
                      {o.method && <small> · {o.method}</small>}
                      {o.status === "canceled" && o.refundMethod && (
                        <>
                          <br />
                          <span className={`${styles.refundTag} ${o.refundMethod === "manual" ? styles.refundManual : ""}`}>{o.refundMethod === "manual" ? "직접 환불" : "토스 환불"}</span>
                          {o.cancelReason && <small> {o.cancelReason}</small>}
                        </>
                      )}
                      {o.failureMessage && o.status !== "paid" && !o.refundMethod && (
                        <>
                          <br />
                          <small>{o.failureMessage}</small>
                        </>
                      )}
                    </td>
                    <td className={styles.actionsCell}>
                      {o.status === "paid" && (
                        <span className={styles.refundBtns}>
                          {(live ? Boolean(o.method) : true) && (
                            <button className="btn btn-sm btn-ghost" disabled={busy !== null} onClick={() => refund(o.id, o.amount)} title="토스 결제를 전액 취소하고 주문을 정리합니다">
                              {busy === o.id ? "처리 중…" : "환불"}
                            </button>
                          )}
                          <button className="btn btn-sm btn-ghost" disabled={busy !== null} onClick={() => manualRefund(o)} title="토스는 그대로 두고, 직접 돌려준 환불로 주문만 정리합니다">
                            직접 환불
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > shown && (
            <button type="button" className={`btn btn-sm btn-ghost ${styles.moreBtn}`} onClick={() => setShown((n) => n + PAGE)}>
              더 보기 ({shown.toLocaleString("ko-KR")} / {filtered.length.toLocaleString("ko-KR")})
            </button>
          )}
        </>
      )}
    </div>
  );
}

// ── 클래스별 묶어보기 ──
interface GroupRow {
  key: string;
  label: string;
  order: number;
  /** 필터 값: 회차 id | FULL | "" (온라인·키트) */
  schedule: string;
  orders: Set<string>;
  paid: number;
  revenue: number;
  others: number;
  capacity?: number;
}
interface Group {
  key: string;
  name: string;
  kind: "offline" | "online" | "kit" | "gone";
  order: number;
  rows: Map<string, GroupRow>;
}

function GroupView({
  rows,
  lineHit,
  cat,
  courses,
  kits,
  onPick,
}: {
  rows: Row[];
  lineHit: ((l: Line) => boolean) | null;
  cat: Catalog;
  courses: Course[];
  kits: Kit[];
  onPick: (product: string, schedule?: string) => void;
}) {
  const groups = useMemo(() => {
    const courseOrder = new Map(courses.map((c, i) => [c.id, i]));
    const kitOrder = new Map(kits.map((k, i) => [k.id, i]));
    const map = new Map<string, Group>();
    for (const { o, lines } of rows) {
      for (const l of lines) {
        if (lineHit && !lineHit(l)) continue;
        let g = map.get(l.key);
        if (!g) {
          const c = l.kind === "course" ? cat.courses.get(l.id) : undefined;
          const known = l.kind === "course" ? Boolean(c) : cat.kits.has(l.id);
          const kind: Group["kind"] = !known ? "gone" : l.kind === "kit" ? "kit" : l.offline ? "offline" : "online";
          g = { key: l.key, name: l.name, kind, order: (l.kind === "kit" ? kitOrder.get(l.id) : courseOrder.get(l.id)) ?? 1e6, rows: new Map() };
          map.set(l.key, g);
        }
        const rk = l.offline ? (l.scheduleId ?? FULL) : "";
        let r = g.rows.get(rk);
        if (!r) {
          const les = l.scheduleId ? cat.lessons.get(l.scheduleId) : undefined;
          const c = cat.courses.get(l.id);
          r = {
            key: rk,
            label: l.offline ? (l.scheduleLabel ?? "") : "",
            order: rk === FULL ? 1e6 : (les?.order ?? 1e6 + 1),
            schedule: rk,
            orders: new Set(),
            paid: 0,
            revenue: 0,
            others: 0,
            capacity: les && c?.capacity ? c.capacity : undefined,
          };
          g.rows.set(rk, r);
        }
        r.orders.add(o.id);
        if (o.status === "paid") {
          r.paid += l.qty;
          r.revenue += l.qty * l.unitPrice;
        } else r.others += 1;
      }
    }
    const rank: Record<Group["kind"], number> = { offline: 0, online: 1, kit: 2, gone: 3 };
    return [...map.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || a.order - b.order);
  }, [rows, lineHit, cat, courses, kits]);

  const KIND: Record<Group["kind"], string> = { offline: "오프라인", online: "온라인", kit: "DIY 키트", gone: "삭제됨" };

  return (
    <div className={styles.tableScroll}>
      <table className={`${styles.table} ${styles.groupTable}`}>
        <thead>
          <tr>
            <th>상품 · 회차</th>
            <th className={styles.num}>주문</th>
            <th className={styles.num}>결제 완료</th>
            <th className={styles.num}>대기·실패·취소</th>
            <th className={styles.num}>매출</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const rs = [...g.rows.values()].sort((a, b) => a.order - b.order);
            const total = rs.reduce(
              (t, r) => {
                r.orders.forEach((id) => t.orders.add(id));
                return { orders: t.orders, paid: t.paid + r.paid, revenue: t.revenue + r.revenue, others: t.others + r.others };
              },
              { orders: new Set<string>(), paid: 0, revenue: 0, others: 0 },
            );
            const unit = g.kind === "kit" ? "개" : "명";
            return [
              <tr key={g.key} className={styles.groupHead}>
                <td>
                  <span className={styles.kindTag}>{KIND[g.kind]}</span>{" "}
                  <button type="button" className={styles.linkBtn} onClick={() => onPick(g.key)} title="이 상품의 주문 목록 보기">
                    <strong>{g.name}</strong>
                  </button>
                </td>
                <td className={styles.num}>{total.orders.size}</td>
                <td className={styles.num}>
                  {total.paid}
                  {unit}
                </td>
                <td className={styles.num}>{total.others || "-"}</td>
                <td className={styles.num}>{won(total.revenue)}</td>
              </tr>,
              ...(g.kind === "offline" || rs.some((r) => r.key)
                ? rs.map((r) => (
                    <tr key={`${g.key}/${r.key}`} className={styles.groupSub}>
                      <td>
                        <button type="button" className={styles.linkBtn} onClick={() => onPick(g.key, r.schedule)} title="이 회차의 주문 목록 보기">
                          {r.label || "-"}
                        </button>
                      </td>
                      <td className={styles.num}>{r.orders.size}</td>
                      <td className={styles.num}>
                        {r.paid}명{r.capacity ? <small> / 정원 {r.capacity}</small> : null}
                      </td>
                      <td className={styles.num}>{r.others || "-"}</td>
                      <td className={styles.num}>{won(r.revenue)}</td>
                    </tr>
                  ))
                : []),
            ];
          })}
        </tbody>
      </table>
      <p className={styles.muted} style={{ marginTop: 8 }}>
        지금 필터 결과 기준입니다. 매출은 결제 완료 주문의 상품 금액(주문 당시 가격)이며 배송비는 빠집니다. 이름을 누르면 그 상품·회차의 주문 목록으로 이동합니다.
      </p>
    </div>
  );
}

// ── CSV ──
const STATUS_CSV = STATUS_TEXT;

/** 엑셀이 수식으로 읽지 않게 (CSV 수식 주입 방지) + 따옴표 처리 */
function cell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(rows: Row[], lineHit: ((l: Line) => boolean) | null) {
  const head = [
    "주문번호",
    "주문일시",
    "주문자",
    "상태",
    "결제수단",
    "주문 금액",
    "상품 종류",
    "상품명",
    "회차",
    "수량",
    "단가",
    "상품 금액",
    "받는 분",
    "연락처",
    "우편번호",
    "주소",
    "상세 주소",
    "배송 메모",
    "환불 방식",
    "환불 사유",
  ];
  const out = [head.join(",")];
  for (const { o, lines } of rows) {
    const s = o.shipping;
    for (const l of lines) {
      if (lineHit && !lineHit(l)) continue;
      out.push(
        [
          o.id,
          new Date(o.createdAt).toLocaleString("sv-SE"),
          o.buyerName ?? "",
          STATUS_CSV[o.status],
          o.method ?? "",
          o.amount,
          l.kind === "kit" ? "DIY 키트" : l.offline ? "오프라인 클래스" : "온라인 클래스",
          l.name,
          l.scheduleLabel ?? "",
          l.qty,
          l.unitPrice,
          l.qty * l.unitPrice,
          s?.name,
          s?.phone,
          s?.postcode,
          s?.address,
          s?.detail,
          s?.memo,
          o.refundMethod === "manual" ? "직접 환불" : o.refundMethod === "toss" ? "토스 환불" : "",
          o.cancelReason ?? "",
        ]
          .map(cell)
          .join(","),
      );
    }
  }
  // BOM: 엑셀이 한글을 UTF-8 로 읽게
  const blob = new Blob(["﻿" + out.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = new Date().toLocaleString("sv-SE").replace(/[-: ]/g, "").slice(0, 12);
  a.href = url;
  a.download = `orders-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
