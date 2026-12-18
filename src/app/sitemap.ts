import type { MetadataRoute } from "next";
import { getCourses, getKits } from "@/lib/queries/public";
import { absUrl } from "@/lib/seo";

/** 공개된 클래스·키트를 DB 에서 읽어 만든다 (데이터 캐시를 함께 쓰므로 관리자가 저장하면 같이 갱신) */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [courses, kits] = await Promise.all([getCourses(), getKits()]);
  const latest = (dates: (string | undefined)[]) =>
    dates.filter(Boolean).sort().at(-1) ?? undefined;

  return [
    { url: absUrl("/"), changeFrequency: "monthly", priority: 1 },
    { url: absUrl("/class"), lastModified: latest(courses.map((c) => c.updatedAt)), changeFrequency: "weekly", priority: 0.9 },
    { url: absUrl("/exhibition"), changeFrequency: "monthly", priority: 0.7 },
    { url: absUrl("/community"), changeFrequency: "weekly", priority: 0.6 },
    { url: absUrl("/privacy"), changeFrequency: "yearly", priority: 0.2 },
    ...courses.map((c) => ({
      url: absUrl(`/class/${c.slug}`),
      lastModified: c.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
      images: [absUrl(c.thumbnail)],
    })),
    ...kits.map((k) => ({
      url: absUrl(`/kits/${k.slug}`),
      lastModified: k.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
      images: [absUrl(k.thumbnail)],
    })),
  ];
}
