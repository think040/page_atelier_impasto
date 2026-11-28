import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
