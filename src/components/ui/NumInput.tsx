"use client";
// 숫자 입력칸 (type="number") — 입력 중인 글자를 그대로 둔다.
//  이전: onChange 에서 Number("") = 0 으로 바로 반영 → 백스페이스로 다 지우면 「0」이 남고, 이어서 치면 「085」가 됐다.
//  지금: 입력 중에는 친 글자(draft)를 보여 주고, 숫자로 읽힐 때만 값을 반영한다.
//        칸이 비어 있거나 「-」처럼 아직 숫자가 아니면 반영하지 않고, 칸을 벗어날 때(blur)
//        비어 있으면 처음 값으로 되돌린 뒤 저장된 값(범위 제한 등이 적용된 값)으로 다시 보여 준다.

import { useRef, useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "defaultValue"> & {
  value: number;
  onChange: (v: number) => void;
  /** 표시할 소수 자리 (없으면 값 그대로) */
  digits?: number;
};

export function NumInput({ value, onChange, digits, onFocus, onBlur, onKeyDown, ...rest }: Props) {
  const shown = digits === undefined ? String(value) : String(Number(value.toFixed(digits)));
  const [draft, setDraft] = useState<string | null>(null);
  const start = useRef(value);
  const finish = () => {
    if (draft !== null && draft.trim() === "" && start.current !== value) onChange(start.current);
    setDraft(null);
  };
  return (
    <input
      {...rest}
      type="number"
      value={draft ?? shown}
      onFocus={(e) => {
        start.current = value;
        onFocus?.(e);
      }}
      onChange={(e) => {
        const s = e.target.value;
        setDraft(s);
        if (s.trim() === "") return;
        const v = Number(s);
        if (Number.isFinite(v)) onChange(v);
      }}
      onBlur={(e) => {
        finish();
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish();
        onKeyDown?.(e);
      }}
    />
  );
}
