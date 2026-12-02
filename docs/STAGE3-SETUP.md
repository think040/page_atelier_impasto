# 3단계 연결 설정 가이드

> 키를 넣기 전에도 사이트는 **목업 모드**(localStorage·체험 계정)로 그대로 동작한다.
> `.env.local` 에 Supabase 값이 들어가면 자동으로 **Supabase 모드**로 바뀐다.

---

## 3-1 · Supabase + 카카오 로그인

### ① Supabase 프로젝트 만들기
1. https://supabase.com/dashboard → **New project** (리전: Northeast Asia (Seoul) 권장)
2. **Project Settings › API** 에서 세 값을 복사

| 환경 변수 | 위치 | 공개 여부 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | 공개 가능 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key (또는 publishable key `sb_publishable_…`) | 공개 가능 (RLS 가 지켜 줌) |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key (또는 secret key `sb_secret_…`) | **서버 전용 · 절대 공개 금지** |

3. 프로젝트 폴더의 `.env.example` 을 `.env.local` 로 복사하고 값을 채운다 (`.env.local` 은 git 에 올라가지 않음).

### ② 테이블 만들기 (둘 중 하나)
- **SQL Editor 로 (간단)**: 아래 파일을 **순서대로** 열어 내용을 붙여 넣고 Run
  1. `supabase/migrations/20261202000000_core_schema.sql` — 테이블·보안 규칙(RLS)
  2. `supabase/migrations/20261202010000_storage.sql` — 이미지 버킷 `site-images`
  3. `supabase/seed.sql` — 샘플 클래스·키트·수강생 작품·전시 작품 (다시 실행해도 안전)
  4. `supabase/migrations/20261203000000_admin_save_course.sql` — 관리자 클래스 저장 함수 (3-3)
  5. `supabase/migrations/20261203010000_mux.sql` — 레슨 영상 열 + 열 단위 권한 + 저장 함수 갱신 (3-4). **이걸 실행하기 전에는 클래스 페이지가 `video_status does not exist` 오류**
  6. `supabase/migrations/20261203020000_payments.sql` — 주문 열 + 결제 완료·환불 함수 (3-5)
- **Supabase CLI 로**: `npx supabase login` → `npx supabase link --project-ref <프로젝트 ID>` → `npm run db:push` → `npm run db:seed`

샘플 데이터를 바꾸면 `npm run db:seed-sql` 로 `seed.sql` 을 다시 만든다.

### ③ 카카오 로그인
1. https://developers.kakao.com → 내 애플리케이션 → 앱 만들기 (또는 기존 앱 재사용)
2. **앱 키** › REST API 키 복사
3. **카카오 로그인** › 활성화 ON
   - **Redirect URI** 에 추가: `https://<프로젝트 ID>.supabase.co/auth/v1/callback`
   - **보안** › Client Secret 생성 · 활성화 → 값 복사
4. **동의 항목**: 닉네임(필수) · 프로필 사진(선택). 이메일은 요청하지 않는다 (비즈앱 전환 필요해서)
5. Supabase **Authentication › Sign In / Providers › Kakao**: 켜고 REST API 키(Client ID)·Client Secret 입력
6. Supabase **Authentication › URL Configuration**
   - Site URL: `http://localhost:3000` (배포 후 운영 주소로 변경)
   - Redirect URLs 에 추가: `http://localhost:3000/auth/callback` (배포 후 `https://<운영 주소>/auth/callback` 도)

### ④ 강사 계정 지정
카카오로 한 번 로그인한 뒤 SQL Editor 에서:
```sql
-- 1) 가입한 회원 확인 (name = 카카오 닉네임, 방금 로그인한 계정이 맨 위)
select id, name, role, created_at from public.profiles order by created_at desc;

-- 2) 강사로 지정 — 닉네임은 겹칠 수 있으니 1)에서 확인한 id 로 지정
update public.profiles set role = 'instructor' where id = '<위에서 확인한 id>';
```
닉네임은 사이트의 `/login`(「○○ 님으로 로그인되어 있어요」)·`/my`(「○○ 님의 강의실」) 화면에서도 보인다.
역할은 화면에서 바꿀 수 없다 (회원은 이름·사진만 수정 가능하게 막혀 있음).

### 확인할 것
- `npm run dev` → `/login` 에 **체험 계정 버튼이 사라지고** 카카오 버튼만 보이면 Supabase 모드
- 카카오 로그인 → 원래 보던 페이지로 돌아옴, 헤더에 「내 강의실」
- 강사 지정 후 다시 들어가면 헤더에 「관리자」

