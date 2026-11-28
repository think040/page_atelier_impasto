import type { Metadata } from "next";
import AdminPage from "@/components/admin/AdminPage";

export const metadata: Metadata = { title: "관리자", robots: { index: false } };

export default function Page() {
  return <AdminPage />;
}
