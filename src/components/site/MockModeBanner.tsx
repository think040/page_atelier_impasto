"use client";

import { useState } from "react";
import { supabaseConfigured } from "@/lib/env/public";
import styles from "./mockBanner.module.css";

/**
 * 개발 서버에서 Supabase 키가 없을 때(= 목업 모드) 화면 아래에 띄우는 경고.
 * 새로 clone 한 PC 처럼 `.env.local` 이 없으면 DB 가 아닌 코드 초기값·이 브라우저 저장값이 보여
 * "예전 버전이 뜬다"고 착각하기 쉬워서 둔다. 배포(프로덕션 빌드)에서는 그리지 않는다.
 */
export default function MockModeBanner() {
  const [hidden, setHidden] = useState(false);
  if (process.env.NODE_ENV === "production" || supabaseConfigured || hidden) return null;
  return (
    <div className={styles.banner} role="status">
      <strong>목업 모드</strong>
      <span>
        <code>.env.local</code> 에 Supabase 키가 없어 DB 가 아닌 코드 초기값·이 브라우저 저장값을 보여 주는 중입니다.
        키를 넣은 뒤 개발 서버를 다시 시작하세요.
      </span>
      <button type="button" onClick={() => setHidden(true)} aria-label="경고 닫기 (새로고침하면 다시 보임)">
        ✕
      </button>
    </div>
  );
}
