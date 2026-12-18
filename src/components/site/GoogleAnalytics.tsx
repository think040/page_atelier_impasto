"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/data/session";
import { GA_ID, gaEnabled, initGtag, setExcluded } from "@/lib/analytics/gtag";

/**
 * GA4 태그 (모든 페이지). 페이지 이동은 GA 「향상된 측정」(브라우저 기록 변경)이 자동으로 센다.
 *  - 로그인 확인이 끝난 뒤에 켠다 → 강사의 첫 페이지뷰가 섞이지 않게
 *  - 강사 로그인 · /admin 은 집계 제외
 */
export default function GoogleAnalytics() {
  const pathname = usePathname();
  const { user, ready } = useSession();
  const excluded = pathname.startsWith("/admin") || user?.role === "instructor";

  useEffect(() => {
    if (!ready) return;
    initGtag(excluded);
    setExcluded(excluded);
  }, [ready, excluded]);

  if (!gaEnabled || !ready) return null;
  return <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />;
}