---

## 문제 해결 (겪은 것)

| 증상 | 원인 | 해결 |
|---|---|---|
| 카카오 로그인 시 「등록하지 않은 리다이렉트 URI를 사용해 인가 코드를 요청했습니다」(KOE006) | 카카오 앱에 Supabase 콜백 주소가 등록되지 않음 (다른 앱·다른 REST API 키에 등록한 경우 포함) | Supabase 에 넣은 REST API 키가 있는 **같은 앱**의 Redirect URI 에 `https://<프로젝트 ID>.supabase.co/auth/v1/callback` 을 정확히 추가 |
| 카카오 Redirect URI 와 Supabase Redirect URLs 를 헷갈림 | 두 곳에 넣는 주소가 다름 | 카카오 ← Supabase 주소(`…supabase.co/auth/v1/callback`) · Supabase ← 사이트 주소(`http://localhost:3000/auth/callback`) |
| 강사 닉네임을 모름 | — | SQL Editor `select id, name, role from public.profiles order by created_at desc;` 또는 사이트 `/login`·`/my` 화면. 지정은 **id 로** (닉네임은 겹칠 수 있음) |
| 개발 서버에서 `settingsStore.hydrate is not a function` (+ 같이 뜨는 `Could not validate instant`) | 설정 스토어를 globalThis 에 하나만 두는데, 켜져 있던 개발 서버가 **예전 코드로 만든 인스턴스**를 계속 씀 (프로덕션 빌드는 정상) | `settings.ts` 에서 예전 인스턴스를 새 클래스로 갈아 끼우도록 수정함. 그래도 나면 개발 서버 재시작 |
| 개발 서버 `Route "/class/[slug]": Next.js encountered URL data during prerendering` (Instant) | 상세 페이지가 `params` 를 Suspense 밖에서 읽어서, 모든 클래스가 함께 쓰는 공통 화면을 미리 만들 수 없음 (개발 중에만 뜨는 점검 경고, 빌드는 통과) | 클래스·키트 상세에서 `params` 읽기를 `<Suspense fallback={<DetailSkeleton />}>` 안으로 옮김. 없는 주소의 404 는 `generateMetadata` 에서 `notFound()` → 브라우저·로봇 모두 404 |
| `Route "/payments/orders/[orderNo]": Next.js encountered the unstable value Date.now() while prerendering` (Blocking Route) | 공통 화면을 미리 만드는 중에도 `cookies()` 가 풀리는데, Supabase 로그인 확인이 세션 만료를 `Date.now()` 로 비교함 (<참고2> 에서 겪었던 문제 — 서버 클라이언트를 옮기며 대응 한 줄을 빠뜨림) | `src/lib/supabase/server.ts` 의 `createClient()` 에 `await connection()` 추가 → 로그인 사용자 화면은 요청 시점에 그림 |
| 개발 서버(3000)에서 페이지가 초당 여러 번 새로고침 (`[HMR] connected → [Fast Refresh] rebuilding` 반복) | `next.config.ts` 변경(3-2 `cacheComponents`) 전에 켜 둔 개발 서버 | 개발 서버 종료(Ctrl+C) 후 `npm run dev` 다시 실행 |

---

## 진행 기록 (2026-12-02 기준)

### 3-1 · Supabase + 카카오 로그인 ✅
- **데이터베이스** (`supabase/migrations/`)
  - `20261202000000_core_schema.sql`: 회원(profiles, 가입 시 자동 생성) · 클래스(courses/sections/lessons) · DIY 키트(kits, course_kits) · 수강생 갤러리(student_works, work_likes, work_comments) · 주문·수강(orders, enrollments, lesson_progress) · 사이트 설정(site_settings) · 전시 작품(exhibition_artworks)
  - 보안 규칙(RLS): 공개된 것만 누구나 읽기 · 강사만 콘텐츠 쓰기 · 회원은 이름·사진만 수정(역할 변경 불가) · 주문·수강 등록은 결제 서버 코드만 · 댓글은 로그인 회원이 본인 이름으로 공개 작품에만
  - `20261202010000_storage.sql`: 이미지 버킷 `site-images` (누구나 보기, 강사만 올리기, WebP/JPEG/PNG 10MB)
  - `supabase/seed.sql`: 샘플 클래스 4 · 레슨 21 · 키트 3 · 수강생 작품 10 · 전시 작품 9 (`npm run db:seed-sql` 로 다시 생성, 여러 번 실행해도 안전)
  - 샘플 좋아요 수·댓글은 실제 회원이 필요해서 넣지 않음 → 0부터 시작
