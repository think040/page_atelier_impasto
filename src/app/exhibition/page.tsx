import type { Metadata } from "next";
import GalleryView from "@/components/three/GalleryView";

export const metadata: Metadata = {
  title: "전시실",
  description: "긴 복도를 따라 걸으며 감상하는 3D 전시실 — 손끝의 기록",
};

export default function ExhibitionPage() {
  return <GalleryView />;
}
