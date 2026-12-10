"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import LogoMark from "./LogoMark";
import styles from "./site.module.css";

export default function Footer() {
  const pathname = usePathname();
  if (pathname.startsWith("/exhibition")) return null;
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.footerInner}`}>
        <div>
          <p className={styles.footerName}>
            <LogoMark animate={false} />
            로그아웃 아틀리에
          </p>
          <p className={styles.footerMeta}>
            서울 성동구 성수이로 00, 2층 · 화–일 11:00–21:00 · 02-000-0000
          </p>
          <p className={styles.footerMeta}>대표 JSB · 사업자등록번호 000-00-00000</p>
        </div>
        <div className={styles.footerLinks}>
          <Link href="/class">클래스 예약</Link>
          <Link href="/class#kits">DIY 키트</Link>
          <Link href="/community">수강생 갤러리</Link>
          <Link href="/admin">관리자</Link>
        </div>
      </div>
      <div className={`container ${styles.footerNote}`}>
        이 사이트는 홈페이지 제작 업체의 <strong>샘플 페이지</strong>입니다. 업체명·주소·연락처·작품 정보는 모두 가상의 내용이며 실존하는 공방이 아닙니다.
      </div>
    </footer>
  );
}
