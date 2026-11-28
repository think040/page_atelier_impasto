import type { Metadata } from "next";
import CommunityGrid from "@/components/community/CommunityGrid";

export const metadata: Metadata = {
  title: "수강생 갤러리",
  description: "수강생들이 화실과 집에서 완성한 작품. 강사가 골라 올립니다.",
};

export default function CommunityPage() {
  return <CommunityGrid />;
}
