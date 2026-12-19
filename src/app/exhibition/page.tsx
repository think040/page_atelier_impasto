import type { Metadata } from "next";
import SiteData from "@/components/site/SiteData";
import GalleryView from "@/components/three/GalleryView";
import { getExhibitionArtworks, getSiteInfo, getSiteSettings } from "@/lib/queries/public";
import { og } from "@/lib/seo";
import { ogDefaultImage } from "@/lib/og-default";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "전시실",
    description: "긴 복도를 따라 걸으며 감상하는 3D 전시실 — 손끝의 기록. 임파스토 유화 아홉 점",
    alternates: { canonical: "/exhibition" },
    openGraph: og({ url: "/exhibition" }, await ogDefaultImage()),
  };
}

export default async function ExhibitionPage() {
  const [artworks, settings, info] = await Promise.all([getExhibitionArtworks(), getSiteSettings(), getSiteInfo()]);
  return (
    <>
      {/* 3D 캔버스는 화면 낭독기·검색 로봇이 읽지 못하므로 같은 작품 정보를 글로도 제공 */}
      <section className="sr-only" aria-label="전시 작품 목록">
        <h1>전시실 · 손끝의 기록</h1>
        <h2>전시 작품 목록</h2>
        <p>
          {info.artist} 작가의 임파스토 유화 {artworks.length}점을 3D 복도에서 감상하는 전시입니다.
        </p>
        <ol>
          {artworks.map((a) => (
            <li key={a.id}>
              <h3>{a.title}</h3>
              <p>
                {a.year} · {a.medium} · {a.widthCm}×{a.heightCm}cm
              </p>
              {a.note && <p>{a.note}</p>}
            </li>
          ))}
        </ol>
      </section>
      <SiteData value={{ settings, artworks }}>
        <GalleryView info={info} />
      </SiteData>
    </>
  );
}
