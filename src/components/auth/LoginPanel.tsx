"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { authMode, signInMock, signOut, useSession } from "@/data/session";
import { signInWithOAuth } from "@/app/auth/actions";
import { safeNext } from "@/lib/auth/safe-next";
import styles from "./auth.module.css";

const ERRORS: Record<string, string> = {
  oauth: "로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.",
  callback: "로그인 처리 중 문제가 생겼어요. 다시 시도해 주세요.",
  denied: "카카오 로그인 동의가 취소되었어요.",
};

/**
 * 로그인.
 *  - Supabase 모드: 카카오 OAuth (Server Action → 카카오 → /auth/callback)
 *  - 목업 모드(키 없음): 체험 계정 버튼
 * 구글은 이후 추가.
 */
export default function LoginPanel() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const error = ERRORS[params.get("error") ?? ""];
  const { user, ready } = useSession();

  const goMock = (role: "student" | "instructor") => {
    signInMock(role);
    router.push(role === "instructor" && next === "/" ? "/admin" : next);
  };

  return (
    <div className={styles.wrap}>
      <div className={`card ${styles.box}`}>
        <h1>로그인</h1>
        {!ready ? (
          <p className={styles.desc}>로그인 상태를 확인하고 있어요…</p>
        ) : user ? (
          <>
            <p className={styles.desc}>{user.name} 님으로 로그인되어 있어요.</p>
            <button className="btn btn-ghost" onClick={async () => (await signOut(), router.refresh())}>
              로그아웃
            </button>
          </>
        ) : (
          <>
            <p className={styles.desc}>수강 신청, 댓글, 내 강의실은 로그인 후 이용할 수 있어요.</p>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            {authMode === "supabase" ? (
              <form action={signInWithOAuth}>
                <input type="hidden" name="provider" value="kakao" />
                <input type="hidden" name="next" value={next} />
                <button type="submit" className={`btn btn-kakao ${styles.full}`}>
                  <KakaoIcon /> 카카오로 시작하기
                </button>
              </form>
            ) : (
              <button className={`btn btn-kakao ${styles.full}`} onClick={() => goMock("student")}>
                <KakaoIcon /> 카카오로 시작하기 (체험 · 목업)
              </button>
            )}
            <button className={`btn btn-ghost ${styles.full}`} disabled title="준비 중">
              Google로 시작하기 (준비 중)
            </button>
            {authMode === "mock" && (
              <div className={styles.demo}>
                <p>미리보기용 체험 계정 (목업 모드 — Supabase 키가 없을 때만 보임)</p>
                <button className="btn btn-sm btn-ghost" onClick={() => goMock("instructor")}>
                  강사(관리자)로 체험하기
                </button>
              </div>
            )}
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
