import { getSiteInfo } from "@/lib/queries/public";
import Footer from "./Footer";

/** 푸터에 사이트 정보(캐시)를 넘긴다 — 레이아웃의 Suspense 안에서 */
export default async function FooterData() {
  return <Footer info={await getSiteInfo()} />;
}
