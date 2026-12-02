"use client";
// 배송지 입력 — 우편번호는 카카오 우편번호 서비스 팝업 (키·가입 없이 사용, 국내 주소 전용)

import { useState } from "react";
import styles from "./payment.module.css";

export interface Shipping {
  name: string;
  phone: string;
  postcode: string;
  address: string;
  detail: string;
  memo?: string;
}

type DaumResult = { zonecode: string; roadAddress: string; jibunAddress: string; userSelectedType: "R" | "J"; bname: string; buildingName: string; apartment: "Y" | "N" };
declare global {
  interface Window {
    daum?: { Postcode: new (o: { oncomplete: (d: DaumResult) => void }) => { open: () => void } };
  }
}

// 2026-12 안내: t1.daumcdn.net 은 종료 예정(2027년부터 동작 안 함) → t1.kakaocdn.net
const SRC = "https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js";
let loading: Promise<void> | null = null;
function loadPostcode(): Promise<void> {
  if (window.daum?.Postcode) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("우편번호 서비스를 불러오지 못했어요."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export default function AddressFields({ value, onChange }: { value: Shipping; onChange: (v: Shipping) => void }) {
  const [err, setErr] = useState("");
  const set = (p: Partial<Shipping>) => onChange({ ...value, ...p });

  const find = async () => {
    setErr("");
    try {
      await loadPostcode();
      new window.daum!.Postcode({
        oncomplete: (d) => {
          // 도로명 주소 + 참고항목(법정동·건물명)
          const base = d.userSelectedType === "R" ? d.roadAddress : d.jibunAddress;
          const extra = d.userSelectedType === "R" ? [/[동로가]$/.test(d.bname) ? d.bname : "", d.apartment === "Y" ? d.buildingName : ""].filter(Boolean).join(", ") : "";
          set({ postcode: d.zonecode, address: extra ? `${base} (${extra})` : base, detail: "" });
        },
      }).open();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "우편번호 서비스를 열지 못했어요.");
    }
  };

  return (
    <div className={styles.shipForm}>
      <p style={{ fontSize: 14, fontWeight: 600 }}>키트 배송지</p>
      <label className="field">
        <span>받는 분</span>
        <input className="input" autoComplete="name" value={value.name} maxLength={30} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label className="field">
        <span>연락처</span>
        <input className="input" type="tel" autoComplete="tel" placeholder="010-1234-5678" value={value.phone} maxLength={13} onChange={(e) => set({ phone: e.target.value })} />
      </label>
      <div className="field">
        <span>주소</span>
        <div className={styles.shipRow}>
          <input className="input" value={value.postcode} placeholder="우편번호" readOnly onClick={find} />
          <button type="button" className="btn btn-sm btn-ghost" onClick={find}>
            우편번호 찾기
          </button>
        </div>
        <input className="input" value={value.address} placeholder="주소 (우편번호 찾기로 입력)" readOnly onClick={find} />
        <input className="input" value={value.detail} placeholder="상세 주소 (동·호수)" maxLength={100} onChange={(e) => set({ detail: e.target.value })} />
      </div>
      <label className="field">
        <span>배송 메모 (선택)</span>
        <input className="input" value={value.memo ?? ""} maxLength={100} onChange={(e) => set({ memo: e.target.value })} />
      </label>
      {err && <small style={{ color: "#b3261e" }}>{err}</small>}
    </div>
  );
}
