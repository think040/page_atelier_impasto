"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createOrder } from "@/app/payments/actions";
import { formatSchedule } from "@/components/class/CourseDetail";
import { useCartCatalog } from "@/data/cartLines";
import { cart, completeMockOrder, useDb } from "@/data/db";
import { authMode, useSession } from "@/data/session";
import { won } from "@/lib/format";
import { FREE_SHIPPING_FROM, shippingFee } from "@/lib/pricing";
import AddressFields, { type Shipping } from "./AddressFields";
import styles from "./payment.module.css";
import { NumInput } from "@/components/ui/NumInput";

const EMPTY_SHIPPING: Shipping = { name: "", phone: "", postcode: "", address: "", detail: "", memo: "" };

/**
 * 장바구니 + 주문서.
 *  - Supabase 모드: 「결제하기」 → 서버가 DB 가격으로 주문을 만들고(금액 검증) → 토스페이먼츠 결제위젯
 *  - 목업 모드: 결제 없이 주문 완료
 * 장바구니 자체는 이 브라우저(localStorage)에 둔다 (로그인 전에도 담을 수 있게).
 */
export default function CartView() {
  const items = useDb((s) => s.cart);
  const { user } = useSession();
  const router = useRouter();
  const catalog = useCartCatalog(items);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shipping, setShipping] = useState<Shipping>(EMPTY_SHIPPING);
  const live = authMode === "supabase";

  const lines = items.map((item, i) => {
    const course = item.kind === "course" ? catalog.courses.find((c) => c.id === item.id) : undefined;
    const kit = item.kind === "kit" ? catalog.kits.find((k) => k.id === item.id) : undefined;
    const lesson = course?.sections.flatMap((s) => s.lessons).find((l) => l.id === item.scheduleId);
    const price = course ? course.price : kit ? kit.price * item.qty : 0;
    return { item, i, course, kit, lesson, price, missing: catalog.ready && !course && !kit };
  });
  const subtotal = lines.reduce((n, l) => n + l.price, 0);
  const hasKit = lines.some((l) => l.kit);
  const shipFee = shippingFee(subtotal, hasKit);
  const total = subtotal + shipFee;
  const blocked = lines.some((l) => l.missing) || !catalog.ready;

  const pay = async () => {
    setError("");
    if (!user) {
      router.push("/login?next=/cart");
      return;
    }
    setBusy(true);
    if (!live) {
      await new Promise((r) => setTimeout(r, 600));
      const order = completeMockOrder(user.id);
      setBusy(false);
      if (order) router.push(`/my`);
      return;
    }
    const r = await createOrder({ items, shipping: hasKit ? shipping : undefined });
    if (!r.ok) {
      setBusy(false);
      if (r.login) router.push("/login?next=/cart");
      else setError(r.error);
      return;
    }
    router.push(`/payments/checkout/${r.orderNo}`);
  };

  return (
    <div className={`container ${styles.wrap}`}>
      <h1 className={styles.title}>장바구니</h1>
      {items.length === 0 ? (
        <div className={styles.empty}>
          <p>장바구니가 비어 있어요.</p>
          <Link className="btn btn-ghost btn-sm" href="/class">
            클래스 둘러보기
          </Link>
        </div>
      ) : (
        <div className={styles.layout}>
          <div style={{ display: "grid", gap: 24, alignContent: "start" }}>
            <ul className={styles.lines}>
              {lines.map(({ item, i, course, kit, lesson, price, missing }) => (
                <li key={i} className={styles.line}>
                  {course || kit ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={course?.thumbnail ?? kit?.thumbnail} alt="" />
                  ) : (
                    <span />
                  )}
                  <div className={styles.lineBody}>
                    <span className="tag" style={{ justifySelf: "start" }}>
                      {item.kind === "course" ? (course?.type === "online" ? "온라인 클래스" : "클래스") : "DIY 키트"}
                    </span>
                    <strong>{course?.title ?? kit?.name ?? (catalog.ready ? "판매가 끝난 상품" : "불러오는 중…")}</strong>
                    {missing && <small style={{ color: "#b3261e" }}>지금은 살 수 없어요. 장바구니에서 빼 주세요.</small>}
                    {lesson?.schedule && <small>{formatSchedule(lesson.schedule)}</small>}
                    {kit && (
                      <label className={styles.qty}>
                        수량
                        <NumInput min={1} max={Math.max(1, kit.stock)} value={item.qty} onChange={(v) => cart.setQty(i, Math.max(1, Math.round(v)))} />
                        {kit.stock < item.qty && <small style={{ color: "#b3261e" }}> 재고 {kit.stock}개</small>}
                      </label>
                    )}
                  </div>
                  <div className={styles.lineRight}>
                    <strong>{won(price)}</strong>
                    <button onClick={() => cart.remove(i)} aria-label="삭제">
                      삭제
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {live && hasKit && user && <AddressFields value={shipping} onChange={setShipping} />}
          </div>
          <aside className={`card ${styles.summary}`}>
            <div className={styles.row}>
              <span>상품 금액</span>
              <span>{won(subtotal)}</span>
            </div>
            <div className={styles.row}>
              <span>배송비</span>
              <span>{shipFee ? won(shipFee) : hasKit ? "무료" : "-"}</span>
            </div>
            {hasKit && shipFee > 0 && <small style={{ color: "var(--muted)" }}>{won(FREE_SHIPPING_FROM)} 이상이면 무료 배송</small>}
            <div className={`${styles.row} ${styles.total}`}>
              <span>결제 금액</span>
              <span>{won(total)}</span>
            </div>
            {error && (
              <p className={styles.errorBox} role="alert">
                {error}
              </p>
            )}
            <button className="btn btn-key" onClick={pay} disabled={busy || blocked}>
              {busy ? "주문 만드는 중…" : user ? `${won(total)} 결제하기` : "로그인 후 결제"}
            </button>
            <p className={styles.testNote}>
              {live
                ? "토스페이먼츠 테스트 결제입니다 — 실제로 돈이 나가지 않아요. 결제 금액은 서버가 다시 계산해 확인합니다."
                : "목업 모드: 실제 결제 없이 주문만 완료됩니다."}
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
