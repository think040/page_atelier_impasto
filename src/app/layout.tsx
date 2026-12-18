import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
// 한글: Pretendard (자주 쓰는 글자 단위로 나눠 받는 dynamic subset, 자체 호스팅)
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import { Suspense } from "react";
import Header, { HeaderShell } from "@/components/site/Header";
import FooterData from "@/components/site/FooterData";
import GoogleAnalytics from "@/components/site/GoogleAnalytics";
import MockModeBanner from "@/components/site/MockModeBanner";
import { siteUrl } from "@/lib/env/public";
import { allowIndexing, SITE } from "@/lib/seo";
import "./globals.css";

const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: "로그아웃 아틀리에 · 임파스토 화실 공방",
    template: "%s · 로그아웃 아틀리에",
  },
  description: SITE.description,
  applicationName: SITE.name,
  alternates: { canonical: "/" },
  // 검색 노출은 환경 변수로 켠다 (기본 차단 — 가상 업체 샘플 사이트)
  robots: allowIndexing ? { index: true, follow: true } : { index: false, follow: false },
  openGraph: {
    type: "website",
    locale: SITE.locale,
    siteName: SITE.name,
    url: "/",
    images: [{ url: SITE.ogImage, width: 1200, height: 630, alt: "로그아웃 아틀리에 — 임파스토 유화 원화" }],
  },
  twitter: { card: "summary_large_image" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f4f0e8",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        {/* 헤더·푸터는 현재 경로(usePathname)를 읽으므로 Suspense 안에 둔다 (페이지 본문은 기다리지 않음) */}
        <Suspense fallback={<HeaderShell />}>
          <Header />
        </Suspense>
        <main>{children}</main>
        <Suspense>
          <FooterData />
        </Suspense>
        <MockModeBanner />
        {/* GA4 — 현재 경로·로그인 상태를 읽으므로 Suspense 안에 (NEXT_PUBLIC_GA_ID 없으면 아무것도 안 그림) */}
        <Suspense>
          <GoogleAnalytics />
        </Suspense>
      </body>
    </html>
  );
}
