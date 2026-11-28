import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
// 한글: Pretendard (자주 쓰는 글자 단위로 나눠 받는 dynamic subset, 자체 호스팅)
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import Header from "@/components/site/Header";
import Footer from "@/components/site/Footer";
import "./globals.css";

const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: {
    default: "로그아웃 아틀리에 · 임파스토 화실 공방",
    template: "%s · 로그아웃 아틀리에",
  },
  description: "화면의 빛에서 잠시 로그아웃. 나이프로 물감을 쌓아 올리는 임파스토 화실 공방 (샘플 페이지)",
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
        <Header />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
