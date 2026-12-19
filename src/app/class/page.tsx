import type { Metadata } from "next";
import ClassList from "@/components/class/ClassList";
import JsonLd from "@/components/seo/JsonLd";
import { getCourses, getKits, getSeatCounts } from "@/lib/queries/public";
import { breadcrumbLd, courseListLd, og } from "@/lib/seo";
import { ogDefaultImage } from "@/lib/og-default";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "클래스",
    description: "화실에서 만나는 임파스토 오프라인 클래스와 집에서 보는 온라인 VOD, 그리고 DIY 키트",
    alternates: { canonical: "/class" },
    openGraph: og({ url: "/class" }, await ogDefaultImage()),
  };
}

export default async function ClassPage() {
  const [courses, kits, seats] = await Promise.all([getCourses(), getKits(), getSeatCounts()]);
  return (
    <>
      <JsonLd
        data={[
          courseListLd(courses),
          breadcrumbLd([
            { name: "홈", path: "/" },
            { name: "클래스", path: "/class" },
          ]),
        ]}
      />
      <ClassList courses={courses} kits={kits} seats={seats} />
    </>
  );
}