- **로그인**: 카카오 → Supabase → `/auth/callback` → 원래 보던 페이지. `/my`·`/admin`·`/payments` 는 로그인 필요
- **목업 자동 전환**: `.env.local` 에 Supabase 값이 없으면 1단계 목업(체험 계정), 있으면 실제 로그인
- **검증**
  - 메모리 Postgres(PGlite)에서 SQL 적용 + 권한 시나리오 27개 확인 (익명 쓰기 거부, 수강생 역할 변경 거부, 남의 이름 댓글 거부, 주문 직접 생성 거부 등)
  - 사용자 환경에서 Supabase 연결·카카오 로그인·강사 지정 완료

### 3-2 · 공개 페이지 서버 렌더링 + 검색 최적화 ✅
- **서버에서 그리는 페이지**: `/class` · `/class/[slug]` · `/kits/[slug]` · `/community` · `/exhibition` · 홈 클래스 미리보기 — 첫 HTML 에 내용이 모두 들어감
- **캐시**: `next.config.ts` 에 `cacheComponents` 를 켬. 데이터는 1시간 캐시(태그 `courses`·`kits`·`community`·`artworks`), 클래스·키트 상세는 빌드 때 미리 생성
- **검색 최적화**
  - 페이지별 제목·설명·canonical, 공유 이미지(상세는 썸네일 → 1200×630 JPEG, 기본은 `public/og-default.jpg`)
  - 구조화 데이터(JSON-LD): Course(오프라인 회차 일정 포함) · Product(가격·재고) · BreadcrumbList · ItemList
  - `sitemap.xml`(DB 의 공개 클래스·키트) · `robots.txt` · 로그인 전용 화면 noindex · 한국어 404 페이지
  - 전시실: 3D 화면 대신 읽을 수 있는 작품 목록을 서버 HTML 에 제공 (화면 낭독기·검색 로봇용)
  - 카카오톡·다음 미리보기 로봇에게 메타 태그를 바로 보냄 (`htmlLimitedBots`)
  - 검색 노출은 `NEXT_PUBLIC_ALLOW_INDEXING` 으로 제어 — **지금은 꺼짐**(모든 페이지 noindex, robots.txt 전체 차단)
- **수강생 갤러리**: 좋아요·댓글·삭제가 Supabase 에 저장되고 쓴 사람에게 바로 반영
- **검증 (프로덕션 빌드)**
  - HTML 에 본문·메타·구조화 데이터 포함, 데이터는 Supabase 에서 옴, 상세 공유 이미지 JPEG 정상
  - 없는 주소: 검색 로봇은 404, 일반 브라우저는 200 + noindex (미리 만든 화면을 먼저 보내는 방식의 한계)
  - 실제 로그인으로 좋아요 0→1→0, 댓글 작성·삭제 확인 (테스트 데이터 남기지 않음), 콘솔 에러 없음

### 3-3 · 관리자 저장 ✅ (SQL 1개 실행 필요)
- **실행할 SQL**: Supabase SQL Editor 에서 `supabase/migrations/20261203000000_admin_save_course.sql` 을 실행 — 클래스(섹션·레슨·함께 파는 키트 포함)를 한 번에 저장하는 함수. 실행 전에는 클래스 저장 시 이 파일을 실행하라는 안내가 나옴
- **저장 위치**
  | 관리자 탭 | 저장 위치 | 반영되는 공개 페이지 |
  |---|---|---|
  | 클래스 | courses · sections · lessons · course_kits (함수 하나로 전부 성공/전부 취소) | 클래스 목록·상세, 홈 미리보기, sitemap |
  | DIY 키트 | kits | 키트 상세, 클래스 목록·상세 |
  | 수강생 작품 | student_works (댓글 삭제 포함) | 수강생 갤러리 |
  | 전시 작품 | exhibition_artworks + 사진은 Storage `site-images/artworks` (입력이 멈추고 0.7초 뒤 자동 저장) | 전시실 |
  | 렌더링 (저장 버튼) | site_settings `scene` | 아틀리에 3D · 전시실 3D |
  | 렌더링 프리셋 | site_settings `presets.hero` · `presets.gallery` | (★ = 렌더링 설정을 한 번도 저장하지 않았을 때 방문자가 보는 값) |
  | 주문 | orders 읽기 (3-5 결제 후 채워짐) | — |
