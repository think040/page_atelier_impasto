"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cart } from "@/data/db";
import type { Course, Kit } from "@/data/types";
import { won } from "@/lib/format";
import styles from "./class.module.css";
import { NumInput } from "@/components/ui/NumInput";

/** 키트 상세. 내용은 서버가 넘겨준다 — 수량·장바구니만 브라우저에서 */
export default function KitDetail({ kit, courses }: { kit: Kit; courses: Course[] }) {
  const [qty, setQty] = useState(1);
  const router = useRouter();

  return (
    <div className={`container ${styles.detail}`}>
      <div className={styles.detailMain}>
        <div className={styles.cover} style={{ aspectRatio: "4 / 3" }}>
          <Image src={kit.thumbnail} alt={`${kit.name} 구성품 사진`} fill sizes="(max-width: 960px) 100vw, 760px" priority />
        </div>
        <div className={styles.detailTitle}>
          <span className="tag" style={{ justifySelf: "start" }}>
            DIY 키트
          </span>
          <h1>{kit.name}</h1>
          <p>{kit.description}</p>
        </div>
        <section>
          <h2 className={styles.blockTitle}>구성</h2>
          <ul style={{ margin: 0, paddingLeft: 18, color: "var(--ink-2)" }}>
            {kit.contents.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>
        {courses.length > 0 && (
          <section>
            <h2 className={styles.blockTitle}>이 키트를 쓰는 클래스</h2>
            {courses.map((c) => (
              <Link key={c.id} href={`/class/${c.slug}`} className="btn btn-ghost btn-sm" style={{ marginRight: 8 }}>
                {c.title} →
              </Link>
            ))}
          </section>
        )}
        {kit.detailImages.length > 0 && (
          <section>
            <h2 className={styles.blockTitle}>상세 안내</h2>
            <div className={styles.detailImages}>
              {kit.detailImages.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={src} alt={`${kit.name} 상세 안내 ${i + 1}`} loading="lazy" decoding="async" />
              ))}
            </div>
          </section>
        )}
      </div>
      <aside className={`card ${styles.side}`}>
        <p className={styles.sidePrice}>{won(kit.price)}</p>
        <div className={styles.sideRow}>
          <span>재고</span>
          <span>{kit.stock > 0 ? `${kit.stock}개` : "품절"}</span>
        </div>
        <div className={styles.sideRow}>
          <span>배송</span>
          <span>3,000원 · 5만원 이상 무료</span>
        </div>
        <label className="field">
          <span>수량</span>
          <NumInput className="input" min={1} max={kit.stock} value={qty} onChange={(v) => setQty(Math.max(1, Math.round(v)))} />
        </label>
        <button
          className="btn btn-key"
          disabled={kit.stock <= 0}
          onClick={() => {
            cart.add({ kind: "kit", id: kit.id, qty });
            router.push("/cart");
          }}
        >
          장바구니 담기
        </button>
      </aside>
    </div>
  );
}
