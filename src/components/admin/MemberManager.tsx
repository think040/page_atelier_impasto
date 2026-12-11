"use client";
// 관리자 › 회원관리: 통계 · 목록(검색·필터·정렬) · 회원 상세(연락처·결제·수강·활동) · 수강권 부여/회수 · 회원 삭제
// 회원·활동 수는 서버(service role)가, 주문은 주문 탭과 같은 목록(강사 RLS)을 브라우저에서 한 번 읽고 계산은 브라우저에서 한다.

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { adminApi, useAdminCourses, useAdminKits, useAdminMembers, useAdminOrders, type MemberRow } from "@/data/adminRepo";
import { authMode, useSession } from "@/data/session";
import type { CartItem, Course, Enrollment, Order } from "@/data/types";
import { courseEnded, dateDots, expiryOf, todayKst } from "@/lib/courseStatus";
import { won } from "@/lib/format";
import { Chips, ListTools, matchAll } from "./ListTools";
import styles from "./admin.module.css";

type Period = "all" | "30" | "7";
type Kind = "all" | "paying" | "free" | "active" | "expired" | "instructor";
type Sort = "seen" | "joined" | "paid" | "name";
const SORTS: [Sort, string][] = [
  ["seen", "최근 접속순"],
  ["joined", "최근 가입순"],
  ["paid", "결제액 높은순"],
  ["name", "이름순"],
];
const PAGE = 100;
const DAY = 86_400_000;

/** 회원 한 명의 계산값 */
interface Derived {
  m: MemberRow;
  orders: Order[];
  paidOrders: Order[];
  paidTotal: number;
  classOrders: number;
  kitOrders: number;
  /** 가장 최근 배송지 (연락처·주소) */
  ship: Order["shipping"];
  active: Enrollment[];
  expired: Enrollment[];
  /** 최근 활동 시각 (접속 · 로그인 · 주문 중 가장 늦은 것) */
  lastActive: string | null;
}

const latest = (...xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x).sort().at(-1) ?? null;
const fmtDate = (iso: string | null) => (iso ? dateDots(iso) : "-");
const fmtDateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : "-");
function ago(iso: string | null, now: number): string {
  if (!iso) return "기록 없음";
  const d = Math.floor((now - new Date(iso).getTime()) / DAY);
  return d <= 0 ? "오늘" : d === 1 ? "어제" : d < 30 ? `${d}일 전` : dateDots(iso);
}

