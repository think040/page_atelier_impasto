import type { Metadata } from "next";
import CommunityGrid from "@/components/community/CommunityGrid";
import { getCommunityWorks } from "@/lib/queries/public";
import { og } from "@/lib/seo";

export const metadata: Metadata = {
  title: "수강생 갤러리",
  description: "수강생들이 화실과 집에서 완성한 임파스토 작품. 강사가 골라 올립니다.",
  alternates: { canonical: "/community" },
  openGraph: og({ url: "/community" }),
};

export default async function CommunityPage() {
  const works = await getCommunityWorks();
  return <CommunityGrid works={works} />;
}
