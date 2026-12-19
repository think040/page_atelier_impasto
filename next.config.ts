import type { NextConfig } from "next";

// Supabase Storage 공개 이미지 (관리자 업로드 사진) — next/image 최적화 허용
const supabaseHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

// 키가 없으면 앱은 목업 모드(코드 초기값·브라우저 저장값)로 돈다. 새로 clone 한 PC 에서 .env.local 을
// 빠뜨리면 DB 내용 대신 예전 기본값이 보이므로 터미널에서도 바로 알 수 있게 알린다.
if (!supabaseHost && process.env.NODE_ENV !== "production") {
  console.warn(
    "\n⚠  Supabase 키(NEXT_PUBLIC_SUPABASE_URL · NEXT_PUBLIC_SUPABASE_ANON_KEY)가 없습니다 → 목업 모드로 실행합니다.\n" +
      "   DB 내용(전시 작품·렌더링 설정·관리자 저장값)이 아니라 코드 초기값이 보입니다.\n" +
      "   프로젝트 루트에 .env.local 을 만들고(.env.example 참고) 개발 서버를 다시 시작하세요.\n",
  );
}

const nextConfig: NextConfig = {
  // 공개 페이지: 서버에서 그리고 `use cache` + 태그로 캐시 (관리자 저장·댓글 시 해당 태그만 갱신)
  cacheComponents: true,
  partialPrefetching: true,
  // JS 를 실행하지 않는 미리보기 로봇에게는 메타 태그를 스트리밍하지 않고 <head> 에 바로 넣는다.
  // 기본 목록 + 카카오톡·다음 (Yeti = 네이버 는 기본 목록에 있음)
  htmlLimitedBots:
    /[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|kakaotalk-scrap|Daumoa|Daum/i,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: supabaseHost ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }] : [],
  },
  // .wgsl 셰이더 파일을 문자열로 import (Turbopack: raw / webpack: asset/source)
  turbopack: {
    rules: {
      "*.wgsl": { type: "raw" },
    },
  },
  webpack: (config) => {
    config.module.rules.push({ test: /\.wgsl$/, type: "asset/source" });
    return config;
  },
  async redirects() {
    return [
      // 예전 공유 이미지 주소(2026-12-19 하루 사용) — 이미 공유된 미리보기가 다시 받으러 오면 새 주소(/og)로
      { source: "/opengraph-image", destination: "/og", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        // wasm 은 파일이 바뀔 때만 다시 받도록 짧게 캐시 (빌드마다 내용이 같으면 ETag 로 재사용)
        source: "/wasm/:file*",
        headers: [
          { key: "Content-Type", value: "application/wasm" },
          { key: "Cache-Control", value: "public, max-age=3600, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
