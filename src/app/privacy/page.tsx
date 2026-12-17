import type { Metadata } from "next";
import { getSiteInfo } from "@/lib/queries/public";
import styles from "./privacy.module.css";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: "로그아웃 아틀리에가 수집하는 개인정보 항목, 이용 목적, 보관 기간, 처리 위탁과 이용자 권리를 안내합니다.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "2026-12-18";

/**
 * 개인정보처리방침 — 실제 사이트 구성(카카오 로그인 · 토스 결제 · Mux 영상 · Supabase · Vercel · GA4)에 맞춘 안내.
 * 샘플 사이트이므로 실제 운영 전에는 업체 상황에 맞게 법률 검토를 받아야 한다 (맨 위 안내).
 */
export default async function PrivacyPage() {
  const info = await getSiteInfo();
  const officer = [info.privacyOfficer, info.privacyEmail].filter(Boolean).join(" · ");

  return (
    <article className={`container ${styles.doc}`}>
      <p className="eyebrow">Privacy</p>
      <h1>개인정보처리방침</h1>
      <p className={styles.meta}>시행일 {UPDATED}</p>
      <p className={styles.sample}>
        이 사이트는 홈페이지 제작 업체의 <strong>샘플 페이지</strong>입니다. 아래 내용은 사이트 기능에 맞춘 예시이며, 실제 운영 전에는 업체 상황에 맞게 검토해야
        합니다.
      </p>

      <p>
        {info.company}(이하 「아틀리에」)는 「개인정보 보호법」에 따라 이용자의 개인정보를 보호하고 관련 고충을 원활하게 처리하기 위해 다음과 같이 처리방침을
        둡니다.
      </p>

      <h2>1. 수집하는 항목과 이용 목적</h2>
      <table>
        <thead>
          <tr>
            <th>구분</th>
            <th>항목</th>
            <th>목적</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>회원 가입 · 로그인 (카카오)</td>
            <td>카카오 회원 식별값, 닉네임, 프로필 사진</td>
            <td>회원 식별, 수강 · 주문 내역 관리, 수강생 갤러리 표시</td>
          </tr>
          <tr>
            <td>클래스 · 키트 주문</td>
            <td>주문 내역, 결제 수단 · 승인 정보 (카드 번호는 아틀리에가 받지 않음)</td>
            <td>결제 · 환불 처리, 수강 등록</td>
          </tr>
          <tr>
            <td>키트 배송</td>
            <td>받는 분 이름, 연락처, 주소, 배송 메모</td>
            <td>키트 배송, 배송 관련 연락</td>
          </tr>
          <tr>
            <td>수강생 갤러리</td>
            <td>올린 작품 사진, 댓글, 좋아요</td>
            <td>커뮤니티 운영</td>
          </tr>
          <tr>
            <td>자동 수집</td>
            <td>방문 기록, 기기 · 브라우저 정보, 대략적인 지역, 유입 경로, 쿠키, 최근 접속 시각</td>
            <td>서비스 개선 · 방문 통계 (아래 4번)</td>
          </tr>
        </tbody>
      </table>

      <h2>2. 보관 기간</h2>
      <ul>
        <li>회원 정보: 회원 탈퇴 시까지 (탈퇴 요청 후 지체 없이 삭제)</li>
        <li>계약 · 청약철회, 대금 결제 · 재화 공급에 관한 기록: 5년 (전자상거래법)</li>
        <li>소비자 불만 · 분쟁 처리 기록: 3년 (전자상거래법)</li>
        <li>방문 통계(Google Analytics): 수집 후 14개월</li>
      </ul>

      <h2>3. 처리 위탁 · 국외 이전</h2>
      <table>
        <thead>
          <tr>
            <th>받는 곳</th>
            <th>위탁 업무</th>
            <th>위치</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>주식회사 카카오</td>
            <td>로그인, 지도, 카카오톡 채널 상담</td>
            <td>대한민국</td>
          </tr>
          <tr>
            <td>토스페이먼츠 주식회사</td>
            <td>결제 처리 · 환불</td>
            <td>대한민국</td>
          </tr>
          <tr>
            <td>Supabase Inc.</td>
            <td>회원 · 주문 데이터 저장 (서버 위치: 서울 리전)</td>
            <td>미국 법인 · 대한민국 서버</td>
          </tr>
          <tr>
            <td>Vercel Inc.</td>
            <td>웹사이트 호스팅</td>
            <td>미국 (일부 서울 리전)</td>
          </tr>
          <tr>
            <td>Mux, Inc.</td>
            <td>온라인 강의 영상 전송 · 재생 통계</td>
            <td>미국</td>
          </tr>
          <tr>
            <td>Google LLC</td>
            <td>방문 통계 (Google Analytics)</td>
            <td>미국</td>
          </tr>
        </tbody>
      </table>
      <p className={styles.small}>국외 이전은 서비스 이용 시 네트워크를 통해 이루어지며, 각 회사의 보안 기준에 따라 보호됩니다.</p>

      <h2>4. 방문 통계와 쿠키 (Google Analytics)</h2>
      <p>
        아틀리에는 사이트를 개선하기 위해 Google Analytics 4 를 사용합니다. 방문한 페이지, 머문 시간, 기기 종류, 대략적인 지역, 어디서 들어왔는지 같은 정보가
        쿠키를 통해 수집되며, 개인을 직접 알아볼 수 있는 이름 · 연락처는 보내지 않습니다. 결제 완료 시에는 주문번호와 금액, 상품명만 통계로 보냅니다.
      </p>
      <ul>
        <li>
          브라우저 설정에서 쿠키를 차단하거나 삭제할 수 있습니다. (차단해도 사이트 이용은 가능합니다)
        </li>
        <li>
          Google Analytics 수집을 원하지 않으면{" "}
          <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer">
            Google Analytics 차단 브라우저 부가 기능
          </a>
          을 설치할 수 있습니다.
        </li>
        <li>
          Google 의 처리 방식:{" "}
          <a href="https://policies.google.com/technologies/partner-sites?hl=ko" target="_blank" rel="noopener noreferrer">
            Google 파트너 사이트의 데이터 사용
          </a>
        </li>
      </ul>

      <h2>5. 이용자의 권리</h2>
      <p>
        이용자는 언제든지 자신의 개인정보 열람 · 정정 · 삭제 · 처리 정지를 요청할 수 있고, 회원 탈퇴로 동의를 철회할 수 있습니다. 아래 보호책임자에게 연락하면
        지체 없이 처리합니다.
      </p>

      <h2>6. 안전성 확보 조치</h2>
      <p>접근 권한 최소화(강사 계정만 관리 기능 사용), 데이터베이스 행 단위 접근 제어, 전송 구간 암호화(HTTPS), 결제 정보 비저장(결제사 처리)을 적용합니다.</p>

      <h2>7. 개인정보 보호책임자</h2>
      <p>{officer ? `개인정보 보호책임자: ${officer}` : `개인정보 관련 문의: ${info.company} (${info.phone})`}</p>
      <p className={styles.small}>
        개인정보 침해 신고 · 상담: 개인정보침해신고센터(privacy.kisa.or.kr, 국번 없이 118), 개인정보분쟁조정위원회(kopico.go.kr, 1833-6972)
      </p>

      <h2>8. 변경</h2>
      <p>이 방침이 바뀌면 시행 7일 전부터 이 페이지로 알립니다.</p>
    </article>
  );
}
