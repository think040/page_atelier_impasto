// 서버·브라우저 공용 포맷 함수 (client 모듈인 db.ts 에 두면 서버 컴포넌트에서 쓸 수 없다)
export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
