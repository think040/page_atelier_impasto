"use client";

import { useState } from "react";
import { adminApi, useAdminKits, type Result } from "@/data/adminRepo";
import { uid } from "@/data/db";
import type { Kit } from "@/data/types";
import { won } from "@/lib/format";
import { ImageInput, ImageList } from "./ImageInput";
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

export default function KitManager() {
  const { list, loading, error, reload } = useAdminKits();
  const [editing, setEditing] = useState<Kit | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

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
      <div className={styles.statusBar} role="status">
        {loading && <span>불러오는 중…</span>}
        {error && <span className={styles.errText}>{error}</span>}
        {msg && <span>{msg}</span>}
      </div>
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
          {list.map((k) => (
            <tr key={k.id}>
              <td>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={k.thumbnail} alt="" className={styles.thumb} />
              </td>
              <td>
                <strong>{k.name}</strong>
              </td>
              <td>{won(k.price)}</td>
              <td>{k.stock}</td>
              <td>
                <input type="checkbox" checked={k.published} disabled={busy} onChange={(e) => run(() => adminApi.setKitPublished(k, e.target.checked), e.target.checked ? "공개했어요" : "비공개로 바꿨어요")} />
              </td>
              <td className={styles.actionsCell}>
                <button className="btn btn-sm btn-ghost" onClick={() => setEditing(k)}>
                  편집
                </button>
                <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => confirm(`'${k.name}' 키트를 삭제할까요? 되돌릴 수 없어요.`) && run(() => adminApi.deleteKit(k), "삭제했어요")}>
                  삭제
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
