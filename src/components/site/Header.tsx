"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useSession } from "@/data/session";
import LogoMark from "./LogoMark";
import styles from "./site.module.css";

const NAV = [
  { href: "/", label: "아틀리에", sub: "소개" },
  { href: "/exhibition", label: "전시실", sub: "전시" },
  { href: "/class", label: "클래스", sub: "공유" },
  { href: "/community", label: "수강생 갤러리", sub: "소통" },
];

export default function Header() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  /** 로고 다시 그리기: 페이지가 바뀌거나 로고를 누를 때마다 key 가 바뀌어 획이 처음부터 다시 그려진다 */
  const [clicks, setClicks] = useState(0);
  const session = useSession();
  const dark = pathname.startsWith("/exhibition");

  useEffect(() => setOpen(false), [pathname]);

  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <header className={`${styles.header} ${dark ? styles.headerDark : ""}`}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.logo} aria-label="로그아웃 아틀리에 홈" onClick={() => setClicks((n) => n + 1)}>
          <LogoMark key={`${pathname}#${clicks}`} />
  <span className={styles.logoText}>
            로그아웃 아틀리에
            <small>LOGOUT ATELIER</small>
          </span>
        </Link>
        <nav className={`${styles.nav} ${open ? styles.navOpen : ""}`} aria-label="주요 메뉴">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={active(n.href) ? styles.active : undefined}>
              {n.label}
            </Link>
          ))}
          <span className={styles.navDivider} aria-hidden />
          {session.user ? (
            <>
              {session.user.role === "instructor" && (
                <Link href="/admin" className={active("/admin") ? styles.active : undefined}>
                  관리자
                </Link>
              )}
              <Link href="/my" className={active("/my") ? styles.active : undefined}>
                내 강의실
              </Link>
            </>
          ) : (
            <Link href="/login" className={active("/login") ? styles.active : undefined}>
              로그인
            </Link>
          )}
        </nav>
        <button className={styles.menuBtn} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="메뉴">
          <span />
          <span />
        </button>
      </div>
    </header>
  );
}

/** 경로를 알기 전(미리 만든 공통 화면)에 보이는 헤더 — 같은 높이로 자리만 잡아 화면이 밀리지 않게 */
export function HeaderShell() {
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.logo} aria-label="로그아웃 아틀리에 홈">
          <LogoMark animate={false} className={styles.logoPending} />
          <span className={styles.logoText}>
            로그아웃 아틀리에
            <small>LOGOUT ATELIER</small>
          </span>
        </Link>
      </div>
    </header>
  );
}
