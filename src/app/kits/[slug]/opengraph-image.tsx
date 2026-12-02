import { getKit } from "@/lib/queries/public";
import { ogJpeg } from "@/lib/og-image";

export const alt = "로그아웃 아틀리에 DIY 키트 사진";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const k = await getKit(slug);
  return ogJpeg(k?.thumbnail ?? "/og-default.jpg");
}
