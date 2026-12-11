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
  /** 온라인: 영상 상태 (Mux 식별자는 서버만 안다 — 재생은 서버가 서명 토큰과 함께 넘겨줌) */
  videoStatus?: "none" | "waiting" | "processing" | "ready" | "errored";
  /** @deprecated 1단계 목업 필드. 3-4 부터 쓰지 않음 */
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
  /** 온라인 수강 기간(일). 없으면 제한 없음 — 결제·수강권 부여 시점부터 */
  accessDays?: number;
  kitIds: string[];
  sections: Section[];
  published: boolean;
  createdAt: string;
  /** 마지막 수정 (sitemap lastModified) */
  updatedAt?: string;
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
  updatedAt?: string;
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
  /** 주문 시점 스냅샷 (3-5 결제에서 저장) */
  title?: string;
  unitPrice?: number;
}

export interface Order {
  id: string;
  userId: string;
  items: CartItem[];
  amount: number;
  status: "ready" | "paid" | "canceled" | "failed";
  createdAt: string;
  orderName?: string;
  shipping?: { name: string; phone: string; postcode: string; address: string; detail: string; memo?: string } | null;
  method?: string | null;
  failureMessage?: string | null;
  buyerName?: string;
  /** 환불 방식: toss = 토스 결제 취소, manual = 관리자 직접 환불 */
  refundMethod?: "toss" | "manual" | null;
  cancelReason?: string | null;
  canceledAt?: string | null;
}

export interface Enrollment {
  userId: string;
  courseId: string;
  createdAt: string;
  /** 오프라인 회차 */
  lessonId?: string;
  /** 수강 만료 (없으면 제한 없음) */
  expiresAt?: string | null;
  /** order = 결제, admin = 관리자 부여 */
  source?: "order" | "admin";
  orderId?: string | null;
  note?: string | null;
}

export interface LessonProgress {
  userId: string;
  lessonId: string;
  done: boolean;
}
