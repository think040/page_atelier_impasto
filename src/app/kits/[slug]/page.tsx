import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import KitDetail from "@/components/class/KitDetail";
import DetailSkeleton from "@/components/class/DetailSkeleton";
import JsonLd from "@/components/seo/JsonLd";
import { getCourses, getKit, getKits } from "@/lib/queries/public";
import { breadcrumbLd, clip, og, productLd } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  const kits = await getKits();
  return kits.map((k) => ({ slug: k.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const k = await getKit(slug);
  // 없는 주소: 검색 로봇은 메타데이터를 먼저 기다리므로 여기서 404 를 내면 상태 코드가 404 가 된다
  if (!k) notFound();
  const description = clip(`${k.description} 구성: ${k.contents.join(", ")}`);
  return {
    title: `${k.name} · DIY 키트`,
    description,
    alternates: { canonical: `/kits/${k.slug}` },
    openGraph: og({ title: k.name, description, url: `/kits/${k.slug}` }, { ownImage: true }),
  };
}

/**
 * params 는 Suspense 안(KitContent)에서 읽는다 → 모든 클래스가 함께 쓰는 공통 화면(App Shell)을 미리 만들어 두고,
 * 링크를 누르면 바로 그 틀을 보여 준 뒤 내용이 채워진다. 빌드 때 만든 주소(generateStaticParams)는 내용까지 미리 만들어져 있다.
 */
export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <KitContent params={params} />
    </Suspense>
  );
}

/** 주소(slug)에 따라 달라지는 부분 — Suspense 안에서 params 를 읽는다 */
async function KitContent({ params }: Props) {
  const { slug } = await params;
  const [kit, courses] = await Promise.all([getKit(slug), getCourses()]);
  if (!kit) notFound();
  const using = courses.filter((c) => c.kitIds.includes(kit.id));

  return (
    <>
      <JsonLd
        data={[
          productLd(kit),
          breadcrumbLd([
            { name: "홈", path: "/" },
            { name: "클래스", path: "/class" },
            { name: kit.name, path: `/kits/${kit.slug}` },
          ]),
        ]}
      />
      <KitDetail kit={kit} courses={using} />
    </>
  );
}
