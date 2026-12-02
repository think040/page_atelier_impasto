import type { MetadataRoute } from "next";
import { absUrl, allowIndexing } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  if (!allowIndexing) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // 로그인 전용·결제·내부 경로는 검색 대상이 아님
      disallow: ["/admin", "/my", "/cart", "/login", "/payments", "/auth", "/api", "/class/*/learn/"],
    },
    sitemap: absUrl("/sitemap.xml"),
  };
}
