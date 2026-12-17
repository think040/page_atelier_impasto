"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSiteInfo } from "@/data/siteInfoStore";
import type { SiteInfo } from "@/lib/siteInfo";
import LogoMark from "./LogoMark";
import ToTop from "./ToTop";
import styles from "./site.module.css";

/** 사업자 정보는 관리자 「사이트 설정」 값. 맨 아래 「샘플 페이지」 안내는 고정 (편집 불가) */
export default function Footer({ info: server }: { info: SiteInfo }) {
  const pathname = usePathname();
  const info = useSiteInfo(server);
  if (pathname.startsWith("/exhibition")) return null;
  const line = (...xs: (string | false)[]) => xs.filter(Boolean).join(" · ");
  return (
    <>
    <ToTop />
    <footer className={styles.footer}>
      <div className={`container ${styles.footerInner}`}>
        <div>
          <p className={styles.footerName}>
            <LogoMark animate={false} />
            {info.company}
          </p>
          <p className={styles.footerMeta}>{line(info.address, line(info.hours, info.closed), info.phone)}</p>
          <p className={styles.footerMeta}>
            {line(`대표 ${info.ceo}`, !!info.bizNo && `사업자등록번호 ${info.bizNo}`, !!info.mailOrderNo && `통신판매업 신고 ${info.mailOrderNo}`)}
          </p>
          {(info.privacyOfficer || info.privacyEmail) && (
            <p className={styles.footerMeta}>개인정보 보호책임자 {line(info.privacyOfficer, info.privacyEmail)}</p>
          )}
        </div>
        <div className={styles.footerLinks}>
          <Link href="/class">클래스 예약</Link>
          <Link href="/class#kits">DIY 키트</Link>
          <Link href="/community">수강생 갤러리</Link>
          <Link href="/privacy">개인정보처리방침</Link>
          <Link href="/admin">관리자</Link>
        </div>
      </div>
      <div className={`container ${styles.footerNote}`}>
        이 사이트는 홈페이지 제작 업체의 <strong>샘플 페이지</strong>입니다. 업체명·주소·연락처·작품 정보는 모두 가상의 내용이며 실존하는 공방이 아닙니다.
      </div>
    </footer>
    </>
  );
}
