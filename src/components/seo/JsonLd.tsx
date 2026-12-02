/** 구조화 데이터. `<` 를 이스케이프해 문자열 안의 </script> 로 태그가 끊기지 않게 한다 */
export default function JsonLd({ data }: { data: object | object[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\u003c") }}
    />
  );
}
