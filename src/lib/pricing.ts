// 배송비 규칙 (화면 표시·서버 금액 계산 공용 — 실제 결제 금액은 서버가 이 규칙으로 다시 계산한다)
export const SHIPPING_FEE = 3000;
export const FREE_SHIPPING_FROM = 50000;

export function shippingFee(subtotal: number, hasKit: boolean): number {
  return hasKit && subtotal < FREE_SHIPPING_FROM ? SHIPPING_FEE : 0;
}
