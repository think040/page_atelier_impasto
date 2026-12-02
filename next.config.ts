import type { NextConfig } from "next";

// Supabase Storage 공개 이미지 (관리자 업로드 사진) — next/image 최적화 허용
const supabaseHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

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
