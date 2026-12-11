"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { adminApi, useAdminKits, type Result } from "@/data/adminRepo";
import { uid } from "@/data/db";
import type { Kit } from "@/data/types";
import { won } from "@/lib/format";
import { ImageInput, ImageList } from "./ImageInput";
import { Chips, ListTools, matchAll } from "./ListTools";
import styles from "./admin.module.css";
import { NumInput } from "@/components/ui/NumInput";

const blank = (): Kit => ({
  id: uid("k"),
  slug: `kit-${Date.now().toString(36)}`,
  name: "새 키트",
  price: 0,
  stock: 0,
  thumbnail: "/art/kits/matcha-starter.webp",
  detailImages: [],
  description: "",
  contents: [],
  published: false,
});

type PubF = "all" | "on" | "off";
type StockF = "all" | "out" | "low" | "in";
type Sort = "order" | "priceDesc" | "priceAsc" | "stockAsc" | "stockDesc" | "name";
const SORTS: [Sort, string][] = [
  ["order", "기본 순서"],
  ["stockAsc", "재고 적은순"],
  ["stockDesc", "재고 많은순"],
  ["priceDesc", "가격 높은순"],
  ["priceAsc", "가격 낮은순"],
  ["name", "이름순"],
];
/** 「재고 적음」 기준 */
const LOW = 5;

