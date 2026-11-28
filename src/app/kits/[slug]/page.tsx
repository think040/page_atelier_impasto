import KitDetail from "@/components/class/KitDetail";

export default async function KitPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <KitDetail slug={slug} />;
}
