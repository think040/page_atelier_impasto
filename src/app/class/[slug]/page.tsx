import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import CourseDetail from "@/components/class/CourseDetail";
import DetailSkeleton from "@/components/class/DetailSkeleton";
import JsonLd from "@/components/seo/JsonLd";
import { getCourse, getCourses, getKits, getSeatCounts } from "@/lib/queries/public";
import { breadcrumbLd, clip, courseLd, og } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

/** 공개된 클래스는 빌드 때 미리 만든다. 새로 공개된 클래스는 첫 방문 때 만들어져 캐시된다 */
export async function generateStaticParams() {
  const courses = await getCourses();
  return courses.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = await getCourse(slug);
  // 없는 주소: 검색 로봇은 메타데이터를 먼저 기다리므로 여기서 404 를 내면 상태 코드가 404 가 된다
  if (!c) notFound();
  const description = clip(`${c.subtitle}. ${c.summary}`);
  return {
    title: c.title,
    description,
    alternates: { canonical: `/class/${c.slug}` },
    openGraph: og({ title: c.title, description, url: `/class/${c.slug}` }, { ownImage: true }),
  };
}

/**
 * params 는 Suspense 안(CourseContent)에서 읽는다 → 모든 클래스가 함께 쓰는 공통 화면(App Shell)을 미리 만들어 두고,
 * 링크를 누르면 바로 그 틀을 보여 준 뒤 내용이 채워진다. 빌드 때 만든 주소(generateStaticParams)는 내용까지 미리 만들어져 있다.
 */
export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <CourseContent params={params} />
    </Suspense>
  );
}

/** 주소(slug)에 따라 달라지는 부분 — Suspense 안에서 params 를 읽는다 */
async function CourseContent({ params }: Props) {
  const { slug } = await params;
  const [course, kits, seats] = await Promise.all([getCourse(slug), getKits(), getSeatCounts()]);
  if (!course) notFound();

  return (
    <>
      <JsonLd
        data={[
          courseLd(course),
          breadcrumbLd([
            { name: "홈", path: "/" },
            { name: "클래스", path: "/class" },
            { name: course.title, path: `/class/${course.slug}` },
          ]),
        ]}
      />
      <CourseDetail course={course} kits={kits} seats={seats} />
    </>
  );
}
