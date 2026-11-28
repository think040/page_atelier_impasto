// 도메인 타입. 3단계에서 Supabase 테이블과 1:1 로 맞춘다 (supabase/migrations).

export type Role = "student" | "instructor";

export interface Profile {
  id: string;
  name: string;
  avatar?: string;
  role: Role;
  provider: "kakao" | "google" | "mock";
}

export type CourseType = "online" | "offline";

/** 오프라인 회차 일정 */
export interface Schedule {
  date: string; // YYYY-MM-DD
  start: string; // HH:mm
  end: string; // HH:mm
  place: string;
}

export interface Lesson {
  id: string;
  title: string;
  /** 온라인: 영상 길이(분) / 오프라인: 회차 시간(분) */
  durationMin: number;
  /** 결제 전 미리보기 */
  preview: boolean;
  /** 온라인: Mux playback id (3단계에서 업로드 후 채워짐) */
  muxPlaybackId?: string;
  /** 오프라인: 날짜·시간·장소 */
  schedule?: Schedule;
  note?: string;
}

export interface Section {
  id: string;
  title: string;
  lessons: Lesson[];
}

export interface Course {
  id: string;
  slug: string;
  type: CourseType;
  title: string;
  subtitle: string;
  summary: string;
  price: number;
  thumbnail: string;
  /** 이미지형 상세페이지 (세로로 이어 붙여 보여준다) */
  detailImages: string[];
  level: "입문" | "초급" | "중급";
  /** 오프라인 정원 */
  capacity?: number;
  /** 오프라인 기본 장소 */
  place?: string;
  kitIds: string[];
  sections: Section[];
  published: boolean;
  createdAt: string;
}

export interface Kit {
  id: string;
  slug: string;
  name: string;
  price: number;
  stock: number;
  thumbnail: string;
  detailImages: string[];
  description: string;
  contents: string[];
  published: boolean;
}

export interface Comment {
  id: string;
  userId: string;
  userName: string;
  body: string;
  createdAt: string;
}

export interface StudentWork {
  id: string;
  image: string;
  title: string;
  studentName: string;
  courseTitle: string;
  caption: string;
  likes: number;
  likedBy: string[];
  comments: Comment[];
  published: boolean;
  createdAt: string;
}

export interface CartItem {
  kind: "course" | "kit";
  id: string;
  qty: number;
  /** 오프라인 강의: 선택한 회차(첫 레슨 기준) — 비어 있으면 전체 과정 */
  scheduleId?: string;
}

export interface Order {
  id: string;
  userId: string;
  items: CartItem[];
  amount: number;
  status: "ready" | "paid" | "canceled";
  createdAt: string;
}

export interface Enrollment {
  userId: string;
  courseId: string;
  createdAt: string;
}

export interface LessonProgress {
  userId: string;
  lessonId: string;
  done: boolean;
}