- **사진 업로드**: 브라우저에서 WebP 로 줄여 Storage 에 올림 (대표 이미지 1600px · 상세 1200px · 전시 작품 2048px). 바꾸기 전 사진 파일은 지우지 않음 → 필요하면 Supabase › Storage › site-images 에서 정리
- **바뀐 점**
  - 렌더링 설정은 이제 **모든 방문자에게 적용**됨 (예전: 관리자 브라우저에만 저장)
  - 프리셋 저장·★ 지정을 **배포 사이트에서도** 할 수 있음 (예전: 개발 서버 전용)
  - 「샘플 데이터 초기화」 버튼은 목업 모드에서만 보임
  - 저장하면 바뀐 데이터의 캐시만 갱신 → 공개 페이지에 바로 반영
- **검증 (프로덕션 빌드, 실제 강사 계정)**
  - 관리자 목록이 DB 에서 옴 (수강생 작품 10 = 공개 9 + 비공개 1, 비공개는 강사만 보임)
  - 키트 비공개 → 키트 페이지 "찾을 수 없어요" + 클래스 목록에서 빠짐 → 다시 공개 → 둘 다 복구
  - 전시 작품 제목 수정 → "저장 중…" → "저장됨" → 전시실 HTML 반영 → 원래 제목으로 되돌림
  - 렌더링 탭 처음 열 때 "저장 안 됨" 표시 없음, 아틀리에·전시실 3D 정상, 콘솔 에러 없음
  - 클래스 저장 함수는 메모리 Postgres(PGlite)에서 확인: 강사만 호출 가능, 추가·순서 변경·삭제 반영, 잘못된 값이면 전체 취소
  - **실제 DB 에서 확인 못 한 것**: 클래스 저장(위 SQL 실행 후 가능), 렌더링 설정·프리셋 저장(실행하면 방문자 화면이 바뀌어 테스트로 저장하지 않음), 사진 업로드(테스트 파일이 Storage 에 남아서 하지 않음)

### 3-4 · Mux 동영상 (코드 완료 · SQL 실행 + Mux 키 필요)
- **설정 순서**
  1. Supabase SQL Editor 에서 `supabase/migrations/20261203010000_mux.sql` 실행 (경고가 떠도 실행 — 열 추가·권한 설정·함수 갱신이며 데이터를 지우지 않음)
  2. https://dashboard.mux.com 로그인 → 사용할 Environment 선택 (<참고2> 에서 쓰던 계정·환경을 그대로 써도 됨 — 영상은 레슨 id 로 구분)
  3. **Settings › Access Tokens** → Generate new token → 권한 **Mux Video: Read + Write** → `MUX_TOKEN_ID` · `MUX_TOKEN_SECRET`
  4. **Settings › Signing Keys** → Generate new key (Video) → `MUX_SIGNING_KEY_ID` · `MUX_SIGNING_PRIVATE_KEY`(base64 문자열 한 줄 그대로)
  5. `.env.local` 에 넣고 **개발 서버 재시작** (서버 전용 값이라 재시작해야 읽힘)
  6. 웹훅은 배포 후(3-6): **Settings › Webhooks** → URL `https://<배포 주소>/api/webhooks/mux` → Signing Secret → `MUX_WEBHOOK_SECRET`. 로컬에서는 Mux 가 localhost 로 보낼 수 없으므로 비워 둠 — 관리자 화면이 Mux 에 직접 상태를 물어봄
- **동작**
  - 관리자 › 클래스 › 편집 › 온라인 레슨의 「영상 올리기」 → 서버가 Mux 업로드 주소 발급(강사 확인) → 브라우저가 Mux 로 바로 업로드(최대 5GB) → Mux 처리(몇 분) → 「재생 가능」. 처리 중에는 5초→2분 간격으로 최대 8번 자동 확인, 「상태 확인」 버튼도 있음
  - 새로 추가한 레슨은 **저장한 뒤** 영상을 올릴 수 있음. 「영상 교체」 시 이전 영상은 Mux 에서 삭제, 「빼기」·레슨 삭제·클래스 삭제 때도 Mux 영상 삭제
  - 영상 길이(분)는 Mux 가 알려 준 실제 길이로 자동 갱신
  - **서명 재생**: Mux 식별자(playback id)는 브라우저가 DB 에서 읽을 수 없음(열 권한). 강의실이 서버에 요청 → ① 공개 클래스의 미리보기 레슨(로그인 불필요) ② 수강 등록한 회원 ③ 강사만 3시간짜리 재생 토큰을 받음. 결제한 수강생은 클래스가 비공개로 바뀌어도 계속 볼 수 있음
  - 강의 상세: 영상이 없는 온라인 레슨에 「준비 중」 표시
  - 강의실 「수강 완료」 → lesson_progress 에 저장, 내 강의실 → 실제 수강 등록·진도·주문 내역
