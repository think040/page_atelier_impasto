"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cart, completeMockOrder, priceOf, useDb, won } from "@/data/db";
import { useSession } from "@/data/session";
import { formatSchedule } from "@/components/class/CourseDetail";
import styles from "./payment.module.css";

const SHIPPING = 3000;
const FREE_SHIP = 50000;

/**
 * 장바구니 + 주문서.
 * 1단계: '결제하기'는 목업 주문 완료로 처리
 * 3단계: 토스페이먼츠 결제위젯(@tosspayments/tosspayments-sdk) → 서버에서 금액 검증 후 승인 API 호출
 */
export default function CartView() {
  const db = useDb((s) => s);
  const { user } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const lines = db.cart.map((item, i) => {
    const course = item.kind === "course" ? db.courses.find((c) => c.id === item.id) : undefined;
    const kit = item.kind === "kit" ? db.kits.find((k) => k.id === item.id) : undefined;
    const lesson = course?.sections.flatMap((s) => s.lessons).find((l) => l.id === item.scheduleId);
    return { item, i, course, kit, lesson, price: priceOf(db, item) };
  });
  const subtotal = lines.reduce((n, l) => n + l.price, 0);
  const hasKit = lines.some((l) => l.kit);
  const shipping = hasKit && subtotal < FREE_SHIP ? SHIPPING : 0;
  const total = subtotal + shipping;

  const pay = async () => {
    if (!user) {
      router.push("/login?next=/cart");
      return;
    }
    setBusy(true);
    await new Promise((r) => setTimeout(r, 600));
    const order = completeMockOrder(user.id);
    setBusy(false);
    if (order) router.push(`/payments/success?orderId=${order.id}`);
  };

  return (
    <div className={`container ${styles.wrap}`}>
      <h1 className={styles.title}>장바구니</h1>
      {lines.length === 0 ? (
        <div className={styles.empty}>
          <p>장바구니가 비어 있어요.</p>
          <Link className="btn btn-ghost btn-sm" href="/class">
            클래스 둘러보기
          </Link>
        </div>
      ) : (
        <div className={styles.layout}>
          <ul className={styles.lines}>
            {lines.map(({ item, i, course, kit, lesson, price }) => (
              <li key={i} className={styles.line}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={course?.thumbnail ?? kit?.thumbnail} alt="" />
                <div className={styles.lineBody}>
                  <span className="tag" style={{ justifySelf: "start" }}>
                    {course ? (course.type === "online" ? "온라인 클래스" : "오프라인 클래스") : "DIY 키트"}
                  </span>
                  <strong>{course?.title ?? kit?.name}</strong>
                  {lesson?.schedule && <small>{formatSchedule(lesson.schedule)}</small>}
                  {kit && (
                    <label className={styles.qty}>
                      수량
                      <input type="number" min={1} value={item.qty} onChange={(e) => cart.setQty(i, Number(e.target.value) || 1)} />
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
          <aside className={`card ${styles.summary}`}>
            <div className={styles.row}>
              <span>상품 금액</span>
              <span>{won(subtotal)}</span>
            </div>
            <div className={styles.row}>
              <span>배송비</span>
              <span>{shipping ? won(shipping) : hasKit ? "무료" : "-"}</span>
            </div>
            <div className={`${styles.row} ${styles.total}`}>
              <span>결제 금액</span>
              <span>{won(total)}</span>
            </div>
            <button className="btn" onClick={pay} disabled={busy}>
              {busy ? "처리 중…" : user ? `${won(total)} 결제하기` : "로그인 후 결제"}
            </button>
            <p className={styles.testNote}>
              지금은 결제 연결 전 단계라 실제 결제 없이 주문만 완료됩니다. 3단계에서 토스페이먼츠(테스트 키)로 연결해요.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
