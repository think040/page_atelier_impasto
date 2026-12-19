"use client";
// Unity 인스펙터 풍 입력 필드 (라벨 | 슬라이더 + 숫자)

import { useId } from "react";
import { NumInput } from "@/components/ui/NumInput";
import styles from "./inspector.module.css";

export function Row({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className={styles.row} title={hint}>
      <span className={styles.label}>{label}</span>
      <div className={styles.control}>{children}</div>
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  hint,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <Row label={label} hint={hint}>
      <input className={styles.range} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      <NumberBox value={value} step={step} onChange={onChange} disabled={disabled} />
    </Row>
  );
}

export function NumberBox({ value, step = 0.01, onChange, disabled }: { value: number; step?: number; onChange: (v: number) => void; disabled?: boolean }) {
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  return <NumInput className={styles.num} step={step} digits={digits} value={value} onChange={onChange} disabled={disabled} />;
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <Row label={label}>
      <input id={id} className={styles.check} type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </Row>
  );
}

export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  hint?: string;
}) {
  return (
    <Row label={label} hint={hint}>
      <select
        className={styles.select}
        value={String(value)}
        onChange={(e) => {
          const o = options.find(([v]) => String(v) === e.target.value);
          if (o) onChange(o[0]);
        }}
      >
        {options.map(([v, l]) => (
          <option key={String(v)} value={String(v)}>
            {l}
          </option>
        ))}
      </select>
    </Row>
  );
}

export function ColorField({ label, value, onChange, preview }: { label: string; value: string; onChange: (v: string) => void; preview?: string }) {
  return (
    <Row label={label}>
      <input className={styles.color} type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      {preview && <span className={styles.swatch} style={{ background: preview }} title="최종 광원 색" />}
    </Row>
  );
}

export function Vec3Field({
  label,
  value,
  onChange,
  step = 0.05,
  readOnly = false,
  hint,
}: {
  label: string;
  value: [number, number, number];
  onChange?: (v: [number, number, number]) => void;
  step?: number;
  /** 표시만 (입력 금지) */
  readOnly?: boolean;
  hint?: string;
}) {
  return (
    <Row label={label} hint={hint}>
      <div className={styles.vec}>
        {(["X", "Y", "Z"] as const).map((axis, i) => (
          <label key={axis} className={styles.vecItem}>
            <span className={styles[`axis${axis}` as "axisX"]}>{axis}</span>
            <NumberBox
              value={value[i]}
              step={step}
              disabled={readOnly}
              onChange={(v) => {
                const n = value.slice() as [number, number, number];
                n[i] = v;
                onChange?.(n);
              }}
            />
          </label>
        ))}
      </div>
    </Row>
  );
}

export function Panel({ title, children, icon, right }: { title: string; children: React.ReactNode; icon?: string; right?: React.ReactNode }) {
  return (
    // 제목줄 오른쪽 컨트롤(활성 체크박스 등)은 <summary> 밖에 둔다.
    // summary 안에서 클릭 기본 동작을 막으면 체크 상태는 바뀌어도 체크 표시가 되돌아가는 문제가 있었다.
    <div className={styles.panelWrap}>
      <details className={styles.panel} open>
        <summary className={styles.panelHead}>
          {icon && <span className={styles.icon}>{icon}</span>}
          <span>{title}</span>
        </summary>
        <div className={styles.panelBody}>{children}</div>
      </details>
      {right && <span className={styles.panelRight}>{right}</span>}
    </div>
  );
}