- **검증**
  - PGlite: 브라우저 권한으로 playback id 읽기·쓰기·영상 상태 변경 모두 거부, 클래스를 저장해도 영상 연결 유지, service role 만 갱신 가능
  - 웹훅: 서명이 없거나 틀린 요청은 401
  - 타입 검사·빌드(목업 모드) 통과
  - **실제 연결 확인 (2026-12-03)**: SQL 실행·Mux 키 4개 입력(웹훅 시크릿은 배포 때). 사용자가 「집에서 시작하는 나이프 페인팅」 첫 레슨에 영상을 올림 → 「재생 가능」, 길이 75.6초 → 1분으로 자동 갱신, 강의 상세의 「준비 중」은 나머지 7개 레슨에만 표시. 강사 계정으로 강의실 재생 확인(2.5초 재생). **서명 재생 확인**: playback id 만으로 요청 403, 서버 발급 토큰 200, 위조 토큰 403, 토큰 없는 썸네일 403
  - **아직 확인 못 한 것**: 로그아웃 상태·수강 안 한 계정의 재생 거부(다른 계정 필요 — 로그아웃하고 미리보기 레슨은 재생, 다른 레슨은 로그인 안내가 나오는지 직접 확인 권장), 웹훅(배포 후)

### 3-5 · 토스페이먼츠 결제 (코드 완료 · SQL 실행 + 토스 키 필요)
- **설정 순서**
  1. Supabase SQL Editor 에서 `supabase/migrations/20261203020000_payments.sql` 실행 (경고가 떠도 실행 — 주문 열 추가 + 결제 완료·환불 함수, 데이터를 지우지 않음)
  2. https://developers.tosspayments.com → 개발자센터 › **API 키** › **결제위젯 연동 키**의 테스트 키 (<참고2> 에서 쓰던 키 재사용 가능)
     - `NEXT_PUBLIC_TOSS_CLIENT_KEY` = `test_gck_…` (클라이언트 키 — 브라우저에 공개돼도 되는 값)
     - `TOSS_SECRET_KEY` = `test_gsk_…` (시크릿 키 — 서버 전용)
     - ⚠ 「API 개별 연동 키」(`test_ck_…`)는 결제위젯에서 동작하지 않음
  3. `.env.local` 에 넣고 개발 서버 재시작
- **흐름**: 장바구니 「결제하기」 → 서버가 **DB 가격으로 금액을 다시 계산**해 주문 생성(공개 여부·이미 신청한 클래스·회차 정원·키트 재고 확인, 키트가 있으면 배송지 필수) → `/payments/checkout/주문번호` 결제위젯 → 토스 결제창 → `/payments/success` 에서 서버가 **금액 검증 → 토스 승인 → 주문 완료·수강 등록·재고 차감(한 트랜잭션)** → `/payments/orders/주문번호` 결과 화면 → 장바구니 비움
- **안전장치**
  - 결제 금액: 브라우저가 보낸 금액이 아니라 DB 주문 금액이 기준. 다르면 승인하지 않음
  - 결제 완료·환불 함수는 서버(service role)만 실행 가능 → 브라우저가 수강 등록·결제 완료를 만들 수 없음
  - 같은 결제가 두 번 들어와도(새로고침·뒤로가기) 한 번만 반영. 토스 승인·취소에 주문번호를 중복 방지 키로 보냄
  - 결제하는 사이 정원이 차거나 재고가 떨어지면 승인된 결제를 **자동 취소**하고 주문을 취소로 표시
  - 응답이 끊겨 결과를 모르면 결과 화면의 「결제 결과 다시 확인」
