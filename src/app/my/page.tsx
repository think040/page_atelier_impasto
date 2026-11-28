import type { Metadata } from "next";
import MyPage from "@/components/auth/MyPage";

export const metadata: Metadata = { title: "내 강의실" };

export default function Page() {
  return <MyPage />;
}
