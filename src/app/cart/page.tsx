import type { Metadata } from "next";
import CartView from "@/components/payment/CartView";

export const metadata: Metadata = { title: "장바구니", robots: { index: false } };

export default function CartPage() {
  return <CartView />;
}
