import type { Metadata } from "next";
import ClassList from "@/components/class/ClassList";

export const metadata: Metadata = {
  title: "클래스",
  description: "화실에서 만나는 오프라인 클래스와 집에서 보는 온라인 VOD, 그리고 DIY 키트",
};

export default function ClassPage() {
  return <ClassList />;
}
