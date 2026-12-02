import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LessonPlayer from "@/components/learn/LessonPlayer";
import { getCourse } from "@/lib/queries/public";

export const metadata: Metadata = { title: "강의실", robots: { index: false } };
// 로그인 전용 화면 — 미리 만들지 않고 요청 때 그린다
export const instant = false;

export default async function LearnPage({ params }: { params: Promise<{ slug: string; lessonId: string }> }) {
  const { slug, lessonId } = await params;
  const course = await getCourse(slug);
  if (!course || course.type !== "online") notFound();
  return <LessonPlayer course={course} lessonId={lessonId} />;
}
