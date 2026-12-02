import type { Metadata } from "next";
import AdminPage from "@/components/admin/AdminPage";
import SiteData from "@/components/site/SiteData";
import { getExhibitionArtworks, getSiteSettings } from "@/lib/queries/public";

export const metadata: Metadata = { title: "관리자", robots: { index: false } };

export default async function Page() {
  const [settings, artworks] = await Promise.all([getSiteSettings(), getExhibitionArtworks()]);
  return (
    <SiteData value={{ settings, artworks }}>
      <AdminPage />
    </SiteData>
  );
}
