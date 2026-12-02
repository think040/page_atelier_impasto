"use client";
// 이미지 입력: 파일을 고르면 WebP 로 줄여 Supabase Storage 에 올리고 공개 주소를 넣는다 (목업 모드는 data URL).

import { useState } from "react";
import { uploadImage, type UploadFolder } from "@/lib/upload";
import styles from "./admin.module.css";

function useUploader(folder: UploadFolder, maxPx: number) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (files: File[]): Promise<string[]> => {
    setBusy(true);
    setError("");
    try {
      const out: string[] = [];
      for (const f of files) out.push((await uploadImage(f, folder, maxPx)).url); // 순서 유지
      return out;
    } catch (e) {
      setError(e instanceof Error ? e.message : "사진을 올리지 못했어요.");
      return [];
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export function ImageInput({
  value,
  onChange,
  label,
  folder,
  maxPx = 1600,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  folder: UploadFolder;
  maxPx?: number;
}) {
  const up = useUploader(folder, maxPx);
  return (
    <div className="field">
      <span>{label}</span>
      <div className={styles.imgInput}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" />
        ) : (
          <span className={styles.imgEmpty}>없음</span>
        )}
        <div className={styles.imgCtl}>
          <input
            className="input"
            placeholder="/art/works/work-01.webp 또는 https://…"
            value={value.startsWith("data:") ? "(업로드한 이미지)" : value}
            onChange={(e) => onChange(e.target.value)}
          />
          <label className={`btn btn-sm btn-ghost ${up.busy ? styles.disabledLabel : ""}`}>
            {up.busy ? "올리는 중…" : "파일 선택"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              disabled={up.busy}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                const [url] = await up.run([f]);
                if (url) onChange(url);
              }}
            />
          </label>
        </div>
      </div>
      {up.error && <small className={styles.errText}>{up.error}</small>}
    </div>
  );
}

/** 이미지형 상세페이지: 여러 장을 순서대로 */
export function ImageList({ value, onChange, label, folder }: { value: string[]; onChange: (v: string[]) => void; label: string; folder: UploadFolder }) {
  const up = useUploader(folder, 1200);
  const move = (i: number, d: number) => {
    const n = value.slice();
    const [x] = n.splice(i, 1);
    n.splice(i + d, 0, x);
    onChange(n);
  };
  return (
    <div className="field">
      <span>{label}</span>
      <div className={styles.imgList}>
        {value.map((src, i) => (
          <div key={`${src}-${i}`} className={styles.imgListItem}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" />
            <div>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="위로">
                ↑
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === value.length - 1} aria-label="아래로">
                ↓
              </button>
              <button type="button" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label="삭제">
                ✕
              </button>
            </div>
          </div>
        ))}
        <label className={`${styles.imgAdd} ${up.busy ? styles.disabledLabel : ""}`}>
          {up.busy ? "올리는 중…" : "+ 이미지 추가"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            hidden
            disabled={up.busy}
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              const urls = await up.run(files);
              if (urls.length) onChange([...value, ...urls]);
            }}
          />
        </label>
      </div>
      {up.error && <small className={styles.errText}>{up.error}</small>}
      <small style={{ color: "var(--muted)" }}>세로로 이어 붙여 보여 줍니다. 순서를 바꿔 상세페이지를 구성하세요.</small>
    </div>
  );
}
