"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics/gtag";
import type { OrderLine } from "@/lib/payments";

/**
 * GA 주요 행동: 결제 완료 (주문 결과 페이지가 「결제 완료」일 때).
 * 새로고침 · 다시 방문해도 한 번만 보낸다 (이 브라우저 기억 + GA 가 같은 transaction_id 를 한 번만 셈)
 */
export default function TrackPurchase({ orderNo, amount, items }: { orderNo: string; amount: number; items: OrderLine[] }) {
  useEffect(() => {
    const key = `ga.purchase.${orderNo}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // 저장소를 못 쓰면 GA 의 transaction_id 중복 제거에 맡긴다
    }
    track("purchase", {
      transaction_id: orderNo,
      value: amount,
      currency: "KRW",
      items: items.map((l) => ({ item_id: l.id, item_name: l.title, item_category: l.kind === "course" ? "클래스" : "키트", price: l.unitPrice, quantity: l.qty })),
    });
  }, [orderNo, amount, items]);
  return null;
}