- **배송지**: 키트가 있으면 받는 분·연락처·주소(카카오 우편번호 찾기 — 키 불필요, 국내 주소)·상세 주소 필수. 스크립트 주소는 `t1.kakaocdn.net` (2026-12 카카오 안내: 예전 `t1.daumcdn.net` 은 2027년부터 동작 안 함)
- **관리자 › 주문**: 주문자·내역·배송지·상태(결제 완료/결제 대기/실패/취소·환불)·결제수단, 결제 완료 주문 「환불」 → 토스 전액 취소 + 수강 신청 취소 + 키트 재고 복구
- **내 강의실**: 주문 내역에 상태 표시, 주문번호를 누르면 결과 화면
- **검증 (PGlite)**: 수강생·익명은 결제 완료 함수 호출 불가, 같은 결제 반복 시 재고 한 번만 차감, 다른 paymentKey 로 재결제 거부, 정원 초과·재고 부족이면 전체 취소(부분 등록 없음), 남의 주문 안 보임, 환불 시 수강 등록 삭제·재고 복구·반복 환불 안전. 빌드 통과
- **실제 테스트 결제 (2026-12-03, 사용자)**: 키트 1 + 온라인 클래스 1, 75,000원 간편결제 → 결제 완료, 내 강의실에 수강 등록·주문 내역, 결과 화면, 관리자 주문(주문자·배송지·상태·환불 버튼) 확인
- **아직 확인 못 한 것**: 환불(이 주문을 환불하면 수강 등록이 취소되고 재고가 돌아옴 — 사용자 결정 대기), 결제 실패·취소 화면

### 3-6 · Vercel 배포 (2026-12-03)
- **주소**: https://page-atelier-impasto.vercel.app (GitHub `main` 에 push 하면 자동 배포)
- **설정**: `vercel.json` 함수 지역 `icn1`(서울) · 환경 변수는 `.env.local` 과 같은 이름, `NEXT_PUBLIC_SITE_URL` = 배포 주소, `NEXT_PUBLIC_ALLOW_INDEXING=false` · Supabase URL Configuration 에 배포 주소·`/auth/callback` 추가 · Mux 웹훅 `/api/webhooks/mux` + `MUX_WEBHOOK_SECRET`
- **검증 (배포 사이트)**
  - 공개 페이지 13곳 응답(0.3~0.5초), 로그인 전용 `/admin`·`/my` 는 로그인으로 이동(307)
  - 서버 함수가 서울(`icn1`)에서 실행, 공개 페이지는 Vercel 캐시 HIT
  - SITE_URL 반영: sitemap·canonical·og:image 가 배포 주소, 공유 이미지 JPEG 200
  - 검색 노출 꺼짐: robots.txt `Disallow: /`, 페이지 `noindex, nofollow`
  - 없는 클래스·키트 주소: 브라우저·Googlebot·Bingbot·카카오·페이스북 모두 404 + noindex
  - 개발 전용 API(`/api/dev-presets`·`/api/dev-snapshot`) 404, 서명 없는 웹훅 401
  - 아틀리에 3D 로드·콘솔 에러 없음, 로그인 화면은 카카오 버튼만(체험 계정 없음)
  - 로그아웃 상태: 미리보기 레슨 재생(2.5초), 유료 레슨은 「로그인 후 볼 수 있어요」
  - 사용자 확인: 배포 사이트 카카오 로그인·관리자(강사) 동작, **Mux 웹훅** — 업로드 직후 관리자 화면을 닫아(자동 확인 중단) 1~2분 뒤 「재생 가능」으로 바뀐 것 확인 (Mux Activity › Events 에 `video.asset.ready`)
  - **아직 확인 못 한 것**: 배포 사이트 테스트 결제·환불 (운영 주소라 사용자가 직접)
  - 참고: 웹훅 확인 방법 — Vercel › 프로젝트 › Logs(또는 Observability › Logs)에서 `/api/webhooks/mux` 검색(무료 플랜은 보관 기간이 짧음), 또는 위처럼 관리자 화면을 닫고 상태가 바뀌는지 보기

### 아직 목업으로 남은 것
- 없음 (Supabase 키가 없을 때의 목업 모드는 그대로 유지)

---

## 다음 단계에서 추가할 환경 변수 (미리 보기)

| 단계 | 환경 변수 |
|---|---|
| 3-2 검색 최적화 | `NEXT_PUBLIC_ALLOW_INDEXING` (기본 false = 검색 차단) |
| 3-4 Mux | `MUX_TOKEN_ID` · `MUX_TOKEN_SECRET` · `MUX_WEBHOOK_SECRET` · `MUX_SIGNING_KEY_ID` · `MUX_SIGNING_PRIVATE_KEY` |
| 3-5 토스페이먼츠 | `NEXT_PUBLIC_TOSS_CLIENT_KEY` (결제위젯 테스트 키 `test_gck_…`) · `TOSS_SECRET_KEY` (`test_gsk_…`) |
| 3-6 Vercel | 위 값 전부를 Vercel Project › Settings › Environment Variables 에 등록, `NEXT_PUBLIC_SITE_URL` = 운영 주소 |
