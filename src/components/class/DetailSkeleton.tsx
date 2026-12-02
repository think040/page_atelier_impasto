import styles from "./class.module.css";

/** 클래스·키트 상세의 자리 표시 (주소별 내용이 오기 전 공통 화면 — 레이아웃이 밀리지 않게 같은 틀) */
export default function DetailSkeleton() {
  return (
    <div className={`container ${styles.detail}`} aria-busy="true" aria-label="불러오는 중">
      <div className={styles.detailMain}>
        <div className={`${styles.cover} ${styles.skel}`} />
        <div className={styles.detailTitle}>
          <span className={styles.skelLine} style={{ width: 90 }} />
          <span className={styles.skelLine} style={{ width: "60%", height: 30 }} />
          <span className={styles.skelLine} style={{ width: "85%" }} />
          <span className={styles.skelLine} style={{ width: "70%" }} />
        </div>
      </div>
      <aside className={`card ${styles.side}`}>
        <span className={styles.skelLine} style={{ width: 120, height: 28 }} />
        <span className={styles.skelLine} style={{ width: "100%" }} />
        <span className={styles.skelLine} style={{ width: "100%" }} />
      </aside>
    </div>
  );
}
