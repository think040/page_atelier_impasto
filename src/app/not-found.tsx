import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "페이지를 찾을 수 없어요", robots: { index: false } };

export default function NotFound() {
  return (
    <div className="container" style={{ padding: "96px 0", display: "grid", gap: 16, justifyItems: "start" }}>
      <p className="eyebrow">404</p>
      <h1 style={{ fontSize: 28 }}>페이지를 찾을 수 없어요</h1>
      <p style={{ color: "var(--ink-2)" }}>주소가 바뀌었거나, 지금은 공개되지 않은 클래스·키트일 수 있어요.</p>
      <div style={{ display: "flex", gap: 8 }}>
        <Link className="btn" href="/class">
          클래스 보기
        </Link>
        <Link className="btn btn-ghost" href="/">
          홈으로
        </Link>
      </div>
    </div>
  );
}