export default function KitManager() {
  const { list, loading, error, reload } = useAdminKits();
  const [editing, setEditing] = useState<Kit | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [pub, setPub] = useState<PubF>("all");
  const [stock, setStock] = useState<StockF>("all");
  const [sort, setSort] = useState<Sort>("order");
  const dq = useDeferredValue(q);

  const shown = useMemo(() => {
    const out = list.filter((k) => {
      if (pub !== "all" && k.published !== (pub === "on")) return false;
      if (stock === "out" && k.stock > 0) return false;
      if (stock === "low" && (k.stock === 0 || k.stock > LOW)) return false;
      if (stock === "in" && k.stock === 0) return false;
      return matchAll(dq, k.name, k.slug, k.description, ...k.contents);
    });
    const by: Record<Sort, ((a: Kit, b: Kit) => number) | null> = {
      order: null,
      stockAsc: (a, b) => a.stock - b.stock,
      stockDesc: (a, b) => b.stock - a.stock,
      priceDesc: (a, b) => b.price - a.price,
      priceAsc: (a, b) => a.price - b.price,
      name: (a, b) => a.name.localeCompare(b.name, "ko"),
    };
    return by[sort] ? out.slice().sort(by[sort]!) : out;
  }, [list, dq, pub, stock, sort]);
  const filtered = q || pub !== "all" || stock !== "all";

  /** 삭제: 환불되지 않은 결제 주문에 들어 있으면 한 번 더 확인 (주문 기록 · 주문 당시 이름은 그대로 남음) */
  const remove = async (k: Kit) => {
    setBusy(true);
    setMsg("");
    const chk = await adminApi.checkKitDelete(k);
    setBusy(false);
    if (!chk.ok) return setMsg(chk.error);
    const paid = chk.data.paid;
    const text = paid
      ? `'${k.name}' 키트가 환불되지 않은 결제 주문 ${paid}건에 들어 있어요.\n\n아직 배송 전이면 먼저 주문 탭에서 환불하세요. 배송까지 끝난 주문이면 삭제해도 주문 기록(주문 당시 상품명·가격)은 그대로 남아요.\n\n그래도 삭제할까요? 되돌릴 수 없어요.`
      : `'${k.name}' 키트를 삭제할까요? 되돌릴 수 없어요.`;
    if (confirm(text)) await run(() => adminApi.deleteKit(k, paid > 0), "삭제했어요");
  };

  const run = async (fn: () => Promise<Result>, ok: string) => {
    setBusy(true);
    setMsg("");
    const r = await fn();
    setBusy(false);
    setMsg(r.ok ? ok : r.error);
    if (r.ok) await reload();
    return r.ok;
  };

  if (editing) {
    const k = editing;
    const set = (patch: Partial<Kit>) => setEditing({ ...k, ...patch });
    return (
      <div className={styles.manager}>
        <div className={styles.managerHead}>
          <h2>DIY 키트 편집</h2>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>
              취소
            </button>
            <button
              className="btn btn-sm"
              disabled={busy}
              onClick={async () => {
                if (await run(() => adminApi.saveKit(k), `「${k.name}」 저장했어요`)) setEditing(null);
              }}
            >
              {busy ? "저장 중…" : "저장"}
            </button>
          </div>
        </div>
        {msg && (
          <p className={styles.errText} role="alert">
            {msg}
          </p>
        )}
        <div className={styles.form}>
          <div className={styles.cols}>
            <label className="field">
              <span>이름</span>
              <input className="input" value={k.name} onChange={(e) => set({ name: e.target.value })} />
            </label>
            <label className="field">
              <span>주소(slug)</span>
              <input className="input" value={k.slug} onChange={(e) => set({ slug: e.target.value.replace(/[^a-z0-9-]/gi, "-").toLowerCase() })} />
            </label>
          </div>
          <div className={styles.cols}>
            <label className="field">
              <span>가격 (원)</span>
              <NumInput className="input" min={0} step={1000} value={k.price} onChange={(v) => set({ price: Math.max(0, Math.round(v)) })} />
            </label>
            <label className="field">
              <span>재고</span>
              <NumInput className="input" min={0} value={k.stock} onChange={(v) => set({ stock: Math.max(0, Math.round(v)) })} />
            </label>
          </div>
          <label className="field">
            <span>설명</span>
            <textarea className="textarea" value={k.description} onChange={(e) => set({ description: e.target.value })} />
          </label>
          <label className="field">
            <span>구성품 (한 줄에 하나)</span>
            <textarea className="textarea" value={k.contents.join("\n")} onChange={(e) => set({ contents: e.target.value.split("\n").filter((x) => x.trim()) })} />
          </label>
          <ImageInput label="대표 이미지" folder="kits" value={k.thumbnail} onChange={(v) => set({ thumbnail: v })} />
          <ImageList label="이미지형 상세페이지" folder="kits" value={k.detailImages} onChange={(v) => set({ detailImages: v })} />
          <label className={styles.inline}>
            <input type="checkbox" checked={k.published} onChange={(e) => set({ published: e.target.checked })} />
            공개
          </label>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.manager}>
      <div className={styles.managerHead}>
        <h2>DIY 키트</h2>
        <button className="btn btn-sm" onClick={() => setEditing(blank())}>
          + 키트
        </button>
      </div>
      <ListTools
        q={q}
        onQ={setQ}
        placeholder="검색: 이름 · 주소 · 설명 · 구성품"
        sort={sort}
        sorts={SORTS}
        onSort={(v) => setSort(v as Sort)}
        shown={shown.length}
        total={list.length}
        onReset={filtered ? () => (setQ(""), setPub("all"), setStock("all")) : undefined}
      >
        <Chips g={{ label: "공개", value: pub, onChange: setPub, options: [["all", "공개 전체"], ["on", "공개"], ["off", "비공개"]] }} />
        <Chips g={{ label: "재고", value: stock, onChange: setStock, options: [["all", "재고 전체"], ["out", "품절"], ["low", `${LOW}개 이하`], ["in", "재고 있음"]] }} />
      </ListTools>
      <div className={styles.statusBar} role="status">
        {loading && <span>불러오는 중…</span>}
        {error && <span className={styles.errText}>{error}</span>}
        {msg && <span>{msg}</span>}
      </div>
      <div className={styles.tableScroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th />
            <th>이름</th>
            <th>가격</th>
            <th>재고</th>
            <th>공개</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {shown.map((k) => (
            <tr key={k.id}>
              <td>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={k.thumbnail} alt="" className={styles.thumb} />
              </td>
              <td>
                <strong>{k.name}</strong>
              </td>
              <td>{won(k.price)}</td>
              <td className={k.stock === 0 ? styles.errText : undefined}>{k.stock === 0 ? "품절" : k.stock}</td>
              <td>
                <input type="checkbox" checked={k.published} disabled={busy} onChange={(e) => run(() => adminApi.setKitPublished(k, e.target.checked), e.target.checked ? "공개했어요" : "비공개로 바꿨어요")} />
              </td>
              <td className={styles.actionsCell}>
                <button className="btn btn-sm btn-ghost" onClick={() => setEditing(k)}>
                  편집
                </button>
                <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => remove(k)}>
                  삭제
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {!loading && list.length > 0 && shown.length === 0 && <p className={styles.muted}>조건에 맞는 키트가 없어요.</p>}
    </div>
  );
}
