"use client";
// 이미지 입력: 1단계는 브라우저에서 축소한 data URL 로 저장, 3단계에서 Supabase Storage 업로드로 교체

import styles from "./admin.module.css";

export async function fileToDataUrl(file: File, max = 1400): Promise<string> {
  const bm = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bm.width, bm.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bm.width * s);
  c.height = Math.round(bm.height * s);
  c.getContext("2d")!.drawImage(bm, 0, 0, c.width, c.height);
  bm.close();
  return c.toDataURL("image/jpeg", 0.82);
}

export function ImageInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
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
          <input className="input" placeholder="/art/works/work-01.webp 또는 URL" value={value.startsWith("data:") ? "(업로드한 이미지)" : value} onChange={(e) => onChange(e.target.value)} />
          <label className="btn btn-sm btn-ghost">
            파일 선택
            <input type="file" accept="image/*" hidden onChange={async (e) => e.target.files?.[0] && onChange(await fileToDataUrl(e.target.files[0]))} />
          </label>
        </div>
      </div>
    </div>
  );
}

/** 이미지형 상세페이지: 여러 장을 순서대로 */
export function ImageList({ value, onChange, label }: { value: string[]; onChange: (v: string[]) => void; label: string }) {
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
          <div key={i} className={styles.imgListItem}>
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
        <label className={styles.imgAdd}>
          + 이미지 추가
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []);
              const urls = await Promise.all(files.map((f) => fileToDataUrl(f, 1200)));
              onChange([...value, ...urls]);
            }}
          />
        </label>
      </div>
      <small style={{ color: "var(--muted)" }}>세로로 이어 붙여 보여 줍니다. 순서를 바꿔 상세페이지를 구성하세요.</small>
    </div>
  );
}
