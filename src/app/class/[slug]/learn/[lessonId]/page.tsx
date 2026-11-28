import LessonPlayer from "@/components/learn/LessonPlayer";

export default async function LearnPage({ params }: { params: Promise<{ slug: string; lessonId: string }> }) {
  const { slug, lessonId } = await params;
  return <LessonPlayer slug={slug} lessonId={lessonId} />;
}
