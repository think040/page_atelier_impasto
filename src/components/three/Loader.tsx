import styles from "./gallery.module.css";

export default function Loader({ ratio, label, dark }: { ratio: number; label: string; dark?: boolean }) {
  return (
    <div className={`${styles.loader} ${dark ? styles.loaderDark : ""}`} role="status" aria-live="polite">
      <div className={styles.loaderBar}>
        <span style={{ transform: `scaleX(${Math.max(0.02, ratio)})` }} />
      </div>
      <p>{label}</p>
    </div>
  );
}
