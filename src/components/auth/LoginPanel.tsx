"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { signInMock, signOut, useSession } from "@/data/session";
import styles from "./auth.module.css";

/**
 * 로그인.
 * 1단계: 카카오 버튼 → 목업 로그인 (수강생 / 강사 체험 계정)
 * 3단계: Supabase Auth signInWithOAuth({ provider: "kakao" }) 로 교체. 구글은 이후 추가.
 */
export default function LoginPanel() {
  const router = useRouter();
  const next = useSearchParams().get("next") ?? "/";
  const { user } = useSession();

  const go = (role: "student" | "instructor") => {
    signInMock(role);
    router.push(role === "instructor" && next === "/" ? "/admin" : next);
  };

  return (
    <div className={styles.wrap}>
      <div className={`card ${styles.box}`}>
        <h1>로그인</h1>
        {user ? (
          <>
            <p className={styles.desc}>{user.name} 님으로 로그인되어 있어요.</p>
            <button className="btn btn-ghost" onClick={() => (signOut(), router.refresh())}>
              로그아웃
            </button>
          </>
        ) : (
          <>
            <p className={styles.desc}>수강 신청, 댓글, 내 강의실은 로그인 후 이용할 수 있어요.</p>
            <button className={`btn btn-kakao ${styles.full}`} onClick={() => go("student")}>
              <KakaoIcon /> 카카오로 시작하기
            </button>
            <button className={`btn btn-ghost ${styles.full}`} disabled title="준비 중">
              Google로 시작하기 (준비 중)
            </button>
            <div className={styles.demo}>
              <p>미리보기용 체험 계정 (1단계 목업)</p>
              <button className="btn btn-sm btn-ghost" onClick={() => go("instructor")}>
                강사(관리자)로 체험하기
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function KakaoIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path fill="#191600" d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.9 5.3 4.7 6.7l-1 3.7c-.1.3.3.6.6.4l4.4-2.9c.4 0 .9.1 1.3.1 5.5 0 10-3.6 10-8S17.5 3 12 3Z" />
    </svg>
  );
}
