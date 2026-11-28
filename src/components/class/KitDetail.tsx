"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cart, useDb, won } from "@/data/db";
import styles from "./class.module.css";

export default function KitDetail({ slug }: { slug: string }) {
  const kit = useDb((s) => s.kits.find((k) => k.slug === slug));
  const courses = useDb((s) => s.courses.filter((c) => kit && c.kitIds.includes(kit.id)));
  const [qty, setQty] = useState(1);
  const router = useRouter();

  if (!kit) return <div className="container" style={{ padding: "80px 0" }}>키트를 찾을 수 없어요.</div>;

  return (
    <div className={`container ${styles.detail}`}>
      <div className={styles.detailMain}>
        <div className={styles.cover} style={{ aspectRatio: "4 / 3" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={kit.thumbnail} alt="" />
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
              {kit.detailImages.map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={src} alt="키트 상세 안내 이미지" loading="lazy" />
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
          <input className="input" type="number" min={1} max={kit.stock} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} />
        </label>
        <button
          className="btn"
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