export default function MemberManager({ onShowOrders }: { onShowOrders: (userId: string) => void }) {
  const { user } = useSession();
  const members = useAdminMembers();
  const { list: orders, loading: ordersLoading, reload: reloadOrders } = useAdminOrders();
  const { list: courses } = useAdminCourses();
  const { list: kits } = useAdminKits();
  const live = authMode === "supabase";
  const [now] = useState(() => Date.now());

  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [period, setPeriod] = useState<Period>("30");
  const [sort, setSort] = useState<Sort>("seen");
  const [shownN, setShownN] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const dq = useDeferredValue(q);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const rows: Derived[] = useMemo(() => {
    const byUser = new Map<string, Order[]>();
    for (const o of orders) if (o.userId) byUser.set(o.userId, [...(byUser.get(o.userId) ?? []), o]);
    const today = todayKst(now);
    return members.list.map((m) => {
      const os = (byUser.get(m.id) ?? []).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const paid = os.filter((o) => o.status === "paid");
      const isDone = (e: Enrollment) => {
        if (expiryOf(e.expiresAt, now).expired) return true;
        const c = courseMap.get(e.courseId);
        return !!c && courseEnded(c, today);
      };
      return {
        m,
        orders: os,
        paidOrders: paid,
        paidTotal: paid.reduce((n, o) => n + o.amount, 0),
        classOrders: paid.filter((o) => o.items.some((i) => i.kind === "course")).length,
        kitOrders: paid.filter((o) => o.items.some((i) => i.kind === "kit")).length,
        ship: os.find((o) => o.shipping)?.shipping ?? null,
        active: m.enrollments.filter((e) => !isDone(e)),
        expired: m.enrollments.filter(isDone),
        lastActive: latest(m.lastSeenAt, m.lastSignInAt, os[0]?.createdAt),
      };
    });
  }, [members.list, orders, courseMap, now]);

  // ── 통계 (강사 제외) ──
  const stats = useMemo(() => {
    /** 주문 당시 단가(없으면 지금 가격 — 주문 탭과 같은 규칙) */
    const line = (i: CartItem) => (i.unitPrice ?? (i.kind === "kit" ? kits.find((k) => k.id === i.id)?.price : courseMap.get(i.id)?.price) ?? 0) * (i.qty || 1);
    const since = period === "all" ? 0 : now - Number(period) * DAY;
    const students = rows.filter((r) => r.m.role !== "instructor");
    const inPeriod = (iso: string | null | undefined) => !!iso && new Date(iso).getTime() >= since;
    const paidInPeriod = orders.filter((o) => o.status === "paid" && inPeriod(o.createdAt));
    const payers = new Set(paidInPeriod.map((o) => o.userId).filter(Boolean));
    const revenue = paidInPeriod.reduce((n, o) => n + o.amount, 0);
    const refunded = orders.filter((o) => o.status === "canceled" && o.refundMethod && inPeriod(o.canceledAt ?? o.createdAt));
    return {
      total: students.length,
      joined: students.filter((r) => inPeriod(r.m.createdAt)).length,
      seen: students.filter((r) => inPeriod(r.lastActive)).length,
      payers: payers.size,
      revenue,
      perPayer: payers.size ? Math.round(revenue / payers.size) : 0,
      classRevenue: paidInPeriod.reduce((n, o) => n + o.items.filter((i) => i.kind === "course").reduce((s, i) => s + line(i), 0), 0),
      kitRevenue: paidInPeriod.reduce((n, o) => n + o.items.filter((i) => i.kind === "kit").reduce((s, i) => s + line(i), 0), 0),
      refunds: refunded.length,
      manualRefunds: refunded.filter((o) => o.refundMethod === "manual").length,
      learning: students.filter((r) => r.active.length > 0).length,
      expired: students.filter((r) => r.expired.length > 0).length,
    };
  }, [rows, orders, period, now, kits, courseMap]);

  const shown = useMemo(() => {
    const out = rows.filter((r) => {
      if (kind === "paying" && !r.paidOrders.length) return false;
      if (kind === "free" && r.paidOrders.length) return false;
      if (kind === "active" && !r.active.length) return false;
      if (kind === "expired" && !r.expired.length) return false;
      if (kind === "instructor" && r.m.role !== "instructor") return false;
      return matchAll(dq, r.m.name, r.m.id, r.ship?.name, r.ship?.phone, r.ship?.phone?.replace(/\D/g, ""), r.ship?.address, r.ship?.detail, ...r.orders.map((o) => o.id));
    });
    const by: Record<Sort, (a: Derived, b: Derived) => number> = {
      seen: (a, b) => (b.lastActive ?? "").localeCompare(a.lastActive ?? ""),
      joined: (a, b) => b.m.createdAt.localeCompare(a.m.createdAt),
      paid: (a, b) => b.paidTotal - a.paidTotal,
      name: (a, b) => a.m.name.localeCompare(b.m.name, "ko"),
    };
    return out.sort(by[sort]);
  }, [rows, dq, kind, sort]);
  const filtered = q || kind !== "all";
  const opened = open ? rows.find((r) => r.m.id === open) : undefined;

  const reloadAll = async () => {
    await Promise.all([members.reload(), reloadOrders()]);
  };

  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>회원관리</h2>
        {live && (
          <button className="btn btn-sm btn-ghost" onClick={reloadAll} disabled={members.loading}>
            새로고침
          </button>
        )}
      </div>

      {/* ── 통계 ── */}
      <div className={styles.statHead}>
        <Chips g={{ label: "기간", value: period, onChange: setPeriod, options: [["7", "최근 7일"], ["30", "최근 30일"], ["all", "전체 기간"]] }} />
        <small className={styles.muted}>강사 계정 제외 · 결제·매출은 결제 완료 주문 기준(환불 제외) · 전체 회원·수강 중은 기간과 무관</small>
      </div>
      <div className={styles.stats}>
        <Stat label="전체 회원" value={`${stats.total}명`} />
        <Stat label="신규 가입" value={`${stats.joined}명`} />
        <Stat label="접속한 회원" value={`${stats.seen}명`} hint="사이트 방문 · 로그인 · 주문 기준" />
        <Stat label="결제 회원" value={`${stats.payers}명`} hint={stats.total ? `전체의 ${Math.round((stats.payers / stats.total) * 100)}%` : undefined} />
        <Stat label="매출" value={won(stats.revenue)} hint={`클래스 ${won(stats.classRevenue)} · 키트 ${won(stats.kitRevenue)}`} />
        <Stat label="결제 회원 1인당" value={won(stats.perPayer)} />
        <Stat label="환불" value={`${stats.refunds}건`} hint={stats.manualRefunds ? `직접 환불 ${stats.manualRefunds}건 포함` : undefined} />
        <Stat label="수강 중 · 만료 있음" value={`${stats.learning}명 · ${stats.expired}명`} />
      </div>

      <ListTools
        q={q}
        onQ={(v) => (setQ(v), setShownN(PAGE))}
        placeholder="검색: 닉네임 · 받는 분 · 연락처 · 주소 · 주문번호"
        sort={sort}
        sorts={SORTS}
        onSort={(v) => setSort(v as Sort)}
        shown={shown.length}
        total={rows.length}
        onReset={filtered ? () => (setQ(""), setKind("all")) : undefined}
      >
        <Chips
          g={{
            label: "회원 구분",
            value: kind,
            onChange: (v) => (setKind(v), setShownN(PAGE)),
            options: [
              ["all", "전체"],
              ["paying", "결제 회원"],
              ["free", "미결제"],
              ["active", "수강 중"],
              ["expired", "만료 있음"],
              ["instructor", "강사"],
            ],
          }}
        />
      </ListTools>

      <div className={styles.statusBar} role="status">
        {(members.loading || ordersLoading) && <span>불러오는 중…</span>}
        {members.error && <span className={styles.errText}>{members.error}</span>}
        {!live && <span className={styles.mockNote}>목업 모드: 체험 계정과 이 브라우저의 주문·수강만 보여요</span>}
      </div>

      <div className={styles.tableScroll}>
        <table className={`${styles.table} ${styles.memberTable}`}>
          <thead>
            <tr>
              <th>회원</th>
              <th>가입 · 최근 접속</th>
              <th className={styles.num}>결제</th>
              <th>수강</th>
              <th>연락처 · 배송지</th>
              <th>활동</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, shownN).map((r) => (
              <tr key={r.m.id} className={open === r.m.id ? styles.rowOpen : undefined}>
                <td>
                  <span className={styles.memberName}>
                    {r.m.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.m.avatar} alt="" />
                    ) : (
                      <span className={styles.avatarDot}>{r.m.name.slice(0, 1)}</span>
                    )}
                    <span>
                      <strong>{r.m.name}</strong>
                      {r.m.role === "instructor" && <span className={styles.kindTag}>강사</span>}
                      <br />
                      <small>{r.m.provider === "kakao" ? "카카오" : r.m.provider}</small>
                    </span>
                  </span>
                </td>
                <td>
                  <small>가입 {fmtDate(r.m.createdAt)}</small>
                  <br />
                  {ago(r.lastActive, now)}
                </td>
                <td className={styles.num}>
                  {r.paidOrders.length ? (
                    <>
                      {won(r.paidTotal)}
                      <br />
                      <small>
                        클래스 {r.classOrders} · 키트 {r.kitOrders}
                      </small>
                    </>
                  ) : (
                    <small>-</small>
                  )}
                </td>
                <td>
                  {r.active.length || r.expired.length ? (
                    <small>
                      수강 중 {r.active.length}
                      {r.expired.length > 0 && <> · 끝남 {r.expired.length}</>}
                    </small>
                  ) : (
                    <small>-</small>
                  )}
                </td>
                <td>
                  {r.ship ? (
                    <small>
                      {r.ship.name} · {r.ship.phone}
                      <br />
                      {r.ship.address}
                    </small>
                  ) : (
                    <small>-</small>
                  )}
                </td>
                <td>
                  <small>
                    ♥ {r.m.likes} · 댓글 {r.m.comments} · 완료 {r.m.lessonsDone}
                  </small>
                </td>
                <td className={styles.actionsCell}>
                  <button className="btn btn-sm btn-ghost" onClick={() => setOpen(open === r.m.id ? null : r.m.id)} aria-expanded={open === r.m.id}>
                    {open === r.m.id ? "닫기" : "상세"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > shownN && (
        <button type="button" className={`btn btn-sm btn-ghost ${styles.moreBtn}`} onClick={() => setShownN((n) => n + PAGE)}>
          더 보기 ({shownN} / {shown.length})
        </button>
      )}
      {!members.loading && rows.length > 0 && shown.length === 0 && <p className={styles.muted}>조건에 맞는 회원이 없어요.</p>}

      {opened && (
        <MemberDetail
          key={opened.m.id}
          d={opened}
          courses={courses}
          courseMap={courseMap}
          allMembers={members.list}
          self={user?.id ?? ""}
          now={now}
          onClose={() => setOpen(null)}
          onShowOrders={() => onShowOrders(opened.m.id)}
          onChanged={reloadAll}
        />
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className={styles.stat}>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

// ── 회원 상세 (오른쪽 패널, 좁은 화면은 화면 전체) ──
function MemberDetail({
  d,
  courses,
  courseMap,
  allMembers,
  self,
  now,
  onClose,
  onShowOrders,
  onChanged,
}: {
  d: Derived;
  courses: Course[];
  courseMap: Map<string, Course>;
  allMembers: MemberRow[];
  self: string;
  now: number;
  onClose: () => void;
  onShowOrders: () => void;
  onChanged: () => Promise<void>;
}) {
  const { m } = d;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [grantCourse, setGrantCourse] = useState("");
  const [grantLesson, setGrantLesson] = useState("");
  const [grantUntil, setGrantUntil] = useState<string | null>(null);
  const [grantNote, setGrantNote] = useState("");
  /** 만료일 편집 중인 수강: 클래스 id → 날짜(빈 값 = 제한 없음) */
  const [edit, setEdit] = useState<Record<string, string>>({});
  const stopEdit = (id: string) =>
    setEdit((s) => {
      const n = { ...s };
      delete n[id];
      return n;
    });
  const today = todayKst(now);
  const gc = grantCourse ? courseMap.get(grantCourse) : undefined;
  const existing = gc ? m.enrollments.find((e) => e.courseId === gc.id) : undefined;
  const sessions = gc?.type === "offline" ? gc.sections.flatMap((s) => s.lessons) : [];
  /** 이 회차(없으면 클래스 전체) 신청 인원 — 모든 회원의 수강 등록 기준 */
  const taken = (courseId: string, lessonId?: string) =>
    allMembers.reduce((n, x) => n + x.enrollments.filter((e) => e.courseId === courseId && (!lessonId || e.lessonId === lessonId)).length, 0);
  const plusDays = (days: number) => todayKst(now + days * DAY);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => {
    setBusy(true);
    setMsg("");
    const r = await fn();
    setBusy(false);
    setMsg(r.ok ? ok : (r.error ?? "실패했어요."));
    if (r.ok) await onChanged();
    return r.ok;
  };

  const pickCourse = (id: string) => {
    setGrantCourse(id);
    setGrantLesson("");
    const c = courseMap.get(id);
    setGrantUntil(c?.type === "online" && c.accessDays ? plusDays(c.accessDays) : null);
  };

  const grant = async () => {
    if (!gc) return;
    if (gc.type === "offline" && sessions.length > 1 && !grantLesson && !confirm("회차를 고르지 않으면 「전체 과정」으로 부여해요. 계속할까요?")) return;
    const cap = gc.capacity;
    if (gc.type === "offline" && cap && taken(gc.id, grantLesson || undefined) >= cap && !confirm(`정원(${cap}명)이 이미 찼어요. 정원을 넘겨 부여할까요?`)) return;
    const ok = await run(
      () => adminApi.grantEnrollment({ userId: m.id, courseId: gc.id, lessonId: grantLesson || undefined, until: gc.type === "online" ? grantUntil : null, note: grantNote }, gc),
      existing ? `「${gc.title}」 수강 정보를 바꿨어요` : `「${gc.title}」 수강권을 부여했어요`,
    );
    if (ok) (setGrantCourse(""), setGrantNote(""));
  };

  const saveUntil = async (e: Enrollment) => {
    const c = courseMap.get(e.courseId);
    if (!c) return;
    const until = edit[e.courseId] || null;
    const ok = await run(() => adminApi.grantEnrollment({ userId: m.id, courseId: e.courseId, lessonId: e.lessonId, until, note: e.note ?? undefined }, c), "수강 기간을 바꿨어요");
    if (ok) stopEdit(e.courseId);
  };

  const revoke = async (e: Enrollment) => {
    const c = courseMap.get(e.courseId);
    const paid = e.source !== "admin" && e.orderId;
    const text = paid
      ? `「${c?.title ?? e.courseId}」 수강권을 회수할까요?\n\n⚠ 결제로 생긴 수강이에요. 회수해도 결제는 그대로라 환불되지 않아요 — 환불하려면 주문 탭에서 「환불」 또는 「직접 환불」을 쓰세요(수강도 함께 취소됨).`
      : `「${c?.title ?? e.courseId}」 수강권을 회수할까요?`;
    if (confirm(text)) await run(() => adminApi.revokeEnrollment(m.id, e.courseId), "수강권을 회수했어요");
  };

  const remove = async () => {
    const paidActive = d.active.filter((e) => e.source !== "admin" && e.orderId).length;
    const text =
      `「${m.name}」 회원을 삭제할까요? 되돌릴 수 없어요.\n\n` +
      `지워지는 것: 로그인 계정 · 프로필 · 수강 등록 ${m.enrollments.length}건 · 진도 · 좋아요 ${m.likes} · 댓글 ${m.comments}\n` +
      `남는 것: 주문 ${d.orders.length}건 (주문자 이름은 주문 당시 이름으로 보관 — 전자상거래 거래 기록)\n` +
      (paidActive ? `\n⚠ 결제하고 수강 중인 클래스가 ${paidActive}개 있어요. 환불이 필요하면 삭제 전에 주문 탭에서 먼저 환불하세요.\n` : "") +
      `\n같은 카카오 계정으로 다시 로그인하면 새 회원으로 가입돼요.`;
    if (!confirm(text)) return;
    if (await run(() => adminApi.deleteMember(m.id), `「${m.name}」 회원을 삭제했어요`)) onClose();
  };

  // Esc 로 닫기 (입력 칸에서도)
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const tel = d.ship?.phone?.replace(/[^\d+]/g, "");

  return (
    <div className={styles.drawerBack} onClick={onClose}>
      <aside className={styles.drawer} role="dialog" aria-label={`${m.name} 회원 상세`} onClick={(e) => e.stopPropagation()}>
        <div className={styles.drawerHead}>
          <h3>
            {m.name}
            {m.role === "instructor" && <span className={styles.kindTag}>강사</span>}
          </h3>
          <button className="btn btn-sm btn-ghost" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
        <div className={styles.drawerBody}>
          {msg && (
            <p className={styles.drawerMsg} role="status">
              {msg}
            </p>
          )}

          <section>
            <h4>기본 정보</h4>
            <dl className={styles.dl}>
              <dt>가입</dt>
              <dd>{fmtDateTime(m.createdAt)}</dd>
              <dt>마지막 로그인</dt>
              <dd>{fmtDateTime(m.lastSignInAt)}</dd>
              <dt>최근 접속</dt>
              <dd>
                {fmtDateTime(m.lastSeenAt)} <small className={styles.muted}>(6시간 단위로 기록)</small>
              </dd>
              <dt>로그인 방식</dt>
              <dd>{m.provider === "kakao" ? "카카오" : m.provider}</dd>
              <dt>회원 id</dt>
              <dd>
                <small>{m.id}</small>
              </dd>
            </dl>
          </section>

          <section>
            <h4>연락처 · 배송지</h4>
            {d.ship ? (
              <>
                <p>
                  {d.ship.name} · {d.ship.phone}
                  <br />({d.ship.postcode}) {d.ship.address} {d.ship.detail}
                </p>
                <small className={styles.muted}>가장 최근 주문의 배송지예요 (카카오 로그인은 닉네임·사진만 받아요).</small>
              </>
            ) : (
              <p className={styles.muted}>배송지를 적은 주문이 없어 연락처가 없어요.</p>
            )}
            <div className={styles.contactBtns}>
              {tel && (
                <a className="btn btn-sm btn-ghost" href={`tel:${tel}`}>
                  전화 걸기
                </a>
              )}
              {tel && (
                <a className="btn btn-sm btn-ghost" href={`sms:${tel}`}>
                  문자 보내기
                </a>
              )}
              <a className="btn btn-sm btn-ghost" href="https://center-pf.kakao.com/" target="_blank" rel="noreferrer">
                카카오톡 채널 관리자센터 ↗
              </a>
            </div>
            <small className={styles.muted}>
              카카오톡 1:1 채팅은 회원이 먼저 채널에 말을 건 경우에만 관리자센터에서 이어서 답할 수 있어요 (관리자가 먼저 보낼 수 없음).
            </small>
          </section>

          <section>
            <h4>
              수강 ({d.active.length}
              {d.expired.length > 0 && ` · 끝남 ${d.expired.length}`})
            </h4>
            {m.enrollments.length === 0 && <p className={styles.muted}>수강 등록이 없어요.</p>}
            <ul className={styles.enrollList}>
              {m.enrollments.map((e) => {
                const c = courseMap.get(e.courseId);
                const exp = expiryOf(e.expiresAt, now);
                const lesson = e.lessonId ? c?.sections.flatMap((s) => s.lessons).find((l) => l.id === e.lessonId) : undefined;
                const ended = !!c && courseEnded(c, today);
                const editing = e.courseId in edit;
                return (
                  <li key={e.courseId} className={exp.expired || ended ? styles.enrollDone : undefined}>
                    <div>
                      <strong>{c?.title ?? `(삭제된 클래스) ${e.courseId}`}</strong>
                      <span className={styles.kindTag}>{c?.type === "online" ? "온라인" : "오프라인"}</span>
                      <span className={`${styles.kindTag} ${e.source === "admin" ? styles.grantTag : ""}`}>{e.source === "admin" ? "관리자 부여" : "결제"}</span>
                      <br />
                      <small>
                        {c?.type === "offline"
                          ? `${lesson?.schedule ? `${lesson.title} · ${lesson.schedule.date} ${lesson.schedule.start}` : "전체 과정"}${ended ? " · 종료" : ""}`
                          : e.expiresAt
                            ? exp.expired
                              ? `만료 ${fmtDate(e.expiresAt)}`
                              : `${fmtDate(e.expiresAt)}까지 (D-${exp.daysLeft})`
                            : "기간 제한 없음"}
                        {" · "}등록 {fmtDate(e.createdAt)}
                        {e.note && ` · ${e.note}`}
                      </small>
                    </div>
                    <div className={styles.enrollBtns}>
                      {c?.type === "online" &&
                        (editing ? (
                          <>
                            <input
                              className="input"
                              type="date"
                              value={edit[e.courseId]}
                              min={todayKst(now + DAY)}
                              onChange={(ev) => setEdit((s) => ({ ...s, [e.courseId]: ev.target.value }))}
                              aria-label="만료일"
                            />
                            <button className="btn btn-sm" disabled={busy} onClick={() => saveUntil(e)}>
                              {edit[e.courseId] ? "저장" : "제한 없음으로 저장"}
                            </button>
                            <button className="btn btn-sm btn-ghost" onClick={() => stopEdit(e.courseId)}>
                              취소
                            </button>
                          </>
                        ) : (
                          <button
                            className="btn btn-sm btn-ghost"
                            disabled={busy}
                            onClick={() =>
                              setEdit((s) => ({ ...s, [e.courseId]: e.expiresAt && !exp.expired ? todayKst(new Date(e.expiresAt).getTime()) : plusDays(c.accessDays ?? 365) }))
                            }
                          >
                            {exp.expired ? "기간 연장" : "기간 변경"}
                          </button>
                        ))}
                      <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => revoke(e)}>
                        회수
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className={styles.grantBox}>
              <strong>수강권 부여</strong>
              <div className={styles.filterRow}>
                <label className={styles.filterField}>
                  <span>클래스</span>
                  <select className="select" value={grantCourse} onChange={(e) => pickCourse(e.target.value)}>
                    <option value="">선택…</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.type === "online" ? "온라인" : "오프라인"}] {c.title}
                        {m.enrollments.some((e) => e.courseId === c.id) ? " (등록됨)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {gc?.type === "offline" && sessions.length > 0 && (
                  <label className={styles.filterField}>
                    <span>회차</span>
                    <select className="select" value={grantLesson} onChange={(e) => setGrantLesson(e.target.value)}>
                      <option value="">전체 과정</option>
                      {sessions.map((l) => (
                        <option key={l.id} value={l.id} disabled={!!l.schedule?.date && l.schedule.date < today}>
                          {l.title}
                          {l.schedule ? ` · ${l.schedule.date} ${l.schedule.start}` : ""}
                          {gc.capacity ? ` · ${taken(gc.id, l.id)}/${gc.capacity}명` : ""}
                          {l.schedule?.date && l.schedule.date < today ? " (지남)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {gc?.type === "online" && (
                  <label className={styles.filterField}>
                    <span>만료일 (그날 끝까지)</span>
                    <span className={styles.dateRange}>
                      <input className="input" type="date" value={grantUntil ?? ""} min={todayKst(now + DAY)} disabled={grantUntil === null} onChange={(e) => setGrantUntil(e.target.value || null)} />
                      <label className={styles.inline}>
                        <input type="checkbox" checked={grantUntil === null} onChange={(e) => setGrantUntil(e.target.checked ? null : plusDays(gc.accessDays ?? 365))} />
                        제한 없음
                      </label>
                    </span>
                  </label>
                )}
                {gc && (
                  <label className={styles.filterField} style={{ flex: "1 1 160px" }}>
                    <span>메모 (선택)</span>
                    <input className="input" value={grantNote} maxLength={200} onChange={(e) => setGrantNote(e.target.value)} placeholder="예: 이벤트 당첨, 결석 보강" />
                  </label>
                )}
                <button className="btn btn-sm" disabled={!gc || busy} onClick={grant}>
                  {existing ? "수강 정보 바꾸기" : "부여"}
                </button>
              </div>
              {existing && <small className={styles.muted}>이미 등록된 클래스예요 — 부여하면 기간·회차만 바뀌어요(결제 연결은 그대로).</small>}
            </div>
          </section>

          <section>
            <h4>
              결제 · 주문 ({d.orders.length}건 · 결제 {won(d.paidTotal)})
            </h4>
            {d.orders.length === 0 ? (
              <p className={styles.muted}>주문이 없어요.</p>
            ) : (
              <ul className={styles.orderMini}>
                {d.orders.slice(0, 10).map((o) => (
                  <li key={o.id}>
                    <span>
                      {fmtDate(o.createdAt)} · {o.orderName || o.items.map((i) => i.title ?? i.id).join(", ")}
                    </span>
                    <span className={`${styles.orderStatus} ${styles[`order_${o.status}`] ?? ""}`}>
                      {{ paid: "결제 완료", ready: "대기", failed: "실패", canceled: o.refundMethod === "manual" ? "직접 환불" : "취소·환불" }[o.status]}
                    </span>
                    <strong>{won(o.amount)}</strong>
                  </li>
                ))}
              </ul>
            )}
            {d.orders.length > 0 && (
              <button className="btn btn-sm btn-ghost" onClick={onShowOrders}>
                주문 탭에서 이 회원 주문 보기 · 환불 →
              </button>
            )}
          </section>

          <section>
            <h4>활동</h4>
            <p>
              좋아요 {m.likes} · 댓글 {m.comments} · 완료한 레슨 {m.lessonsDone}
            </p>
          </section>

          <section className={styles.dangerZone}>
            <h4>회원 삭제</h4>
            <p className={styles.muted}>계정·프로필·수강·진도·좋아요·댓글을 지우고, 주문 기록은 남겨요.</p>
            <button className="btn btn-sm btn-ghost" disabled={busy || m.id === self || m.role === "instructor"} onClick={remove}>
              {m.id === self ? "지금 로그인한 계정은 지울 수 없어요" : m.role === "instructor" ? "강사 계정은 지울 수 없어요" : "이 회원 삭제"}
            </button>
          </section>
        </div>
      </aside>
    </div>
  );
}
