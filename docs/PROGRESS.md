# 로그아웃 아틀리에 — 진행 상황 (이어서 작업하기용)

> 마지막 정리: 2026-12-22
> 원본 요청서: `D:\WebProgramming\AI_hompage_data\Prompt\page_atelier_impasto.txt`
> 참고 프로젝트: <참고1> `../page_wgpu_hmap` · <참고2> `../page_lecture_site` · <참고4> GitHub `think040/page_atelier_impasto` (카피 문서만) · <참고_dq> `docs/UtilityCS.hlsl` (사용자가 만든 쿼터니언·듀얼 쿼터니언 HLSL)

---

## 0. 다음에 시작할 때 먼저 볼 것

- **Git 상태 (2026-12-03)**: 3단계(3-1~3-5) + 배포 설정을 `feature/stage3-supabase` 에서 커밋 3개(DB · 앱 · 배포 설정/문서)로 정리 → push → `main` 에 `--no-ff` 병합·push (사용자 승인). 작업 브랜치는 2026-12-03 사용자 요청으로 원격·로컬 모두 삭제 → **브랜치는 `main` 하나**
- **2026-12-04**: `feature/orders-gallery-touch-video` → **`main` 병합·push 완료, 작업 브랜치 삭제** (주문 검색·필터·묶어보기·CSV / 갤러리 3:4·확대 / 전시실 터치 3D 조작 / 관리자 영상 보기) — 6장 20번. 사용자 휴대폰 확인 대기
- **2026-12-05**: `feature/atelier-renewal` → **`main` 병합·push 완료, 작업 브랜치 삭제** — 아틀리에(소개) 리뉴얼 · 로고(A안 ⏻ 물감 획) · 갈색 제거 → 녹차색 키 컬러 · 사이트 전체 마이크로 인터랙션 — 6장 21번. 기획서 `docs/05-atelier-renewal.md`, 견본 `docs/design/05-preview.html`
- **2026-12-06**: `feature/hero-artworks-light-curve` → **`main` 병합·push 완료, 작업 브랜치 삭제** (2026-12-05~06 작업, 커밋 1개 + `--no-ff` 병합) — 아틀리에 작품 교체·재생 목록 + Directional Light 스플라인 애니메이션 — 6장 22번 + 후속(무손실 WebP 인코더 `@jsquash/webp` · 작품 크기에 맞춘 기본 시점 · 관리자 ▲▼ 겹침 · 자동 전환 주기 · 대표 작품 반영 · 범위 왕복 방향 · 숫자 칸 지우기 · 애니메이션 계단 간격, 7장)
- **2026-12-07**: `feature/home-interactions` → **`main` 병합·push 완료, 작업 브랜치 삭제** (2026-12-06~07, 커밋 1개 + `--no-ff` 병합) — 홈 섹션 인터랙션(빛 섹션 WebGPU 다시 비추기 · 진행 표시줄·스크롤 안내 · 공감 밑줄 · 오시는 길 카카오맵, 나이프 획·층 단면·전시실 9점 띠는 사용자 요청으로 되돌림) + 전시실 3D `context is not configured` 수정 + 로컬 로그인이 운영으로 돌아가던 문제 수정 — 6장 23번. 카카오맵은 `NEXT_PUBLIC_KAKAO_MAP_KEY` 를 넣어야 지도가 뜸(없으면 링크만)
- **2026-12-07**: `feature/artwork-inquiry` → **`main` 병합·push 완료, 작업 브랜치 삭제** (커밋 1개 + `--no-ff` 병합) — 전시실 작품 카드 「작품 문의하기」(카카오톡 채널 1:1 채팅, 카드 아래쪽) — 6장 24번. **운영에 보이려면 Vercel 환경 변수 `NEXT_PUBLIC_KAKAO_CHANNEL_ID=_DalxmX` + 재배포 필요**, 채널 1:1 채팅 사용 설정·휴대폰 확인은 사용자
- **2026-12-07 (노트북)**: 새로 `git clone` 한 노트북에서 "이전 버전 내용이 뜸"(특히 전시실) → 원인은 **`.env.local` 없음 = 목업 모드**(코드 문제 아님). `feature/local-dev-env` → **`main` 병합·push 완료, 작업 브랜치 삭제** (커밋 2개 + `--no-ff` 병합) — 목업 모드 경고 6장 25번. 이어서 **개발 서버에서 저장 → 배포 사이트 캐시도 즉시 갱신**(같은 브랜치) — 6장 26번, **Vercel 에 `REVALIDATE_SECRET` 추가 + Redeploy 필요(사용자)**. **다른 PC 에서 clone 하면 `.env.local` 을 반드시 따로 옮길 것**(git 에 안 올라감)
- **2026-12-08**: `feature/remote-sync-status` → **`main` 병합·push 완료, 작업 브랜치 삭제** — 개발 서버 저장 → 배포 사이트 반영이 안 되던 원인(`.env.local` 의 `NEXT_PUBLIC_SITE_URL` 이 배포 주소라 「자기 자신」으로 착각해 건너뜀) 수정 + 관리자 탭 줄 「✓ 배포 사이트 반영 / 실패 [다시 시도]」 — 6장 27번. 집 PC 는 `git pull` 필요
- **2026-12-08**: `feature/artwork-paint-surface`(main 병합) — 아틀리에 Paint Surface 3항목 **작품별 값** + Settings 「모든 작품에 적용」 + 히어로 인스펙터 최우선 — 6장 28번, 통일이 켜져 있으면 작품별 입력 잠금 — 29번, Light 애니메이션 계단 X·Y 따로·초당 횟수 — 30번, 곡선 시간 n배 — 31번, 길이 0초 기준·X·Y 같이·좌우 패널 너비 조절 — 32번, 개발 서버 GPU·FPS 원인 조사(전시실 그림자 4096 · SSAO) — 33번
- **2026-12-09**: `feature/artwork-info`(main 병합) — 아틀리에 작품 설명 · 원작 표기 · 출처 링크 + 히어로 「작품 설명」 카드 + 사이트 안내 배너(관리자 켜기/끄기), 9점 설명 실제 DB 반영 — 6장 34번
- **2026-12-09**: `feature/hero-player`(main 병합) — 히어로 재생 컨트롤(PC: ⏮ ▶/■ ⏸ ⏭) + 관리자 「재생 설정」 Play 버튼 켜기/끄기(무작위면 꺼짐) — 6장 35번
- **2026-12-10**: `feature/new-sample-art`(main 병합) — 전시 · 수강생 · 강좌 · 키트 샘플 사진 25장 새로 + 전시 작품 9점 제목 · 한마디 창작 — 6장 36번
- **2026-12-11**: `feature/gallery-matcha-art`(main 병합, **실제 DB 반영 완료**) — 전시실 9점 = 아틀리에 작품 사진 복사본 + 처음 내용 · 관리자 「전시 작품」 탭 → 렌더링 › 전시실 › Artworks · 녹차색 썸네일 16 · 상세 8 + 직장인 문구 · 작가/대표 JSB — 6장 37번
- **2026-12-11**: `feature/student-titles-matcha`(main 병합, 실제 DB 반영 완료) — 수강생 작품 제목의 색 이름 4개를 녹차색 사진에 맞게 — 6장 38번. 이어서 사용자 요청으로 작업 브랜치 3개(`feature/gallery-matcha-art` · `docs/matcha-db-applied` · `feature/student-titles-matcha`) 로컬 · 원격 삭제 → **브랜치는 `main` 하나**
- **2026-12-11**: `feature/members-admin` → **`main` 병합·push 완료**(커밋 `9726548` + `--no-ff` 병합 `e3952e3`, 작업 브랜치는 로컬·원격에 남아 있음) · DB 마이그레이션 실행 완료(사용자) · 읽기 확인 완료. 관리자 「회원관리」 탭 · 수강권 부여/회수 · 회원 삭제 · 온라인 수강 기간 · 오프라인 정원/종료 표시 · 직접 환불 · 클래스/키트/작품 검색·필터·정렬 — 6장 39번. `supabase/migrations/20261211000000_members.sql` 은 실제 DB 에 반영됨 → 코드를 배포·병합해도 됨(사용자가 관리자 화면에서 부여/회수 · 직접 환불을 직접 확인한 뒤)
- **2026-12-12**: `feature/site-settings` → **`main` 병합·push 완료, 작업 브랜치 로컬·원격 삭제(브랜치는 `main` 하나)** · DB 마이그레이션 필요 없음(site_settings 키 `site.info` 추가). 모바일 히어로 겹침 → 나눔 · 토글 버튼 링+점 · 관리자 「사이트 설정」 탭 — 6장 40번
- **2026-12-12**: `feature/mobile-hero-player` → **`main` 병합·push 완료, 작업 브랜치 로컬·원격 삭제(브랜치는 `main` 하나)**, DB 변경 없음. 모바일에서 3D 조작을 켜면 위쪽에 재생 컨트롤 — 6장 41번
- **2026-12-12**: `fix/player-icons` → **`main` 병합·push 완료, 작업 브랜치 로컬·원격 삭제(브랜치는 `main` 하나)**. 재생 컨트롤 기호를 SVG 로 (휴대폰 이모지 표시) · PC 푸터 링크 밑줄 간격 — 6장 42 · 43번
- **2026-12-12**: `feature/micro-interactions` → **`main` 병합·push 완료, 작업 브랜치 로컬·원격 삭제(브랜치는 `main` 하나)**. 홈 3곳 · 수강생 갤러리 카드 마이크로 인터랙션 — 6장 44번
- **2026-12-12**: `feature/gallery-modal-top` → **`main` 병합·push 완료, 작업 브랜치 로컬·원격 삭제(브랜치는 `main` 하나)**. 수강생 갤러리 팝업 사진 버튼(모바일) · 푸터 도달 시 Top 버튼 — 6장 45번
- **2026-12-18**: `feature/admin-analytics` → **`main` 병합 · push 완료 (작업 브랜치는 병합 후 로컬 · 원격 모두 삭제)** — 관리자 「대시보드」 탭(첫 탭) · GA4 태그 · 주요 행동 이벤트 3개 · 유입 경로 2단계 · 공유 링크(UTM) · `/privacy` — 6장 46번. **GA 설정 진행: 1~3단계 완료, 개발 PC `.env.local` 에 GA 키 4개 + DEBUG → 대시보드가 실제 GA 에 연결됨 확인.** **Vercel 에 GA 키 4개 추가 완료(사용자, 2026-12-18)** — 배포 사이트에서 대시보드 · 수집 확인(5단계)만 남음. 남은 일(사용자): 다른 PC `.env.local` 에도 같은 4개, 시험 끝나면 `NEXT_PUBLIC_GA_DEBUG` 삭제. 자세한 단계 · 겪은 문제는 `docs/GA-SETUP.md`(맨 앞 「쉽게 이해하기 — 아틀리에 학교」에 원리를 비유로 정리). ⚠ 서비스 계정 JSON 키 파일은 git 에 올리지 않음(.gitignore) — `docs/` 에 둔 키 파일은 저장소 밖 안전한 곳으로 옮길 것
- **2026-12-19**: `feature/hero-lights` → **`main` 병합(`--no-ff`) · push 완료, 작업 브랜치 로컬 · 원격 삭제(브랜치는 `main` 하나)** — 사용자 요청. DB 변경 없음 — 아틀리에(히어로) Point · Spot Light 추가 · 구좌표 위치 · 스플라인 애니메이션 · Spot 임의 축 · 벽 통과 디버그 · 유니티식 기즈모 — 6장 47번. 새 조명 2개는 **기본 꺼짐**(관리자에서 켜고 「저장」해야 사이트에 보임). 설정 형식 v13 (v11 이하 저장값은 자동 변환)
- **2026-12-19**: `feature/og-hero-image` → **`main` 병합(`--no-ff`) · push 완료, 작업 브랜치 로컬 · 원격 삭제(브랜치는 `main` 하나)** — 공유 이미지(Open Graph)를 **아틀리에 대표 작품**으로, 대표 작품을 바꾸면 자동으로 따라감 — 6장 48번. DB 변경 없음. 카카오톡 · 페이스북은 미리보기를 자체 캐시 → 이미 공유한 링크는 각 공유 디버거에서 캐시 지우기
- **2026-12-19**: `feature/og-image-version` → **`main` 병합(`--no-ff`) · push 완료, 작업 브랜치 로컬 · 원격 삭제(브랜치는 `main` 하나)** — **배포 후 Notion 은 아직 예전 그림(Notion 캐시, 사용자가 기다려 보는 중 — 49번)** — 「대표 작품을 바꾸고 Notion 에 링크를 넣었는데 미리보기가 안 뜸」 → 공유 이미지 주소에 대표 작품 버전(`/og?v=…`) — 6장 49번. DB 변경 없음. 이미 Notion 에 넣은 링크는 북마크를 지우고 다시 넣기(Notion 이 미리보기를 캐시)
- **2026-12-22**: `feature/login-community-logo` → **`main` 병합(`--no-ff`) · push 완료, 작업 브랜치 로컬 · 원격 삭제(브랜치는 `main` 하나)** — 로그인 카카오 버튼 둘레 녹차색 링(배경은 가이드대로 노란색) · 구글 버튼 삭제 · 수강생 갤러리 프로필 자리에 공식 로고 + 로딩 · 스크롤 애니메이션 — 6장 50번. DB 변경 없음
  - **집 PC 에서 이어서 작업할 때**: `main` 에서 `git pull` → `npm install` (작업 브랜치는 삭제됨 — 아래 브랜치 명령은 기록용, 집 PC 에 로컬 브랜치가 남아 있으면 `git branch -d feature/admin-analytics` · `git fetch -p`):
    ```
    git fetch
    git switch feature/admin-analytics
    npm install
    ```
    `.env.local` 은 git 에 없음 → 그 PC 의 `.env.local` 그대로 사용. GA 키 4개를 만들면 **두 PC 의 `.env.local` 모두**에 넣을 것
- 3단계 진행·설정은 **`docs/STAGE3-SETUP.md`** 가 정리본 (SQL 실행 순서·환경 변수·문제 해결·검증)
- (이전) 14~19 작업은 `feature/pbr-presets-camera` 에서 커밋(`ce11c91`) 후 **`main` 에 병합·push 완료**(로컬 `--no-ff` 병합, PR 없음 — 이 PC에 GitHub CLI 없음). 작업 브랜치는 원격·로컬 모두 삭제함
- 이전 작업은 모두 `main` 에 병합·push 완료 (작업 브랜치 `feature/dq-camera-culling` 은 삭제됨)
- **PC 를 옮길 때**: `git clone` → `npm install` → 다른 PC 의 `.env.local` 복사(없으면 목업 모드 — 화면 아래 호박색 「목업 모드」 띠·터미널 경고) → `npm run dev`
- 개발 서버: 사용자가 **포트 3000** 에서 직접 띄워 둔 경우가 많음. 그 서버가 켜져 있으면 `npm run dev -- --port 3210` 은 "Another next dev server" 로 실패 → 3000 을 그대로 사용 (사용자 브라우저 저장소이므로 **저장하지 말고, 테스트 후 되돌리기**)
- 작업 규칙: 새 요청은 **가능 여부 + 추천안(A, 추천) 제시 → "승인" 후 진행** (9장)
- **2026-11-30 작업 요약** (6장 14~19, `main` 에 병합 완료)
  - 14 PBR(Unreal·Filament + Clear Coat + Burley) · 관리자 PBR 토글 · Materials(벽·천장·바닥·캔버스)
  - 15 모아보기 성공 기억(관리자 기간) · 모아보기→처음 위치 크레인 이동 · 패널 오른쪽 · 강사 디버그 패널
  - 16 FPS 표시 화면 밖 문제 수정 · 패널 배경 불투명도 · 패널 숨기기(오른쪽 탭)
  - 17 렌더링 **프리셋 5개 + 배포 기본(★)**(`src/scene/presets/*.json`, 개발 서버에서만 저장) · 「초기값(코드)」 · **FPS 표시 강사 전용**
  - 18 프리셋 불러오기 → 미리보기 카메라가 프리셋 기본 시점으로 이동 · 전시실 작품 사진 크게 보기(`PhotoZoom`)
  - 19 Hierarchy **Cameras › Main Camera** · Inspector **Transform(항상 연동, 저장 안 함) / 기본 시점 / Camera / Controls** · 「미리보기와 연동」 삭제
- **현재 환경 (2026-12-03)** — 자세한 설정·검증은 `docs/STAGE3-SETUP.md`
  - 배포: https://page-atelier-impasto.vercel.app (Vercel, GitHub `main` push → 자동 배포, 함수 지역 icn1, **검색 노출 꺼짐**)
  - 외부 서비스(모두 사용자 계정): Supabase(서울, 새 프로젝트) · 카카오 디벨로퍼스 앱 · Mux · 토스페이먼츠(**테스트 키**)
  - `.env.local`·Vercel 환경 변수: Supabase 3 · `NEXT_PUBLIC_SITE_URL` · `NEXT_PUBLIC_ALLOW_INDEXING` · Mux 5(웹훅 시크릿은 Vercel 만) · 토스 2 · 카카오맵·채널 2 · `REVALIDATE_SECRET`(모든 PC 와 Vercel 에 같은 값) · `REVALIDATE_TARGET_URL`(**개발 PC `.env.local` 에만** = 배포 주소). 값은 문서·대화에 남기지 않음
  - Supabase SQL: `supabase/migrations/` 5개 + `seed.sql` 모두 사용자가 SQL Editor 에서 실행함. **새 마이그레이션을 만들면 사용자에게 실행을 요청**해야 함(에이전트는 DB 스키마를 바꿀 수 없음)
  - 강사 계정: 사용자 카카오 계정 1개(`profiles.role = 'instructor'`, SQL 로 지정)
  - Supabase 키가 없으면 앱은 1단계 목업 모드로 동작(체험 계정·localStorage) — 키 없는 환경의 빌드 확인용
- **다음에 할 일 후보**
  - 배포 사이트 **테스트 결제·환불** 확인(운영 주소라 사용자가 직접). localhost 에서 결제한 75,000원 주문도 같은 DB 에 있음
  - Mux 웹훅 확인용 테스트 영상이 레슨에 남아 있으면 관리자에서 「빼기」
  - 검색 노출 켜기(원하면): Vercel `NEXT_PUBLIC_ALLOW_INDEXING=true` → Redeploy
  - 구글 로그인(나중에): Supabase Google provider + `src/app/auth/actions.ts` PROVIDERS 에 "google" + 로그인 버튼 활성화
  - Storage 에 교체 전 사진 파일이 쌓임(자동 삭제 안 함) — 필요하면 정리 기능
  - 2단계 미확인 항목(7장): 사진 보기 핀치·⛶ 전체 화면·모바일 폭 등

---

## 1. 한눈에 보기

| 단계 | 상태 |
|---|---|
| 1단계 · 클라이언트 (3D 포함) | ✅ 완료 + 수정 요청 반영 완료 |
| 2단계 · 중간 점검 | 🔄 진행 중 (사용자 피드백 반영 반복, 이력 19건) |
| 3단계 · 인증 / Supabase / Mux / 토스 | ✅ 3-1~3-6 — 배포 https://page-atelier-impasto.vercel.app (검색 노출 꺼짐). 남은 확인: 배포 사이트 테스트 결제·환불 |

- 샘플 사이트(실존 업체 아님). 업체명 **로그아웃 아틀리에**, 작가 · 대표 "JSB"(가상, 2026-12-11 「한결」에서 변경)
- 실행: `npm run dev` · 빌드: `npm run build` · 수학 테스트: `npm run test:math`
- 마지막 확인: `tsc` 통과, `next build` 통과, wasm 수학 테스트 **56/56** 통과, WGSL 듀얼 쿼터니언 GPU 검사 통과

---

## 2. 확정된 결정 사항 (사용자 승인)

| 항목 | 결정 |
|---|---|
| 페이지 이름 | 소개=**아틀리에** `/` · 전시=**전시실** `/exhibition` · 공유=**클래스** `/class` · 소통=**수강생 갤러리** `/community` |
| 전시 작품 이미지 | (2026-12-11, 37번) 아틀리에 작품 9점 Color 사진의 **복사본** `public/art/exhibition/gallery-01~09` — 아틀리에와 공유하지 않음. 내용은 처음 샘플(퇴근길의 붉은 결 …), 명화 원작 3점은 한마디 끝에 원작 표기. 관리자 **렌더링 › 전시실 › Artworks** 에서 교체 가능 |
| 샘플 썸네일 · 상세 이미지 | (37번) 아틀리에 대표 작품 Green_Tree 한 장에서 만든 **녹차색**(키 컬러 #b7cf8f) 이미지 — 클래스 4 · 키트 3 · 수강생 9 · 상세 8, 문구는 퇴근 후 직장인 대상 |
| 작가 · 대표 이름 | **JSB** (2026-12-11, 「한결」에서 변경) |
| 조명 방식 | **Forward+** (compute 타일 컬링). MSAA 때문에 Deferred 대신 선택 |
| 그림자 | 조명별 **depth texture array + PCSS**. 조명·작품이 바뀔 때만 다시 그림 |
| Worker | **SharedArrayBuffer 없이** Transferable ArrayBuffer (COOP/COEP가 토스·카카오·Mux와 충돌) |
| 강의 구조 | **section / lesson** (오프라인은 회차별 날짜·시간·장소) |
| 히어로 작품 높이 | 눈높이 **1.45m** (<참고1>과 동일) |
| 히어로 인스펙터 | **방문자 체험용** (저장 안 됨). 사이트 반영값은 관리자에서만 저장 |
| 히어로 카메라 | 조작은 **<참고1>과 동일**(입력은 보간 없이 즉시) + **구 충돌체(반경 4cm) · 면 따라 미끄러짐 · 스프링 암**(튕김 없음). 「기본 시점」 버튼만 ScLERP 로 부드럽게 |
| 카메라 보간 | **듀얼 쿼터니언 ScLERP** (<참고_dq> 포팅). 화면 롤(기울어짐)은 없앰 |
| 듀얼 쿼터니언 규약 | `dq_mul(a, b)` = a∘b (b 먼저 적용) = HLSL `mul(b, a)` 결과. 원본 대비 수정: 0.9 분기 제거(모든 각도 스크류), 작은 회전은 atan2·순수 이동 극한, Normalize 수정 |
| 전시 작품 위치 | 처음 시점 기준 **왼쪽 벽**, 가까운 쪽부터 1~9번 |
| 작품 크기 | 관리자 **렌더링 › 전시실 › Artworks › Scale(긴 변 cm)** — 짧은 변은 사진 비율로 자동, 바로 저장 |
| 관리자 순서 바꾸기 | Hierarchy·Inspector **표시 순서만** (3D·실제 전시 순서는 그대로). 실제 전시 순서 변경은 별도 작업으로 보류 |
| 작품 컬링 | 전시실만. 경계 구 + OBB, compute → `drawIndexedIndirect`. 지금 장면에서는 성능 차이 없음(측정) — 확장 대비 구조 |
| 글꼴 | **Geist + Geist Mono + Pretendard(자체 호스팅, dynamic subset)** |
| 결제 | 토스페이먼츠 **테스트 모드만** (샘플 사이트) |
| PBR | **Unreal·Filament Standard**: GGX · Height-correlated Smith · Schlick(F0 = 0.16·specular², metallic) · **Burley 확산(Unity)** + **Clear Coat**(캔버스 바니시·바닥 도장, Kelemen V) + 환경 반사(EnvBRDFApprox). 장면별 토글, **기본 꺼짐**(끄면 이전 셰이딩 그대로) |
| 재질 | 관리자 Hierarchy **Materials**: 벽·천장·바닥·캔버스 (Base Color·Roughness·Metallic·Specular·Normal, 바닥·캔버스는 Clear Coat). 장면별 저장 |
| 모아보기 기억 | 성공(9점 감상 → 그리드 공개) 시각을 **이 브라우저 localStorage** `atelier.gallery.revealedAt` 에 기록, 관리자 기간(기본 24시간, 0 = 끔) 안이면 **공개된 상태로 시작**(카메라는 처음 위치). 기간은 성공 시각부터 |
| 모아보기 → 처음 위치 | 회전 없이 뒤로 물러나는 한 번의 이동: **위치 직선 + 크레인(최고 0.35m)·시선 6° 아래**, 회전은 ScLERP 회전부. 3~5초. 처음 위치가 뒤쪽·같은 방향이 아니거나 경로가 복도 밖이면 기존 복도 경로 |
| 전시실 패널 | 모아보기/처음 위치 패널은 **오른쪽 가장자리 중간**(모바일: 오른쪽 아래). 배경 불투명도는 관리자 관람(기본 70%, 글자·버튼은 그대로). 패널마다 「–」로 숨기면 오른쪽 가장자리 탭으로 접힘(localStorage `atelier.gallery.panels`) |
| FPS 표시 위치 | `FpsBadge placement` 로 `fps.module.css` 한 곳에서만 지정 (다른 CSS 모듈과 섞으면 불러오는 순서에 따라 화면 밖으로 나갔음) |
| 디버그 패널 | 관리자 「디버그 패널 표시」 + **강사 로그인일 때만** 전시실 오른쪽 위: 그리드 보기(기록 안 남김) · 남은 기억 시간 · 기록 지우기 |
| 렌더링 프리셋 | 장면마다 **슬롯 5개 + 「배포 기본」(★)**. 파일 `src/scene/presets/{hero,gallery}.json` 이 **빌드에 포함** → 커밋·배포하면 적용. 저장·이름 변경·★·비우기는 **개발 서버 전용**(`/api/dev-presets`, 배포에서는 404 · 관리자 화면은 불러오기만). 슬롯에는 **코드 초기값과 다른 항목만** 저장(새 설정 항목은 코드 값으로 채워짐), **FPS 표시·디버그 패널은 제외**. 값 순서: 이 브라우저 저장값 → ★ 프리셋 → 코드 초기값. **3-3 부터**: 저장 위치가 DB(`site_settings` `presets.*`)로 바뀌어 배포 사이트에서도 강사가 저장·★ 지정 가능, JSON 파일은 DB 에 없을 때의 처음 값, 렌더링 「저장」은 모든 방문자에게 적용 |
| 작품 사진 크게 보기 | 작품 카드 사진 오른쪽 아래 「⤢」(또는 사진 더블클릭) → 화면 가득 사진 보기(`PhotoZoom`): 맞춤에서 시작, 휠(커서 기준)·핀치·드래그·더블클릭(2배 ↔ 맞춤), 버튼 − + 맞춤 ⛶(지원 브라우저만) ✕, 키 Esc(카드로 돌아감)·+/−·0. 상한 = 원본 픽셀 2배, 맞춤보다 작게는 안 됨, 사진이 화면 밖으로 밀려나지 않게 제한 |
| FPS 표시 권한 | 설정이 켜져 있어도 **강사(관리자) 로그인일 때만** 아틀리에·전시실에 표시 |
| 물감 광택 | 이전 Gloss → **캔버스 Roughness** (v7 자동 변환, 같은 식이라 PBR 꺼짐 화면 동일) |

---

## 3. 구현된 기능

> **3단계 이후 바뀐 점** (아래 1·2단계 설명보다 우선): 데이터는 **Supabase**(클래스·키트·수강생 작품·댓글·좋아요·주문·수강·진도·렌더링 설정·프리셋·전시 작품), 사진은 **Supabase Storage**, 로그인은 **카카오(Supabase Auth)**, 강의 영상은 **Mux 서명 재생**, 결제는 **토스페이먼츠 결제위젯(테스트 키)**. 공개 페이지는 서버에서 그리고 캐시. 장바구니만 브라우저 localStorage. 세부는 8장·`docs/STAGE3-SETUP.md`

### 아틀리에 (소개) `/`
- 히어로 3D 감상실: Rasterize, **Directional 조명만**, 바닥 평면 반사, 하이트맵 임파스토(변위 + 자기그림자 + Horizon AO)
- 카메라: <참고1>과 동일 — 좌클릭 회전 / 우클릭·Shift 이동 / 캔버스 클릭 후 휠 줌·WASD·QE·방향키 / Esc 해제 / 터치는 "3D 조작" 켤 때만
- 충돌: 방(벽 4면·바닥·천장, 폭 8 · 깊이 7 · 높이 3.4m)과 캔버스 상자 (`src/scene/heroCamera.ts`)
- 「기본 시점」 버튼: **오빗 리그(회전 중심 + 시선 회전)를 ScLERP** 로 0.8~1.4초 이동, 매 프레임 스프링 암·충돌 보정 → 캔버스를 가로지르지 않음. 조작하면 그 자리에서 이어서 조작
- 인스펙터: <참고1> 디자인, 탭은 **Directional Light · Render** (Renderer 의 Rasterize 탭 제거됨)
- FPS 표시(관리자에서 켬): 왼쪽 위, 멈춰 있으면 "idle"

### 전시실 `/exhibition`
- WebGPU 긴 복도(폭 4.2 · 높이 3.4 · 길이 27.6m), **왼쪽 벽**에 작품 9점(3D 캔버스 메시, 작품당 약 52 삼각형)
- 작품 클릭 이동: **가까운 이동**(이전/다음 작품, 처음↔1번, 모아보기↔8번)은 **ScLERP 곡선 한 번**(최대 휨 7.6cm, 1.4초), **먼 이동·경로가 복도 밖**이면 ① 회전 ② 복도 따라 이동 ③ 회전 (`tour.ts planPath`)
- "이미지로 보기" → **작가의 한마디** 카드 (`ArtistNoteViewer`) → 사진 「⤢」/더블클릭 → **사진 크게 보기**(`PhotoZoom`: 휠·핀치·드래그·− + 맞춤 ⛶ ✕, Esc 는 카드로)
- 9점 모두 보면 끝 벽에 **3×3 그리드** 등장(그리드 조명 3개도 이때 켜짐) + "모아 보기" / "처음 위치로" (오른쪽 패널). 성공은 기간 동안 기억(`src/scene/tourMemory.ts`), 모아보기에서 처음 위치로는 크레인 이동(`tour.ts cranePath`)
- 강사 전용 디버그 패널 (관리자에서 켬)
- PC 수동 조작: WASD·QE·드래그·휠 / 모바일: 탭·좌우 스와이프
- 스포트 조명 **12개**(작품 9 + 그리드 3, 그리드 것은 공개 후에만) + 채움광, 바닥 반사, **SSAO**
- **작품 절두체 컬링**(설정에서 끄기 가능), FPS 표시(관리자에서 켬, 상단 가운데, **강사 로그인일 때만** — 아틀리에도 같음)

### 클래스 `/class`
- 목록(전체/오프라인/온라인) + DIY 키트, 상세(섹션/레슨, 회차 선택, 이미지형 상세페이지, 영상 없는 레슨 「준비 중」), 강의실(Mux 플레이어·수강 완료), 키트 상세, 장바구니(배송지·우편번호), 결제(토스 위젯) → 결과 화면, 내 강의실(수강·진도·주문)

### 수강생 갤러리 `/community`
- 인스타그램형 3열 그리드, 게시물 모달, 좋아요, **로그인한 사용자만 댓글**

### 로그인 `/login`
- 카카오 로그인(Supabase Auth, 닉네임·프로필 사진만 받음). 구글 버튼은 50번에서 삭제(붙일 때 다시 넣음). 체험 계정 버튼은 목업 모드(키 없음)에서만

### 관리자 `/admin` (강사만)
- **전시 작품**(37번부터 **렌더링 › 전시실 › Artworks › 작품** Inspector — 별도 탭 없음): 9점의 제목·연도·재료·작가의 한마디, 사진 교체(PNG/JPG → WebP, 긴 변 2048px), 크기·비율 표시 — `src/scene/artworkStore.ts` (Supabase: `exhibition_artworks` + Storage `site-images/artworks`, 입력 멈추고 0.7초 뒤 자동 저장 · 목업 모드: localStorage + IndexedDB)
- **렌더링** (구 "조명 · 렌더"): Unity 풍 Hierarchy / 실시간 미리보기 / Inspector. 탭 [아틀리에] [전시실] (변경 있으면 탭에 노란 점)
  - **Hierarchy**: 기본 순서 **Cameras(› Main Camera, 접기 가능) → Settings → Lights → Materials → Artworks**. 그룹 접기(localStorage `atelier.admin.hierarchy`), 그룹·항목 순서 바꾸기(끌어서 놓기 · ▲▼ · Alt+↑/↓), 「순서 초기화」 (localStorage `atelier.admin.order.*`)
  - **Inspector 패널 순서**도 같은 방식으로 바꾸기 (조명 Transform·Light·Shadows / 그림자·반사·렌더 / Main Camera: Transform·기본 시점·Camera·Controls — 순서 키 `insp.mainCamera.*`)
  - **Main Camera** (Unity 방식으로 분리)
    - **Transform** = 지금 미리보기 카메라: 전시실 Position·Yaw·Pitch / 아틀리에 Pivot·Yaw·Pitch·Distance + Camera Pos(읽기 전용). **항상 연동**(초당 10회 읽기 — 드래그·키·휠·자동 이동·ScLERP 모두, 전시실 회전은 `quat_to_euler_zxy`), 값을 고치면 카메라가 이동(`setPose`). **설정에는 기록 안 함**. 「기본 시점으로 저장」으로만 아래 기본 시점에 옮김(이미 같으면 비활성)
    - **기본 시점**(저장 값: 첫 화면 · 처음 위치로 목적지): 값 편집(미리보기도 그 시점으로) · 「기본 시점으로 이동」(ScLERP)
    - **Camera**: FOV · **Controls**(전시실): Move·Look Speed
    - 이전 「미리보기와 연동」 체크박스와 카메라 조작 → 설정 기록 코드는 삭제
  - **조명**: 머리 패널(이름·켜기·Type) + **Transform**(Rail Offset — 작품 중심 기준 레일 좌우 이동, 「작품 조준 유지」, Position, Rotation, Auto Rotate, 「작품 쪽으로 조준」, **「기본 위치·회전으로」**) + Light + Shadows
  - **Artworks**: 작품별 Scale(긴 변 cm), 「이 작품 앞으로」
  - **Materials** (벽·천장·바닥·캔버스): Surface(Base Color·Roughness·Metallic·Specular·Normal) + Clear Coat(바닥·캔버스), 「PBR (이 장면)」 토글, 「이 재질 기본값」. PBR 꺼짐이면 안내 표시
  - **관람** (전시실, 「그림자 · 반사 · 렌더 · 관람」 안): 모아보기 기억 기간(숫자 + 분/시간/일), 패널 배경 불투명도, 디버그 패널 표시, 이 브라우저 기록 지우기
  - **그림자·반사·렌더**: 그림자 해상도·PCSS, Planar Reflection(해상도 1/4~2x), SSAO, Render(**PBR**·품질·MSAA·렌더 배율·와이어프레임·기즈모·**FPS 표시**·노출 등, 전시실은 **Frustum Culling** 토글), 아틀리에는 **Paint Surface**
  - 미리보기 통계: fps · 해상도 · 조명/그림자 · 타일 · 지오메트리 · **컬링(보이는 작품 n/그릴 수 있는 수 · 반사 · 그림자 n/조명×작품)** · **GPU ms**
  - **프리셋 바**(툴바 아래): 슬롯 1~5(이름, ★ = 배포 기본, = = 지금 설정과 같음) · 불러오기(관리자 화면에 바로 적용 + **미리보기 카메라가 프리셋의 기본 시점으로 부드럽게 이동**, 저장 눌러야 이 브라우저에 확정) · 이름 입력 + 현재 상태 저장 · 이름 변경 · ★ 배포 기본으로/해제 · 비우기
  - 저장 / 되돌리기 / **초기값(코드)**(FPS·디버그 표시는 그대로), **저장 안 된 변경 표시**(「● 저장」·「저장 안 됨」·탭 점) + 페이지 이탈 경고
- 클래스·DIY 키트·수강생 작품·주문 관리, 샘플 데이터 초기화

---

## 4. 기술 구성

| 요구사항 | 구현 위치 |
|---|---|
| CPU 수학 (wasm SIMD, Unity mathematics 스타일) | `wasm/math.wat` → `public/wasm/math.wasm` (wabt, `scripts/build-wasm.mjs`, predev/prebuild 자동) · 래퍼 `src/math/wasm.ts` · 테스트 `scripts/test-math.mjs` (56개). import: sin·cos·acos·tan·**atan2** |
| GPU 수학 (.wgsl 별도) | `src/gpu/shaders/math.wgsl` (quat_*, quat_euler_zxy / quat_to_euler_zxy, quat_from_mat3, DualQuaternion·dq_*) |
| 듀얼 쿼터니언 (<참고_dq>) | wasm `dq_*` · WGSL `dq_*` · TS `math.dqScLerp`, `math.scLerpPose(posA, rotA, posB, rotB, t)`, `math.toEulerZXY(q)`. WGSL 검증: 개발 모드 콘솔 `await __atelier.dqCheck(n?, kind?)` (`src/math/dqGpuCheck.ts`) |
| CPU 멀티스레드 (Worker + wasm) | `src/workers/geometry.worker.ts` + `src/gpu/geometry.ts` |
| GPU compute | Forward+ 타일 컬링 `cull.wgsl`, **작품 절두체 컬링 `objcull.wgsl`**, SSAO `ssao.wgsl`, 반사 블러 `blur.wgsl`, 하이트맵 전처리 `preprocess.wgsl` |
| PBR | `common.wgsl` brdfPbr · envBRDFApprox · floorNormal, `scene.wgsl` materialIndex · ambientPbr. 재질은 `Frame.materials[4]` (packing `packMaterials`, FRAME_FLOATS 152). PBR 바닥 반사: 평면 반사가 가장 매끈한 층(코트)의 반사 환경을 대신, Strength 0.5 = 물리값·1 = 2배 |
| 렌더링 순서 | `src/gpu/engine.ts` — (전시실) 작품 컬링 → 섀도우 → 깊이·노멀 사전 패스 → SSAO → 타일 컬링 → 반사 → 메인(MSAA HDR) → 톤매핑 |
| 작품 컬링 | 시점 × 작품 스레드, viewProj 에서 6평면(WebGPU 깊이 [0,1]) → 경계 구 early-out + OBB → 간접 그리기 인자. 시점 = 0 메인(사전 패스 공용) · 1 반사 · 2+L 그림자 레이어. 기기 기능 `indirect-first-instance` 필요(없으면 직접 그리기). 설정 `render.culling` |
| GPU 시간 측정 | `src/gpu/profiler.ts` (timestamp-query, 패스별 ms), 개발용 `engine.benchmark(frames, culling?)` |
| 좌표계 / 행렬 | 왼손 (x right, y up, z forward), 열우선, NDC z 0~1 |

### 주요 파일
```
src/scene/settings.ts       설정 + 스토어 (SETTINGS_VERSION = 9, v4~v8 자동 변환, MaterialSettings, TourSettings, dirty() 저장 안 된 변경, publishedSettings() = ★ 프리셋 적용값, 스토어는 globalThis 싱글턴)
src/scene/presets.ts        렌더링 프리셋 (diffDeep/mergeDeep, makePreset/applyPreset, publishedScene, writePresets → /api/dev-presets)
src/scene/presets/*.json    프리셋 파일 (hero · gallery, 슬롯 5 + active) — 빌드에 포함
src/app/api/dev-presets/    개발 전용 프리셋 저장 API (배포 404) · dev-snapshot(캡처 저장)
src/scene/tourMemory.ts     모아보기 성공 기억 (localStorage, 기간 만료 시 삭제)
src/scene/layout.ts         복도·히어로 치수, 작품 배치 (CANVAS 두께 등)
src/scene/artworks.ts       작품 9점 기본 정보 · artworkStore.ts(관리자 수정분) · useArtworks.ts
src/scene/heroCamera.ts     히어로 카메라 기본값·범위·충돌체, heroPose()
src/scene/useSiteSettings.ts 설정 구독 훅
src/gpu/engine.ts           렌더러 (컬링·프로파일러 포함)
src/gpu/profiler.ts         GPU 패스 시간
src/gpu/controllers/        orbit.ts(히어로, ScLERP 기본 시점 전환) · tour.ts(전시실 투어, planPath)
src/gpu/shaders/            math · common · scene · shadow · cull · objcull · ssao · blur · preprocess · tonemap
src/math/                   wasm.ts(래퍼) · types.ts(dualquaternion, screw) · dqGpuCheck.ts(개발용)
src/components/three/       HeroView, GalleryView, ArtistNoteViewer(+PhotoZoom 사진 크게 보기), FpsBadge, useSceneEngine
src/components/hero/        HeroInspector (<참고1> 형식)
src/components/admin/       SceneInspector(렌더링 — CameraInspector/useLivePose 포함), PresetBar(프리셋 바), Sortable + useOrder(순서 바꾸기), GalleryArtworkPanels(전시실 Artworks 작품 Inspector — 정보 · 크기 · 사진 교체, 37번에 「전시 작품」 탭 대체), HeroArtworkPanels(아틀리에 작품), fields, 기타 매니저
src/data/                   types.ts, seed.ts, db.ts(목업 DB·장바구니), session.ts(카카오/목업 세션), mappers.ts(DB 행 ↔ 화면 타입),
                            adminRepo.ts(관리자 목록·쓰기), enrollment.ts, progress.ts, classroom.ts(내 강의실), cartLines.ts
src/lib/                    env/(public·server 환경 변수), supabase/(client·server·public·admin·proxy), auth/(server·safe-next),
                            queries/public.ts(공개 데이터 use cache + 태그), seo.ts, og-image.ts, upload.ts(Storage),
                            mux.ts, toss.ts, payments.ts(금액 계산·승인), pricing.ts(배송비), orders.ts, format.ts
src/proxy.ts                세션 갱신 + /my·/admin·/payments 로그인 필요
src/app/auth/               카카오 로그인 Server Action · /auth/callback
src/app/admin/              actions.ts(관리자 저장) · video-actions.ts(Mux) · order-actions.ts(환불)
src/app/class/playback-actions.ts  강의 재생 권한 확인 + 서명 토큰
src/app/community/actions.ts       좋아요·댓글
src/app/payments/           actions.ts(주문 생성·재확인) · success/fail route · checkout/[orderNo] · orders/[orderNo]
src/app/api/webhooks/mux/   Mux 웹훅 (서명 검증)
src/app/{robots,sitemap}.ts · not-found.tsx · class/[slug]/opengraph-image.tsx · kits/[slug]/opengraph-image.tsx
src/components/site/SiteData.tsx   서버가 읽은 설정·프리셋·작품을 스토어에 주입
src/components/payment/     CartView · TossCheckout · AddressFields(카카오 우편번호, t1.kakaocdn.net) · OrderResultActions
src/components/learn/       LessonPlayer · VideoPlayer(Mux)      src/components/admin/LessonVideo.tsx(Mux 업로드)
supabase/migrations/        core_schema · storage · admin_save_course · mux · payments   supabase/seed.sql
vercel.json                 함수 지역 icn1
scripts/                    build-wasm, test-math, make-placeholder-art, make-sample-art(36번 사진), make-matcha-art(37번 녹차색 썸네일 16, 인자 = Green_Tree Color 사진), make-sample-details(녹차 톤 상세 8 → public/samples/matcha-*), make-seed-sql(→ supabase/seed.sql), make-og-default(→ public/og-default.jpg)
docs/UtilityCS.hlsl         <참고_dq> 원본
```

---

## 5. 개발·검증 방법 (중요)

- 이 환경의 Chrome 창이 백그라운드로 제한되어 **스크린샷이 타임아웃**되고 rAF 도 거의 멈춤 (페이지 문제 아님)
- 개발 모드 전용 도구 (`window.__atelier` = `{ engine, controller, settingsStore, dqCheck }`)
  - 캡처: `await engine.capture()` → `POST /api/dev-snapshot?name=xxx` → `.snapshots/xxx.png` (gitignore)
  - 애니메이션: `controller.update(0.05)` 반복 호출
  - 렌더 직접: `engine.render(performance.now()/1000)` + `await engine.device.queue.onSubmittedWorkDone()` (미리보기 통계 줄은 rAF 루프에서만 갱신되므로 값은 `engine.cullStats()` 등으로 직접 읽기)
  - 컬링 검증: 컬링 켬/끔 캡처를 픽셀 비교 → 같아야 정상 (`engine.settings.render.culling` 을 바꿔 가며)
  - 성능: `await engine.benchmark(120, true|false)`
  - WGSL 듀얼 쿼터니언: `await __atelier.dqCheck(512)`
- 주의 (지난 검증에서 겪은 것)
  - 브라우저 JS 한 번 실행이 45초를 넘으면 타임아웃 → 긴 작업은 `window.__results` 에 쌓고 나눠서 확인
  - 페이지가 엔진을 다시 만들면 예전 참조(engine/controller)가 남아 잘못된 결과 → 매번 `window.__atelier` 에서 새로 꺼내 쓰기
  - 작품 이동 직후에는 React 효과(강조 표시)가 늦게 반영 → 캡처 비교 전 0.5초 대기
  - 합성 PointerEvent 는 setPointerCapture 실패로 오빗 드래그 테스트 불가 → 키보드 이벤트로 확인 (Sortable 은 window 리스너라 합성 이벤트로 테스트 가능)
  - 저장 안 된 변경이 있으면 이동 시 beforeunload 확인창이 떠 자동화가 멈춤 → 테스트 후 `settingsStore.reload()` 로 되돌린 뒤 이동
  - 프리셋 「현재 상태 저장」은 **이미 찬 슬롯이면 confirm 창** → 탭이 멈춤(45초 타임아웃). 테스트 전에 `window.confirm = () => false`, 그리고 **사용자가 저장한 프리셋 파일은 건드리지 않기**(테스트로 저장했다면 그 슬롯만 원래대로)
  - 설정 스토어는 `globalThis.__atelierSettingsStore` 로도 접근 가능 (프리셋 JSON 저장 시 HMR 로 모듈이 다시 실행돼도 같은 인스턴스). 스토어 코드를 고친 뒤에는 페이지 새로고침해야 새 코드 적용
  - rAF 가 거의 멈춘 환경이라 ScLERP·자동 이동은 아주 느리게 진행 → 목적지 값으로 확인하거나 `controller.update(dt)` 직접 호출

### 3단계에서 알게 된 것 (Next.js 16 · Supabase · 검증)
- **Next.js 16 `cacheComponents`·`partialPrefetching` 켜짐**: 공개 데이터는 `"use cache"` + `cacheTag` + `cacheLife`, 저장 후 Server Action 은 `updateTag`, Route Handler 는 `revalidateTag(tag, "max")`
  - `params` 를 Suspense 밖에서 읽으면 개발 서버 Instant 경고 → 상세 페이지는 `<Suspense>` 안에서 읽음, 없는 slug 의 404 는 `generateMetadata` 에서 `notFound()`(로봇·브라우저 모두 404)
  - 로그인 전용 페이지는 `export const instant = false`
  - Supabase 서버 클라이언트는 `await connection()` 필수(로그인 확인이 `Date.now()` 사용 → 없으면 "unstable value Date.now()" 오류)
  - 헤더·푸터(`usePathname`)는 layout 에서 Suspense
  - globalThis 싱글턴(설정 스토어)은 개발 서버가 예전 클래스 인스턴스를 재사용 → prototype 교체 처리. `next.config.ts` 를 바꾸면 개발 서버 재시작
- **Supabase**: 브라우저에 노출되는 건 anon 키뿐, 권한은 RLS. 결제 완료·환불 함수와 Mux 식별자 열은 service role 전용. 새 테이블에는 GRANT 를 명시
- **검증 방법**
  - SQL·RLS: PGlite(`@electric-sql/pglite`, 메모리 Postgres)에 auth·storage 스텁(anon·authenticated·service_role(bypassrls), `auth.uid()` = `request.jwt.sub`)을 만들고 마이그레이션 + 시드 적용 → 역할별 시나리오 (스크립트는 scratchpad 에 두었음, 필요하면 다시 작성)
  - 앱: `npm run build` 후 `npx next start -p 3210` 로 프로덕션 빌드를 띄워 curl(메타·상태 코드·봇 UA) + 브라우저(사용자 로그인 세션)로 확인. 테스트로 바꾼 데이터는 되돌림
  - 배포 사이트(운영 주소)에서는 **결제·환불을 에이전트가 하지 않음** — 사용자가 직접
  - Supabase 키 없이 빌드 확인: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= npm run build`

---

## 6. 수정 요청 이력 (중간 점검)

1. 강의에 section/lesson 추가
2. 히어로: 카메라 <참고1>처럼, "빛 움직이기" 제거, 인스펙터 추가 / 전시실: SSAO + 모서리 음영
3. 히어로: W 전진 시 일찍 밀림 수정 / 글꼴 Geist + Pretendard
4. 히어로: A·D 키 안 먹힘 수정
5. 히어로: 카메라 조작만 <참고1>과 완전히 같게
6. 전시실: 작품 왼쪽 벽, 반사 고해상도, 작가의 한마디, 조명 체크박스 수정, 작품 사진 교체(WebP), SSAO 반경 0.3 / 히어로: 반사 고해상도, 구 충돌체 + 미끄러짐 + 스프링 암, 벽 3면 + 천장
7. 관리자: 탭 순서·아틀리에 명칭, 작품 스케일을 렌더링 전시실로, 기본 시점 편집, Paint Surface, 썸네일 넘침 수정, FPS 표시 / 히어로: Rasterize 탭 제거
8. <참고_dq> 쿼터니언·듀얼 쿼터니언 → math.wat·math.wgsl 포팅
9. 카메라 보간에 ScLERP 적용 (전시실 투어 · 히어로 기본 시점 · 관리자 기본 시점으로 이동)
10. 관리자: Hierarchy 그룹 접기, 조명 Rail Offset, Main Camera 미리보기 연동, 저장 안 된 변경 표시 / `quat_to_euler_zxy`
11. 관리자: 「렌더링」 명칭, Hierarchy·Inspector 순서 바꾸기, 조명 Transform 패널 + 기본 위치·회전으로, 연동 기본 꺼짐
12. 전시실 작품 절두체 컬링 (compute + 간접 그리기) + GPU 시간 측정. FOV·화면 비율·near/far 변화 자동 반영 확인 (Near/Far 슬라이더는 사용자 요청으로 제외)
13. 컬링 통계 분모를 "그릴 수 있는 작품 수" 기준으로 (공개 전 9 · 그림자 9×9=81 / 공개 후 18 · 12×18=216) → 커밋 `31d0757` + 이 문서 갱신, **`main` 에 병합 완료**
14. **PBR**(A안: Unreal·Filament Standard + Clear Coat + Burley) + 관리자 PBR 토글 + Materials(벽·천장·바닥·캔버스). Gloss → 캔버스 Roughness. 검증: PBR 꺼짐 캡처가 `main` 과 히어로 **완전 동일**, 전시실 1픽셀 1/255 차이(재캡처해도 같음 — 셰이더 재구성에 따른 컴파일 차이로 봄). 성능: 전시실 메인 6.01~6.02 → 6.26ms, 히어로 메인 12.50~12.95 → 12.88~13.12ms (+0.2~0.4ms). → `main` 병합 완료
15. 전시실: 모아보기 성공 기억(관리자 기간, 새로고침해도 공개 상태) · 모아보기 → 처음 위치 크레인 이동 · 패널 오른쪽 배치 · 강사 전용 디버그 패널(그리드 보기·남은 시간·기록 지우기). 검증: 실제 9점 관람 → 기록 → 새로고침 공개 유지, 25시간 전 기록 → 만료·삭제, 크레인 경로 직선(x 0→1.65, y 1.55→2.4, 복도 안) 중간 캡처에 복도 전체+그리드, 디버그 체크 시 기록 안 남김. → `main` 병합 완료
16. 전시실: FPS 표시가 화면 밖으로 나가던 문제 수정(위치 CSS 를 FpsBadge 한 곳으로), 모아보기/처음 위치 패널 배경 불투명도 슬라이더(관람), 패널별 숨기기 「–」 → 오른쪽 탭. 검증: 1920폭 FPS x 929~991(가운데)·헤더 아래, 390폭 iframe 에서 FPS·패널·탭 모두 화면 안, 숨김 상태 새로고침 후 유지. → `main` 병합 완료
17. 렌더링 **프리셋 5개 + 배포 기본**(「기본값을 바꾸는」 대신) · 「기본값」→「초기값(코드)」 · FPS 표시 강사 전용. 검증(개발 서버): 슬롯 저장 → JSON 기록, 저장 안 된 변경이 그대로 유지(페이지 새로고침 없음), 불러오기 시 FPS 표시 유지, = 표시, ★ 지정 후 저장값 없는 방문자 = ★ 프리셋(노출 2.2·FPS 꺼짐), 아틀리에 비로그인 FPS 숨김/강사 표시, 전시실 강사 표시. 테스트 프리셋은 빈 파일로 되돌림. → `main` 병합 완료
18. 프리셋 「불러오기」 → 미리보기 카메라를 프리셋 기본 시점으로 ScLERP 이동(「기본 시점으로 이동」과 같은 동작) · 전시실 작품 카드 사진 크게 보기(A안). 검증: 불러오기 후 미리보기 시점이 프리셋 값(yaw 35 · pitch 13.4)에 도착(저장 안 하고 되돌림), 사진 보기 — 가로 작품(1470×430) 맞춤 127% · 더블클릭 200%(상한, + 비활성) · 드래그 범위 제한 · 0 맞춤 · ✕/Esc 는 카드로, 정사각 작품(1200²) 72% → 144% · 위아래 끝에서 멈춤. 핀치·실제 전체 화면 전환·모바일 폭은 미확인. → `main` 병합 완료
19. 관리자 Main Camera: Hierarchy **Cameras › Main Camera**(접기), Inspector **Transform(항상 연동·편집하면 카메라 이동·저장 안 함) / 기본 시점 / Camera / Controls** 분리, 「미리보기와 연동」 삭제 → 「기본 시점으로 저장」으로 명시 저장. 검증: 아틀리에 — 카메라 이동 시 Transform 이 따라옴(저장 안 된 변경 없음), Transform Yaw 입력 → 카메라 yaw -15, 「기본 시점으로 저장」 → 기본 시점 yaw -15·「저장 안 됨」·버튼 비활성(되돌림). 전시실 — 작품 3 자동 이동 중 Transform 갱신, setPose 반영, Cameras 접기/펼치기. → `main` 병합 완료
20. **(2026-12-04, `feature/orders-gallery-touch-video` → `main` 병합 완료)** ① 관리자 › 주문: 검색(주문번호·주문자·상품·회차·받는 분·연락처·주소, 공백 = AND)·상태(복수)·상품·**오프라인 회차**(날짜·시간·장소 표시, 「전체 과정(회차 미선택)」)·기간·결제수단·배송 필터, 정렬 5종, 주문자 이름 클릭 = 그 주문자만, **클래스별 묶어보기**(오프라인은 회차별 소계: 주문·결제 완료/정원·대기·실패·취소·매출, 누르면 그 조건 목록), **CSV 내려받기**(필터 결과, 상품 필터가 있으면 그 상품 줄만, 상품 줄 단위, UTF-8 BOM, 수식 주입 방지), 새로고침, 200건씩 더 보기. 주문은 탭을 열 때 1,000건씩 **전부** 읽고(상한 2만) 계산은 브라우저(A안 — 수천 건 이하 전제, 커지면 DB 함수로 서버 필터 B안) — `src/components/admin/OrderManager.tsx` ② 수강생 갤러리: 그리드 **3:4**(인스타 프로필 그리드), 게시물 사진 「⤢」·더블클릭 → `PhotoZoom`(Esc 는 확대만 닫음) ③ 전시실 터치 **「3D 조작」** 버튼(터치 기기만): 한 손가락 둘러보기(잡고 끄는 방향) · 두 손가락 벌리기 앞뒤(화면 높이 = 4m) · 두 손가락 끌기 좌우·높이(화면 높이 = 2m), 관리자 Move/Look Speed 따름, 탭 = 작품 선택(두 손가락 손짓 뒤엔 무시), 끄면 기존 탭·스와이프 — `tour.ts touchStep/freeTouch` ④ 관리자 클래스 편집: 「재생 가능」 레슨에 **「▶ 영상 보기」** → 레슨 줄 아래 Mux 플레이어(강의실과 같은 서명 재생, 누를 때만 로드). 검증: 프로덕션 빌드 + 실제 강사 세션 — 주문 3건으로 검색·상태·상품·정렬·묶어보기·주문자·CSV(열·BOM) 확인, 오프라인 회차 드롭다운 확인(오프라인 주문이 없어 회차별 소계 실데이터는 미확인), 영상 4초 재생, 갤러리 비율 0.75·확대·Esc, 전시실 합성 터치로 회전 −18°(100px)·전진 0.44m·이동·탭 동작 일치. **실제 터치 기기 확인은 사용자**
21. **(2026-12-05, `feature/atelier-renewal` → `main` 병합 완료)** 기획(`docs/05-atelier-renewal.md`) → 중간점검(사용자: 로고 A · 녹차색 기본 · 빛 섹션 = 히어로 작품 · 로고 그려지는 애니메이션 넣기 · 나머지 추천안) → 구현. ① **색**: 갈색 제거 — `--accent` 올리브 `#4F6A31`(링크·선택·포커스), `--accent-ink #3C5224`, 키 컬러 `--key #B7CF8F`·`--key-hover`·`--key-line` 은 **`.btn-key`(행동 버튼)에만**: 히어로·마무리 「클래스 예약하기」, 클래스 「신청하기/수강 신청」, 키트·장바구니 「장바구니 담기/결제하기」, 토스 결제 버튼, 전시실 「첫 작품부터 보기」·「모아 보기」. 하드코딩 갈색(로고·갤러리 아바타·전시실 점/번호·영상 플레이어 막대·관리자 라벨·태그·선택색) 교체, 경고 호박색 `#8A5A12` 는 유지 ② **로고**: `src/components/site/LogoMark.tsx` — ⏻ 를 물감 한 획으로(currentColor + 녹차색 물감 덩어리, SVG 질감 필터), 그려지는 애니메이션(0.9s — 처음 열 때·페이지 전환·로고 클릭마다 다시, `key={pathname#클릭수}` 로 다시 마운트. 미리 만든 공통 헤더에선 숨겼다가 실제 헤더에서 그려짐), 푸터에도. 파비콘 `src/app/icon.svg`(다크 모드 탭이면 크림색) · `src/app/apple-icon.png`(180px) ③ **홈**: 3D 가 PC·모바일 모두 첫 화면 전체, 소개글은 `HeroView` children 으로 3D 위에 겹침(글 영역 pointer-events 통과 → 드래그 그대로, 인스펙터 열면 비켜 줌), 제목 줄마다 떠오르는 등장. 섹션: 공감(「네, 알겠습니다.」 큰 대사) → 손(촉각 정화, 누르는 힘·미는 방향·멈춘 자리) → 빛(`LightShift` 오전/오후/저녁, 사진 1장 + 필터) → 임파스토 → 안심 → 클래스 → 전시실 → 마무리 CTA → 오시는 길 ⑤ **작품 오른쪽 배치**(사용자 요청, 참고 스크린샷): 넓은 화면(> 900px)에서 히어로 작품을 **렌즈 이동**(`CameraState.shiftX`, 투영 행렬 x 행 += shift·w 행, `screenRay` 도 보정)으로 오른쪽에 — 이동량 = 글 칸 폭 ÷ 화면 폭(최대 0.32), 회전·줌 중심은 작품 그대로, 인스펙터를 열거나 좁은 화면이면 가운데(0.45s 부드럽게) ⑥ **2차 수정**(사용자 요청): 홈 본문 섹션을 **가운데 한 줄기**로(제목 30~50px, 본문 17~19px, 위에 짧은 세로선 표지), 섹션 위아래 여백 130~210px, 손·임파스토 섹션은 옅은 띠 배경 · 제목 **단어 등장** `RevealTitle`(단어마다 가려진 줄 아래에서 70ms 간격으로 떠오름, 화면에 들어올 때마다 위·아래 스크롤 모두 다시 재생 — 히어로 h1 은 `eager` 로 서버 HTML 부터 재생) · PC **「3D 조작」 버튼**(터치 전용이던 것을 공용으로): 꺼짐 = 휠·방향키는 페이지 스크롤(드래그 회전은 됨), 켜짐 = 휠 줌·방향키·WASD, 히어로가 30% 미만으로 보이면 자동 꺼짐 — `OrbitController.attach({ allowWheel })` · 사진 공통 **얕은 그림자** `--shadow-photo`·`--shadow-photo-hover`: 클래스 카드 사진(올리면 3px 떠오름)·상세 표지·상세 이미지·키트 사진·장바구니 썸네일·수강생 갤러리 타일(간격 4→6~14px, 모서리 6px, 올리면 떠오름)·빛 섹션·전시실 카드 ④ **마이크로 인터랙션**: 버튼 호버 떠오름·누름(0.97)·화살표 이동, 메뉴 밑줄 그어짐, 푸터·텍스트 링크 밑줄, 스크롤 등장 `Reveal`(IntersectionObserver 1개 공유·보이면 해제, `scripting: enabled` 일 때만 숨김), 클래스 목록 2번째 줄부터 등장(첫 줄은 바로 — LCP 보호), 갤러리 타일 사진 1.04배, 키트 카드 떠오름. transform·opacity 만, `prefers-reduced-motion` 이면 끔. 검증: tsc · `npm run build` 통과, 개발 서버(PC) — 3D 로드·글 영역 드래그 회전·인스펙터 열면 글 숨김·스크롤 등장·빛 전환·마무리 CTA·전시실 녹차색 버튼 확인, 모바일 폭(390px, 헤드리스)에서 3D 첫 화면 + 하단 글 배치 확인. **실제 휴대폰 확인은 사용자** (참고: 개발 서버는 `localhost` 로 열 것 — `127.0.0.1` 은 Next 개발 리소스가 막혀 3D 가 「준비 중」에서 멈춤)
22. **(2026-12-05~06, `feature/hero-artworks-light-curve` → `main` 병합 완료)** ① **Directional Light 스플라인 애니메이션**(Auto Rotate 제거) — `src/scene/lightCurve.ts`(Unity AnimationCurve 방식: 정점 t·v·in·out·모드 Auto/Free/Broken/Linear/Constant, 3차 Hermite, 반복 Loop/Ping-Pong/Once, Auto 는 넘침 방지), 값은 **절대 각도**(켜진 곡선이 Transform 회전을 대신). 엔진: 곡선 → `eulerZXY` 쿼터니언 → `forward` 빛 방향, 표시용 오일러는 `toEulerZXY` 로 되돌림(`engine.getLightRotation`), 시계 `getAnimTime/setAnimTime/setAnimPaused/setAnimAllowed`. 관리자 Directional Light › **Animation (Spline)** 패널 + `CurveEditor.tsx`(더블클릭 추가 · 드래그 이동(Ctrl 0.1초·1°) · Delete/우클릭 삭제 · 기울기 핸들 · 휠 확대 · 눈금자 스크럽 · ▶⏸ · ⤢ 크게 편집 · 곡선별 켜기 · 길이 · 전체 이동 · 프리셋 sin/cos/범위 왕복/한 바퀴 회전/숨쉬기/해돋이→해질녘/정지 · Y ±88° 밖 경고), 애니메이션 중 Transform Rotation X/Y 는 읽기 전용(빨간 칸)으로 초당 10회 따라감. 방문자 인스펙터는 「조명 애니메이션」 켜기/끄기만, 「동작 줄이기」 방문자는 멈춤(직접 켜면 움직임). 설정 **v10**(Auto Rotate ≠ 0 → 같은 속도 한 바퀴 회전 곡선), 프리셋 JSON 의 autoRotate 제거. 기본 곡선(꺼짐)은 Y 40°~80° 24초 왕복 ② **아틀리에 작품 교체** — `src/scene/heroArtworks.ts`(목록 · 재생 목록 · 자동 전환 주기(최소 10초)·차례/무작위, 대표 작품 = 재생 목록 첫 작품 → 홈 「빛」 섹션 사진도), 저장 `site_settings('hero.artworks')` 0.7초 자동 저장(`saveHeroArtworks`, **SQL 불필요** — 기존 강사 쓰기 정책), 이미지 Storage `site-images/hero/`(작품 삭제 시 파일도 삭제). 업로드 `uploadHeroArtwork`: Color → WebP q90 긴 변 2048, Height → 회색조(Rec.709) **무손실**, Color 크기에 맞춤, 비율 2% 넘게 다르면 경고. 관리자 렌더링 › 아틀리에 Hierarchy **Artworks**: 「재생 목록 · 자동 전환」(순서 끌기·넣기/빼기·새 작품 올리기) + 작품별(정보·Scale 긴 변 30~180cm·이미지 교체·「지금 이 작품 보기」·삭제) — `HeroArtworkPanels.tsx` ③ **비율·크기 대응 메시**: 캔버스 상자·그림 면 격자 Nx×Ny(칸 정사각형, 긴 변 = 품질 칸 수), 텍스처 비율대로(긴 변 = heroTextureSize), 하이트맵 가장자리 페이드 실제 거리 기준(정사각형은 이전과 같음), 카메라 충돌 상자(`setHeroCanvasSize`), 그림자 범위. `engine.setHeroArtwork(setup, {fade})` — 사진을 먼저 받고 0.3초 어둡게 → 교체 → 0.3초 밝게, 크기만 바뀌면 텍스처 재사용. 방문자 자동 전환은 히어로가 30% 이상 보이고 탭이 보일 때만 시간을 셈(`useHeroArtwork.ts`). 검증(목업 모드 개발 서버 + 헤드리스 Chrome CDP, 실제 DB 쓰지 않음): 곡선 단위 테스트 17/17, 오일러→쿼터니언→오일러 64,261점 최대 오차 5.3e-4°·빛 방향 차이 3.5e-7, 실제 마우스로 정점 추가·Ctrl 드래그·핸들(Auto→Free, Broken 한쪽만)·우클릭/Delete 삭제·눈금자 20초 → Transform X 60.0° Y 1.4°, 3:4 테스트 작품 → 캔버스 0.9×1.2m·격자 384×512·텍스처 1536×2048, Scale 60cm 텍스처 재사용, 자동 전환 10초 간격·스크롤로 벗어나면 멈춤, 하이트맵 픽셀 오차 0·회색조, 그림자 패스 0.003ms(애니메이션 켬/끔 GPU 합 차이 측정 오차 이내), 390px 화면·햄버거 메뉴 표시, 콘솔 오류 0(목업 모드 하이드레이션 불일치 수정 — `serverSnapshot`), `tsc`·`npm run build` 통과
23. **(2026-12-06~07, `feature/home-interactions` → `main` 병합 완료)** 홈 섹션 인터랙션 — 원칙 「한 섹션에 하나」(공감·안심은 조용히), 키 컬러는 작은 곳만, 저절로 움직이는 건 처음 한 번, `prefers-reduced-motion` 이면 완성 상태. ① **빛 섹션 WebGPU 다시 비추기** — `src/gpu/relight.ts` + `shaders/relight.wgsl`: 대표 작품 Color + Height → 히어로와 같은 `preprocess.wgsl`(smoothHeight · buildNormal + AO) → 화면 삼각형 하나에 Lambert + GGX 약한 광택 + 하이트필드 자기그림자(히어로 microShadow 방식). 시각 슬라이더 10:00~19:00(5분, 표시점 오전 10시·오후 3시·저녁 7시 누르면 이동) → `src/scene/daylight.ts`(방위각·고도·색·세기·창가 밝기 차 키 5개, smoothstep): 오전 = 왼쪽 낮은 흰 빛(그림자 길게), 오후 3시 = 높고 고른 빛, 저녁 7시 = 오른쪽 낮은 따뜻한 빛. 그리기는 시각이 바뀔 때만(끄는 동안 걸음 12, 손 떼면 32). 처음 보일 때 한 번 3시 → 10시(결이 드러나는 연출 — 제안 때 「10시 → 3시」라고 했으나 결이 드러나는 쪽이 낫다고 보고 바꿈). 틀 = 작품 비율(세로 작품은 화면 높이 72%까지). WebGPU 없거나 실패 → 예전 사진 + 필터. **GPU 장치 공유** `src/gpu/device.ts`(참조 횟수, 마지막 사용자가 release 하면 destroy) — 히어로 엔진도 이걸 씀(`Engine.dispose` 는 텍스처 정리 + release, 예전 `device.destroy()` 대신) ② ~~손 섹션 나이프 획~~ **(사용자 요청으로 되돌림 — 원래 카드)** ③ **진행 표시줄** `ScrollCues.tsx` — 헤더 아래 2px `--key-line`, 히어로를 지나면 나타남(본문 기준 0~100%, passive scroll + rAF, transform 만) · **스크롤 안내**(넓은 화면, 히어로 아래 가운데 SCROLL + 선 3번 내려감, 스크롤하면 사라짐) ④⑤ ~~임파스토 층 단면 · 전시실 카드 작품 9점 띠~~ **(사용자 요청으로 되돌림 — 입체감·빛·흔적 3칸 목록, 원래 전시실 카드. 관련 파일 삭제)** ⑥ **오시는 길 카카오맵** `VisitMap.tsx` — 성수역 근처 「샘플 위치」 핀(37.5446, 127.0559), 휠 확대 끔 + 확대 버튼, 섹션 가까이서만 SDK 로드, 「카카오맵에서 보기·길찾기」 링크. 키(`NEXT_PUBLIC_KAKAO_MAP_KEY`) 없으면 격자 자리 표시 + 링크 ⑦ 공감 섹션 마지막 질문에만 녹차색 밑줄 그어짐, 마무리 CTA 의 「전시실 먼저 둘러보기」는 삭제했다가 되살림. 검증(목업 모드 개발 서버 + 헤드리스 Chrome, 1600×900 · 390×844): 빛 섹션 GPU 켜짐·시작 연출 후 10:00·시각별 캡처, 히어로와 장치 공유 true, 다른 페이지 갔다 와도 둘 다 다시 생성·공유, 전시실 엔진 정상, 그리기 시간(제출→완료, 648²) 걸음 32 = 9.2ms · 12 = 4.1ms, 단면 캡션에 작품명(B 적용), 진행 표시줄 끝 0.97, 동작 줄이기 = 10:00·획/단면 숨김 없음, `tsc`·`npm run build` 통과

24. **(2026-12-07, `feature/artwork-inquiry` → `main` 병합 완료)** 전시실 작품 상세 카드(「이미지로 보기」 · 3D 안 되는 브라우저의 이미지 목록도 같은 카드)의 **아래쪽(이전/다음 바로 위)에 붙인 「작품 문의하기」** (작가의 한마디와 떨어지게 — 넓은 화면은 카드 최소 높이 min(600px, 화면−100px), 문의+이전/다음 묶음 margin-top:auto; 좁은 화면은 최소 높이 없음) — `src/components/three/ArtworkInquiry.tsx`. 녹차색 `btn-key` + 말풍선 아이콘, 카드가 열릴 때 빛이 한 번 스침(동작 줄이기면 생략), 누르면 작품 번호·제목·연도·재료·크기 + 「구매(소장)를 문의드립니다」를 클립보드에 복사하고 안내(2.4초, 복사 실패 시 작품 번호를 적어 달라는 안내) + 새 창으로 `https://pf.kakao.com/{채널ID}/chat`. 채널 ID `NEXT_PUBLIC_KAKAO_CHANNEL_ID`(`_DalxmX`, 공개 값 — `.env.local` 에 넣음, Vercel 에도 넣어야 운영에 버튼이 보임), 없거나 형식(`_영숫자`)이 틀리면 버튼 숨김 — `kakaoChannelChatUrl()`(`src/lib/env/public.ts`). 카카오 채팅 링크는 첫 메시지를 미리 채울 수 없어 클립보드 방식. 위치는 사용자 선택 A(상세 카드만; 3D 캡션 바·모아보기 패널은 넣지 않음). 검증: 개발 서버 — 카드에 버튼·링크(`_blank`) 표시, 실제 클릭으로 복사 안내 표시, 채널 홈(`pf.kakao.com/_DalxmX`) 「로그아웃 아틀리에」 열림, `tsc`·`npm run build` 통과

25. **(2026-12-07, `feature/local-dev-env` → `main` 병합 완료)** **새 PC 에서 clone 하면 예전 내용이 보이는 문제**. 증상: 집 PC 에서는 정상, 노트북에서 GitHub 최신 버전을 clone → `npm run dev` → 「카카오로 시작하기」로 관리자 로그인 → 전시실 등이 예전 작업 내용. **원인**: `.gitignore` 의 `.env*` 때문에 `.env.local` 은 clone 에 따라오지 않음 → Supabase 키 없음 → **1단계 목업 모드**: 로그인은 실제 카카오가 아닌 체험 계정(「카카오로 시작하기」 = 목업 수강생, 「강사(관리자)로 체험하기」), 전시 작품은 코드 초기값(`artworks.ts`)+이 브라우저 저장값, 렌더링 설정은 프리셋 JSON(★)+코드 초기값 → DB 에 저장한 최신 작품·설정이 안 보여 "이전 버전"처럼 보임. 확인: 노트북 폴더에 `.env.example` 만 있었고 개발 서버 시작 로그에 `Environments: .env.local` 없음. **해결(A)**: 사용자가 집 PC 의 `.env.local` 을 노트북 프로젝트 루트로 옮김(키 14개 — 값은 문서·대화에 남기지 않음, 로컬은 `NEXT_PUBLIC_SITE_URL=http://localhost:3000`) → **개발 서버 재시작**(`next.config.ts` 의 Supabase 이미지 호스트는 시작 때 한 번만 계산) → 목업 체험 계정 로그아웃 후 카카오로 다시 로그인. **재발 방지(B)**: ① `src/components/site/MockModeBanner.tsx`(+`mockBanner.module.css`) — 개발 서버 + Supabase 키 없음일 때만 화면 아래 가운데 호박색 띠 「목업 모드 — .env.local 에 Supabase 키가 없어 DB 가 아닌 코드 초기값…」(✕ 로 닫기, 새로고침하면 다시), 프로덕션 빌드에서는 그리지 않음, `layout.tsx` 에 배치 ② `next.config.ts` — 키 없으면 개발 서버 터미널에 경고 3줄 ③ 로그인 목업 버튼 「카카오로 시작하기 (체험 · 목업)」 ④ 관리자 탭 줄 목업 안내를 굵은 호박색 「목업 모드: DB 내용이 아님 …」으로. 검증: `tsc`·`npm run build` 통과, 임시 개발 서버(3210) — `.env.local` 있음 = 띠 없음(로그 `Environments: .env.local`), 키를 빈 값으로 덮어 실행 = 터미널 경고 + 홈·로그인 HTML 에 띠 표시. 사용자 노트북에서 실제 카카오 로그인 후 DB 내용 표시는 사용자 확인

26. **(2026-12-08, `feature/local-dev-env` → `main` 병합 완료)** **개발 서버 관리자에서 저장하면 배포 사이트에 늦게 반영되는 문제**. 증상(사용자 질문): 개발 서버 관리자 › 아틀리에에서 새 작품을 올리면 배포 사이트에 안 보임. **원인**: 데이터(DB `site_settings`·Storage)는 개발 서버와 배포 사이트가 같은 Supabase 라 즉시 공유되지만, 공개 페이지는 `"use cache"` + `cacheLife("hours")`(다시 만드는 주기 1시간) 캐시를 보여 주고, 저장 후 `updateTag` 는 **그 요청을 처리한 서버의 캐시만** 지움 → localhost 에서 저장하면 Vercel 캐시는 최대 약 1시간 예전 내용(렌더링 설정·프리셋·전시 작품·클래스·키트도 같음). 임시 방법: 배포 사이트 관리자에서 한 번 저장하면 즉시 반영. **수정(B 승인)**: ① `src/lib/cacheSync.ts` `expireTags(...tags)` = `updateTag` + `REVALIDATE_TARGET_URL`·`REVALIDATE_SECRET` 이 있으면 응답 뒤(`after`) 그 서버 `/api/revalidate` 에 같은 태그 POST(8초 제한, 실패해도 저장 결과에 영향 없음 — 터미널에 `[cacheSync]` 로그, 대상이 자기 주소면 보내지 않음). 관리자·주문·영상·갤러리·결제 Server Action 의 `updateTag` 를 모두 교체(키트 삭제는 kits+courses 한 번에) ② `src/app/api/revalidate/route.ts` — POST 만, `Authorization: Bearer <REVALIDATE_SECRET>`(sha256 후 timingSafeEqual), 태그는 `TAG` 값만(zod), `revalidateTag(tag, { expire: 0 })`(다음 방문이 예전 내용 없이 새로 만듦), 비밀 값이 없으면 404. `proxy.ts` matcher 에서 제외 ③ `.env.example` 에 두 변수 설명(값 만드는 명령·배포 주소 예시 포함) + 머리말에 「목업 모드 = 코드 초기값」·「다른 PC 에서 clone 하면 .env.local 복사」·「값을 바꾸면 개발 서버 재시작」 안내(변수 이름이 노트북 `.env.local` 과 모두 같음 확인) ④ 노트북 `.env.local` 에 `REVALIDATE_SECRET`(무작위 32바이트, 값은 문서·대화에 남기지 않음) + `REVALIDATE_TARGET_URL=https://page-atelier-impasto.vercel.app` 추가(에이전트). **사용자가 할 일**: Vercel 환경 변수에 **같은** `REVALIDATE_SECRET`(노트북 `.env.local` 에서 복사, `REVALIDATE_TARGET_URL` 은 넣지 않음) → (병합·push 완료 — Vercel 자동 배포) 배포 전에는 Vercel 에 경로가 없어 개발 서버 터미널에 경고만 뜸 · 집 PC `.env.local` 에도 두 줄 복사 · 개발 서버 재시작. 검증(프로덕션 빌드 `next start`): 인증 없음·틀린 값 401, 없는 태그 400, GET 405, 비밀 값 미설정 404, 올바른 요청 200 → `/class` 캐시 HIT → **MISS**(다시 만듦) → HIT. `tsc`·`npm run build` 통과. 개발 서버 저장 → 배포 사이트 반영의 실제 연결은 Vercel 설정·배포 후 확인 필요(사용자). 참고: 배포 사이트에서 이미 열려 있던 탭은 새로고침해야 새 값(스토어 hydrate 는 처음 한 번)

27. **(2026-12-08, `feature/remote-sync-status` → `main` 병합 완료)** **26번 동기화 실패 수정 + 관리자 화면에 반영 결과 표시**. 증상: 개발 서버 관리자에서 아틀리에 작품을 삭제했는데 배포 사이트에 그대로(「Starry_Night」 남음). 확인: 개발 서버 홈 4점 · 배포 사이트 5점(Vercel CDN `HIT`) → DB 삭제는 정상, 캐시만 예전. Vercel `/api/revalidate` 는 인증 없이 401(비밀 값·새 코드 배포됨), 노트북 비밀 값으로 직접 보내면 200 → `REVALIDATED` → 작품 사라짐 = **받는 쪽 정상, 개발 서버가 보내지 않음**. **원인**: 노트북 `.env.local` 의 `NEXT_PUBLIC_SITE_URL` 이 배포 주소(`https://page-atelier-impasto.vercel.app/`)였고, `cacheSync.remoteTarget()` 의 「자기 자신에게 보내지 않기」가 이 값과 대상 주소를 비교 → 같다고 보고 **요청을 건너뜀**(오류·로그 없음). **수정**: ① 자기 자신 판단을 `process.env.VERCEL`(배포 사이트에서 실행 중)로 바꿈 — `NEXT_PUBLIC_SITE_URL` 값과 무관 ② 관리자 저장은 결과를 기다림: `expireAndSync(...tags)` → `RemoteSync`(`ok` / `fail` + 이유: 401 비밀 값 불일치 · 404 미설정·배포 전 · 응답 없음 8초 · 요청 실패), `AdminResult.remote` 로 돌려줌(관리자 `actions.ts` 13곳). 갤러리·결제·주문·영상은 지금처럼 `expireTags`(after, 로그만) ③ 화면: `src/data/remoteSync.ts`(결과 스토어, 실패 태그 모아 두기) · `RemoteSyncStatus.tsx` 관리자 탭 줄 오른쪽 「✓ 배포 사이트 반영 HH:MM:SS」 / 빨간 「배포 사이트 반영 실패 (이유) [다시 시도]」 — 다시 시도는 새 Server Action `retryRemoteSync(tags)`(강사 확인 후 캐시만 다시 지움). 대상 미설정(배포 사이트·설정 없는 PC)이면 아무것도 안 보임. 결과를 넣는 곳: `adminRepo`(클래스·키트·수강생 작품) · `artworkStore` · `heroArtworks` · `presets` · `settings`. 검증: `tsc`·`npm run build` 통과, 노트북 개발 서버 + 실제 강사 세션에서 바뀐 것 없는 렌더링 설정 「저장」 → 수정 전: 표시 없음·Vercel `HIT` 그대로(재현) / 수정 후: 1.3초 만에 「✓ 배포 사이트 반영」, Vercel 다음 요청 `REVALIDATED`. 실패 표시·「다시 시도」는 화면에서 직접 확인 못 함(코드 경로만). 개발 서버 쪽 코드라 Vercel 재배포 없이 바로 적용(집 PC 는 pull 필요). 참고: 로컬 `NEXT_PUBLIC_SITE_URL` 은 `http://localhost:3000` 권장(메타·OG 주소용 — 로그인은 접속 주소를 쓰므로 영향 없음)

28. **(2026-12-08, `feature/artwork-paint-surface`, main 병합)** **아틀리에 Paint Surface 작품별 값** (사용자 요청 + A안 「기본값 따름」 방식 · B1 Roughness 는 장면 전체 값 유지, 승인). 대상 3항목: Height Scale(mm) · AO Strength · Heightfield Self-Shadow. **우선순위**: ① 히어로 인스펙터(방문자 체험, 저장 안 함) — 방문자가 건드린 항목만, 작품이 바뀌어도 유지, 「원래 값으로」로 해제 ② Settings › Paint Surface 「모든 작품에 적용」(`render.paintUnified`, 없으면 끔 — 버전 안 올림, 렌더링 「저장」으로 저장)이 켜져 있으면 Settings 값으로 통일 ③ 작품별 값(`HeroArtwork.paint`, 「이 작품 값」으로 바꾼 항목만 저장 — `hero.artworks` 와 함께 0.7초 자동 저장, SQL 불필요) ④ Settings 값(= 기본값). 체크를 꺼도 작품별 값은 남음. **코드**: `src/scene/paintSurface.ts`(PAINT_KEYS·라벨 · parsePaintOverride · artworkPaint · omitPaint · withPaint · paintSig · changedPaintKeys) · 엔진 `baseSettings`(받은 설정) + `paint`(작품 값) → `settings` = 덮은 값, `setPaint(p)`, `setHeroArtwork(setup, { fade, paint })` 는 새 작품 텍스처 반영 **전에** 값을 바꿔 노멀·AO 전처리가 새 두께로 한 번만 돎(크기·사진이 같으면 setPaint 만) · `useHeroArtwork(..., { paintOmit })` 가 지금 작품의 값을 계산해 엔진에(작품이 바뀔 땐 setHeroArtwork 가, 같은 작품에서 값만 바뀌면 setPaint) · `HeroView`: 인스펙터에 지금 작품의 실제 값 표시, 바꾼 항목은 `paintTouched` 로 작품 값보다 우선, 건드리지 않은 항목은 사이트 값 그대로 둠(작품 값이 섞여 들어가 다른 작품에 남지 않게) · 관리자 Settings Paint Surface: 「모든 작품에 적용」 체크 + 안내(작품 값 가진 작품 수) + 미리보기 작품이 작품 값을 쓰는 항목이면 노란 안내 · Artworks › 작품 › **Paint Surface 패널**(`ArtworkPaintPanel`, 항목마다 「기본값 따름 · 값」/「이 작품 값」 ↔ 슬라이더·체크 + 「기본값 따름」, 통일 켜짐이면 노란 안내) · 홈 「빛」 섹션도 대표 작품의 작품 값 두께 사용 · 서버 zod `heroArtworkSchema.paint`(범위 검사). **검증**(목업 모드 개발 서버 3001 — 프로젝트를 `.env*` 없이 scratchpad 로 복사, 실제 DB 안 씀): 관리자 작품 「이 작품 값」 Height 8 → 엔진 실제 8 · 기본 3.2 · 저장값 `{heightScale: 8}` / 「모든 작품에 적용」 켬 → 실제 3.2·작품 값 무시, 끔 → 8 로 복귀 / 미리보기 안내 표시 / 홈: 엔진 8(작품 값), 인스펙터 Height 표시 8 → 5 로 바꾸면 실제 5(작품 값 무시) → 「원래 값으로」 → 8 복귀 / AO 만 바꿔도 Height 기본값(3.2)은 그대로(작품 값이 섞이지 않음). `tsc`·`npm run build` 통과. 미확인: 작품 2점 이상 자동 전환 중 인스펙터 값 유지(코드 경로만), 실제 Supabase 저장
29. **(2026-12-08, `feature/artwork-paint-surface`, main 병합 — 28번 후속)** **「모든 작품에 적용」이 켜져 있으면 작품별 Paint Surface 잠금** (사용자 제안 + A안 승인). 켜져 있으면 작품 값이 쓰이지 않으므로 Artworks › 작품 › Paint Surface 의 슬라이더·숫자 칸·체크·「이 작품 값 / 기본값 따름」 버튼을 모두 비활성(흐리게, 저장된 값은 그대로 보임 — 끄면 그 값으로 돌아감), 위에 노란 안내 「Settings 에서 「모든 작품에 적용」이 켜져 있어 잠겨 있어요」 + **「Settings 열기」**(Hierarchy Settings 선택 + Paint Surface 패널로 스크롤 — 체크 자체는 Settings 에서 끔: 장면 설정이라 렌더링 「저장」이 필요하므로 작품 패널에서 몰래 바꾸지 않음). Settings › Paint Surface 값은 체크가 꺼져 있어도 기본값으로 쓰이므로 항상 입력 가능. 코드: `fields.tsx` Slider·NumberBox 에 `disabled`, `ArtworkPaintPanel`(locked · onOpenSettings), `HeroArtworkInspector` → `onOpenSettings`, `heroArt.module.css` .locked·.lockBar·.mini:disabled. 검증(목업 모드 개발 서버 3001, 실제 DB 안 씀): 체크 켬 → 컨트롤 5개 모두 disabled · 안내 표시 · 엔진 3.2(통일), 「Settings 열기」 → Settings 선택·Paint Surface 패널이 화면 안으로 스크롤, 체크 끔 → 컨트롤 모두 활성 · 안내 없음 · 엔진 8(작품 값). `tsc`·`npm run build` 통과
30. **(2026-12-08, `feature/artwork-paint-surface`, main 병합)** **Light › Animation 계단(부하 줄이기) X·Y 따로 + 초당 횟수로 조절** (사용자 제안 A안 승인 — 12-06 보류 항목). 곡선마다 `AnimCurve.stepOn`(사용) · `stepRate`(초당 1~30번, 정수) — 간격(ms)은 표시만(= 1000 / 횟수), 「사용」을 끄면 그 곡선은 매 프레임 부드럽게(횟수 칸은 잠기고 값은 남음). **예전 값 호환**: 곡선에 값이 없으면 예전 공통 `LightAnimation.stepMs` 를 읽어 X·Y 모두 같은 횟수로(100ms → 10번, 0 → 사용 안 함) — 배포 사이트·프리셋 동작 그대로, 버전 안 올림. 편집하면 두 곡선에 값을 적고 `stepMs` 는 지움. **엔진**: `animStepKey` 가 켜진 곡선마다 floor(시간 × 횟수) — X·Y 중 하나라도 계단이 바뀔 때만 빛·그림자·화면을 다시 그림(같은 순간이면 한 번), 꺼진 곡선은 세지 않음. `animatedRotation` 도 곡선마다 자기 계단. **관리자**(CurveEditor 계단 섹션): X·Y 행(사용 체크 · 초당 횟수 · 간격 표시 · 곡선 꺼짐 표시), 「다시 그리는 횟수」 예상값(rx + ry − gcd), 실측, 계단을 쓰는 곡선과 안 쓰는 곡선이 섞이면 노란 경고(부하 감소 없음), 그래프 계단선·재생선·값 표시는 곡선별 계단. 코드: `lightCurve.ts`(curveStep · animRedrawRate · ANIM_STEP_RATE, animStep·ANIM_STEP_MAX_MS 삭제), `engine.ts`, `CurveEditor.tsx`, `fields.tsx` NumberBox disabled, `curve.module.css` .stepUse. 검증(목업 모드 3001, 실제 DB 안 씀): UI 저장값 x{stepOn,stepRate}/y 반영·끄면 칸 잠김·예상값 4(X 곡선 꺼짐)/12(10·4)/매 프레임+경고(한쪽 끔); 엔진 1초 동안 다시 그리는 횟수(animStepKey 변화) 10·4 → 12, 10·10 → 10, 10·1 → 10, 10·끔 → 매 프레임, 예전 stepMs 100 → 10. 실측 표시는 자동화 탭이 백그라운드라 rAF 가 느려(초당 1.5) 확인 못 함 — 실제 화면에서 확인 필요. `tsc`·`npm run build` 통과
31. **(2026-12-09, `feature/artwork-paint-surface`, main 병합)** **Light › Animation 곡선 「시간 배율 (×)」** (사용자 요청 + A안 승인). 곡선 섹션 「길이 (s)」 아래: 배율 n(양의 실수, 기본 2) + 「적용」 · 빠른 「×0.5」「×2」 · 「X·Y 같이」 체크(끄면 편집 중인 곡선만). 동작 `scaleTime(c, n)`(`lightCurve.ts`): 0초 기준 정점 시간 t → t × n, 값(각도) 그대로, 기울기 in/out ÷ n → 모양 그대로 가로로만, auto·linear 기울기는 다시 계산. 정점 사이가 MIN_KEY_GAP(0.02초)보다 좁아지면 적용 안 함 + 노란 안내 「더 줄일 수 없어요」(X·Y 같이면 둘 다 적용 안 함). 적용 후 그래프 전체 보기, 결과 안내 「× n 적용 (Rotation Y)」(곡선 탭을 바꾸면 지움). 되돌리기 = 1/n 배 또는 「되돌리기」. 계단·반복 방식은 그대로. 검증(목업 모드 3001, 실제 DB 안 씀): Y ×2 → 정점 24 → 48초·값 그대로·X 안 바뀜 / X·Y 같이 ×0.5 → 원래대로 / ×0.5 반복 11번째에 안내와 함께 멈춤(0.023초에서) / free·broken 기울기(6, −3·2) × 1.5 → 시간 1.5·7.5, 기울기 4, −2·1.333. `tsc`·`npm run build` 통과
32. **(2026-12-09, `feature/artwork-paint-surface`, main 병합)** **곡선 「길이」 0초 기준 + X·Y 같이 · 렌더링 좌우 패널 너비 조절** (사용자 요청 + 승인). ① 「X·Y 같이」 체크를 곡선 섹션 머리로 옮겨 「길이 (s)」·「시간 배율」이 같이 씀(켜면 머리 「X · Y 곡선 (길이·배율 같이)」). 「길이」도 **0초 기준**(사용자 제안 — 첫 정점 기준이면 X·Y 시작 시각이 다를 때 박자가 어긋남): 새 길이 / 지금 길이 = n 으로 시간 배율과 같은 동작(`applyTimeMul`), 첫 정점이 0초가 아니면 시작 시각도 같은 비율로 옮겨짐(hint 에 안내). 안 쓰게 된 `scaleDuration` 삭제. ② **Hierarchy · Inspector 너비 조절**(`PanelSplitter.tsx` — 플로팅은 미리보기를 가려 추천 안 함): grid 를 `var(--hier-w) 0 1fr 0 var(--insp-w)` 로 바꾸고 0px 칸에 경계선(잡는 영역 양옆 4px, 올리면 파란 선, 커서 ↔), 끌기 · 더블클릭 = 기본(220 / 340px) · 키보드 ←/→(Shift = 48px). 범위 Hierarchy 160~420 · Inspector 300~760, 가운데 미리보기 최소 320px 남김. 너비는 localStorage `admin.panelWidths` 에 기억. 1100px 이하(위아래로 쌓는 배치)에서는 경계선 숨김. 검증(목업 모드 3001, 실제 DB 안 씀): 끌기 +100 → Hierarchy 320, Inspector +200 → 540, 끝까지 → 760(최대), 저장값 기억, → 키 744, 더블클릭 → 220/340, 둘 다 최대로 → Hierarchy 398 에서 멈춤(미리보기 320 유지) / X(0~10초)·Y(2~26초) X·Y 같이 길이 24 → 48 → X 0~20초, Y 4~52초(박자 유지). `tsc`·`npm run build` 통과
33. **(2026-12-09, 코드 변경 없음 — 원인 조사)** **개발 서버 GPU·FPS 하락 조사**. 실제 DB 를 읽기만 하는 개발 서버 복사본(이 브랜치 · main 각각)에서 `engine.benchmark`(timestamp-query)로 측정. **전시실**: 저장된 설정이 코드 기본값보다 무거움 — 그림자 해상도 4096(기본 1024) → 스포트 그림자 9장 depth32 배열 **576MB**, 그림자 패스 약 20ms(처음 · 설정 변경 · 3×3 그리드 공개 2.4초 동안 매 프레임), SSAO 원본 해상도 · 32샘플(기본 0.5 · 16) → 매 프레임 약 4.7ms(기본 0.6ms). 프레임당 GPU(그림자 포함): 저장값 약 32ms / 그림자 1024 약 11~14ms / 둘 다 기본 약 6ms. main 코드도 같은 값 → 브랜치 변경과 무관. 가만히 있으면 0번 그림, 홈에서 와도 아틀리에 엔진은 해제됨. **아틀리에**: 이 브랜치에서 빛 초당 4번 · 프레임당 약 12.5ms로 정상, 작품 수와 무관(GPU 에 1점만), 체감 부하는 자동 전환 10초 간격(9점 크기가 모두 달라 메시 · 카메라 이동). **결정**: 코드 수정 없이 사용자가 관리자 › 렌더링 › 전시실에서 Shadows 해상도 1024~2048 · SSAO 0.5 · 16샘플로 조정(코드 보완 — 해상도별 메모리 표시 · 그리드 공개 중 그림자 간격 — 은 보류). 참고: 배포 사이트는 main 코드라 새 계단 저장 방식(`stepOn·stepRate`, `stepMs` 지움)을 못 읽고 아틀리에 빛을 매 프레임 그림 → 이 브랜치를 main 에 병합해 해결(Vercel 배포 후 반영)
34. **(2026-12-09, `feature/artwork-info`, main 병합)** **아틀리에 작품 설명 · 출처 · 사이트 안내 배너** (사용자 요청 + 승인). **데이터**: `HeroArtwork.description`(여러 줄, 1200자) · `credit`(원작 표기, 160자) · `sourceUrl`(http·https 만, 500자) · `HeroGallery.showInfo` · `showNotice`(없음 = 켬) — `hero.artworks` 와 같이 0.7초 자동 저장(SQL 불필요), 서버 zod 검사. 비상업 · 철거 안내는 작품마다 적지 않고 `ARTWORK_NOTICE`(heroArtworks.ts) 하나를 모든 설명 아래에 자동으로 붙임. **관리자**: Artworks › 작품 › 정보에 원작 표기 · 설명(글자 수) · 출처 링크(잘못된 주소는 저장 안 하고 노란 안내) + 공통 안내 문구 미리보기, 재생 목록 화면에 「작품 설명 · 사이트 안내」 패널(「작품 설명」 버튼 · 안내 배너 켜기/끄기). **히어로**(`HeroInfo.tsx`): 「3D 조작 · 기본 시점」 옆 「작품 설명」 칩 → 오른쪽 아래 반투명 카드(제목 · 원작 · 설명 · 출처 · 공통 안내, Esc/✕ 닫기, 열려 있는 동안 자동 전환 멈춤 — `useHeroArtwork` paused, 조명·렌더 설정과 동시에 안 열림), **사이트 안내 배너**: 히어로 위쪽 반투명 띠(가상 업체 · 원작 그대로/변형 · 비상업 · 철거) 8초 뒤 사라짐(마우스·포커스 있으면 기다림), ✕ · 「작품 설명 보기」, 본 뒤 7일 동안 안 나옴(localStorage `atelier.siteNoticeSeenAt`), 동작 줄이기면 애니메이션 없음. 관리자 「작품 설명 · 사이트 안내」 패널에 「이 브라우저에서 배너 다시 보기」 버튼(`resetSiteNotice` — 본 기록만 지움, 다른 방문자 영향 없음; 같은 브라우저로 테스트하면 7일 동안 숨는 문제 때문에 추가). **설명 초안**: 9점 사진을 보고 작성(고흐 「별이 빛나는 밤」 MoMA · 「붓꽃」 게티, 모네 「수련」 1906 은 원작 표기 + 퍼블릭 도메인 언급, 출처 링크는 비워 둠 — 사용자가 넣음), 백업 `docs/artwork-descriptions.json`. **실제 DB 반영**: 실제 DB 개발 서버(이 브랜치 코드, 이미 로그인된 관리자 세션)에서 9점 설명 · 원작 표기 저장 → 「✓ 배포 사이트 반영」, 새로고침 후 9점 모두 유지 확인. main 병합으로 배포 사이트 코드도 설명 필드를 보존(병합 전에는 배포 사이트 관리자 저장 시 옛 코드가 설명 필드를 버리는 위험이 있었음). 검증(목업 모드): 배너 표시 · 카드 내용 · 켜기/끄기 · 잘못된 출처 주소 저장 안 됨. `tsc`·`npm run build` 통과
35. **(2026-12-09, `feature/hero-player`, main 병합)** **히어로 재생 컨트롤(PC) · 관리자 「재생 설정」** (사용자 요청 + 승인, Unity 에디터 재생 툴바 참고). **히어로**(`HeroPlayer.tsx`): 칩 줄 오른쪽 끝 반투명 버튼 묶음 ⏮ 이전 · ▶ 재생 / ■ 정지(자동 전환 멈추고 대표 작품으로) · ⏸ 일시정지 / 재개(남은 시간부터) · ⏭ 다음 + 「n / 전체」와 다음 전환까지 진행 막대. 수동 전환하면 그 작품부터 주기를 다시 셈, 전환 중(`ready` 아님)에는 이전 · 다음 비활성, 정지 중에는 일시정지 비활성. PC만(`pointer: fine` 이고 폭 900px 이상, 아니면 CSS 로 숨김), 방문자가 누른 상태는 저장 안 함. `useHeroArtwork` 에 `api`(index · count · ready · step · rewind · progress) 추가. **관리자**: 「자동 전환」 패널 → 「재생 설정」(계층 이름도 「재생 목록 · 재생 설정」), 「Play 버튼 (PC)」 체크 추가 — `HeroGallery.player`(없음 = 끔, 서버 zod). 켜면 순서 「차례대로」로, 「무작위」를 고르면 자동으로 꺼짐(`setPlayback`·`parseHeroGallery`), 자동 전환이 꺼졌거나 작품이 1점이면 버튼 숨김. 검증(목업 모드, 작품 3점 · 주기 10초): 다음 → 2/3, 일시정지 11초 동안 안 넘어감, 정지 → 1/3 · ▶ 로 바뀜 · 일시정지 비활성, 정지 중 이전 → 3/3, 재생 후 진행 막대 증가. 일시정지 중 버튼 모양은 Unity 처럼 ⏸ 그대로 강조색(▶ 로 바꾸는 안은 정지 중 ▶ 와 뜻이 겹쳐 사용자와 함께 보류). `tsc`·`npm run build` 통과
36. **(2026-12-10, `feature/new-sample-art`, main 병합)** **전시 · 수강생 · 강좌 · 키트 샘플 사진 새로 만들기** (사용자 요청 + 승인). 이전 사진(`/art/works/work-01~09`)은 히어로 원화 한 장을 잘라 색만 바꾼 것으로 전시 · 수강생 · 강좌 · 키트가 같이 썼음. **생성**: `scripts/make-sample-art.mjs <원본 폴더>` — 아틀리에 작품 9점 Color 사진(순서대로 0-* … 8-*)에서 다른 부분을 확대해 자르고 회전 · 반전 · 색조 · 채도 · 듀오톤 · 겹치기 · 입자를 섞어 25장: `public/art/exhibition/ex-01~09` · `students/st-01~09`(3:4, 서툰 결 — median, 색은 제목에 맞춤) · `courses/course-*` 4 · `kits/kit-*` 3(4:3). 고흐 · 모네는 원작 구도(소용돌이 · 별 · 붓꽃 무리 · 첨탑)가 안 보이게 결만 씀. 강좌 상세 이미지 4장은 `make-sample-details.mjs` 가 새 썸네일을 쓰도록 바꿔 다시 생성. **전시 작품 내용 창작**: 분홍 소음 · 호박색 소용돌이 · 보랏빛 수면 · 녹슨 서랍 · 겨울 파도 · 서리 잎 · 야근의 정원 · 경계 · 라벤더 오후(연도 · 재료 · 크기 cm · 작가의 한마디). 수강생 작품은 사진만(제목 · 이름 · 한마디 · 좋아요 · 댓글 그대로), `sw10`(검토 중) · 사용자가 만든 「새 클래스」는 그대로. **반영**: 코드 기본값(`artworks.ts` · `seed.ts` · `seed.sql` · 관리자 새 강좌 · 키트 기본 썸네일) → 배포 확인 뒤 실제 DB(전시 9행 · 수강생 9행 사진 · 강좌 4 · 키트 3 썸네일). 바꾸기 전 DB 값 백업 `docs/sample-art-before.json`. **실제 DB 반영 완료**(병합 → Vercel 배포로 새 사진 25장 200 확인 뒤, 실제 DB 개발 서버 복사본의 관리자 세션 · 관리자 저장 경로로): 강좌 4 · 키트 3 썸네일, 수강생 9 사진(좋아요 · 댓글은 별도 표라 그대로), 전시 9행 → 「✓ 배포 사이트 반영」, 배포 사이트 전시실 · 수강생 갤러리 · 클래스 HTML 에 새 경로 확인(남은 `work-03` 은 「새 클래스」). `work-01~09` 는 직접 입력한 경로가 있을 수 있어 남겨 둠. 검증: 목업 모드 수강생 갤러리 · 클래스 · 3D 전시실 표시, `tsc`·`npm run build` 통과

37. **(2026-12-11, `feature/gallery-matcha-art`, main 병합)** **전시실 9점 교체 · 관리자 전시 작품 이전 · 녹차색 샘플 이미지 · 작가명 JSB** (사용자 요청 + 승인: 원작 표기 A · 상세 페이지 B · 대표명도 교체). **전시실**: 아틀리에 재생 목록 9점(Green_Tree · G_wave · 결의 시간 · Teal · Pink_Lavender · Irises · Monochrome_Impasto · Monet_Water_Lilies · Starry_Night)의 Color 사진을 **파일로 복사** → `public/art/exhibition/gallery-01~09.webp`(아틀리에 Storage 주소를 참조하지 않음 — 아틀리에 작품을 지워도 영향 없음, 새 이름이라 캐시 문제 없음). 제목 · 연도 · 재료 · 작가의 한마디는 **처음 내용**(`docs/sample-art-before.json`, 퇴근길의 붉은 결 … 다시, 빛), 크기는 처음 긴 변(90 · 80cm) + 새 사진 비율. 명화 원작 3점(6 붓꽃 · 8 수련 · 9 별이 빛나는 밤)은 한마디 끝에 「원작: … · 퍼블릭 도메인」 한 줄. **관리자**: 「전시 작품」 탭 · `ArtworkManager.tsx` 삭제 → `GalleryArtworkPanels.tsx`(작품 Inspector: 미리보기 · 이 작품 앞으로 / 정보: 제목 · 연도 · 재료 · 작가의 한마디(글자 수) / 크기: Scale · Size · Ratio / 사진 교체 · 기본 사진 · 정보로 · 저장 상태). 저장 방식 그대로(0.7초 자동 저장, 렌더링 「저장」과 별개). **썸네일 16**: `scripts/make-matcha-art.mjs <Green_Tree color>` — 대표 작품 한 장에서 부분 확대 · 회전 · 반전 · 비율(4:3 · 3:4) + 녹차 그라데이션 맵 5종(올리브 #23301a → 녹차 #b7cf8f → 미색) → `courses/matcha-*` 4 · `kits/matcha-*` 3 · `students/matcha-01~09`. **상세 8**: `make-sample-details.mjs` 녹차 톤 · 직장인 문구로 → `public/samples/matcha-*.webp`. **소개 글(B)**: 강좌 4 summary · 키트 3 description 을 퇴근 후 직장인 맞춤으로(seed.ts). 수강생 작품 제목 · 이름 · 한마디 · 좋아요 · 댓글, sw10 · 「새 클래스」는 그대로(제목에 「보라」「노란」 등 색 이름이 남음). **이름**: `ARTIST.name`(전시실 소개 · 한마디 서명) · 푸터 「대표」 · 목업 강사 → JSB. 이전 사진(ex-* · st-* · course-* · kit-* · detail-*)은 지우지 않음. seed.sql 다시 생성. 검증(목업 모드 3001 복사본): 관리자 탭에 「전시 작품」 없음, 전시실 Artworks 선택 → 새 Inspector(정보 · 크기 · 사진 교체), 3D 에 새 사진, 수강생 갤러리 · 클래스 녹차 썸네일, 원데이 상세 matcha-* 3장 · 새 소개 글, 전시실 「JSB 작가의…」. `tsc`·`npm run build` 통과. **실제 DB 반영 완료**: 병합 → Vercel 배포에서 새 파일 33개 모두 200 확인 뒤, 반영 전 값을 `docs/sample-art-before-37.json` 에 백업하고 `.env.local` 의 service role 키로 쓰는 일회용 Node 스크립트(작업 폴더 밖, 커밋 안 함)로 전시 9행(제목 · 연도 · 재료 · 크기 · 사진 · 한마디) · 강좌 4(썸네일 · 상세 · 소개 글) · 키트 3(썸네일 · 상세 · 설명) · 수강생 9(사진)만 갱신 → 다시 읽어 모두 일치 → `/api/revalidate` 로 배포 사이트 · 개발 서버(3000) 캐시 만료(200). 배포 사이트 · 개발 서버 HTML 에 새 경로 · 새 소개 글 · 「JSB 작가」 확인. 관리자 화면 저장 경로가 아니라 직접 갱신이라 서버 zod 검사는 거치지 않음(값은 코드 기본값과 같음)
38. **(2026-12-11, `feature/student-titles-matcha`, main 병합)** **수강생 작품 제목의 색 이름 → 녹차색 사진에 맞게** (사용자 요청). sw1 「수요일의 보라」 → 「수요일의 연두」(한마디 「보라색을」 → 「연두색을」) · sw4 「노란 퇴근」 → 「연둣빛 퇴근」 · sw8 「주황 연습」 → 「녹차색 연습」 · sw9 「붉은 결」 → 「밤의 결」(사진이 어두운 톤). seed.ts · seed.sql + **실제 DB 4행**(title · caption, 바꾸기 전 값은 위 이름 그대로) → 다시 읽어 확인 → community 캐시 만료(배포 · 개발 서버 200), 두 사이트 수강생 갤러리 HTML 에 새 제목 확인
39. **(2026-12-11, `feature/members-admin`, main 병합)** **회원관리 · 수강 기간 · 정원/종료 · 직접 환불 · 관리자 목록 도구** (사용자 요청 + 승인 「승인」). **DB** `supabase/migrations/20261211000000_members.sql`(멱등, PGlite 34/34): `profiles.last_seen_at` + `touch_last_seen()`(10분 단위, 프록시가 쿠키 `atl_seen` 6시간마다 호출) · profiles 는 컬럼 단위 select 권한(last_seen_at 은 공개 안 함) · `courses.access_days`(온라인 기존 강좌 365) · `enrollments.expires_at · source(order|admin) · note` → `is_enrolled` · 진도 정책이 만료를 반영 · `orders.buyer_name`(주문 당시 이름, 트리거) · `refund_method(toss|manual)` · `orders.user_id` null 허용(회원 삭제 시 주문 보존) · `complete_order_payment` 지난 회차 거절(SESSION_ENDED) · 온라인 만료일 = 결제 + access_days · 만료된 수강 재구매 허용 · `cancel_order_payment(…, p_method)` · `offline_seat_counts()`(숫자만, 익명 허용, 캐시 태그 `seats`). **회원관리 탭**(`MemberManager.tsx` · `member-actions.ts`, service role): 통계(기간 7/30일/전체 — 회원 · 신규 · 접속 · 결제 회원 · 매출(클래스/키트) · 1인당 · 환불(직접 환불) · 수강 중/만료), 목록 검색(닉네임 · 받는 분 · 연락처 · 주소 · 주문번호) · 구분 칩 · 정렬 · 100명씩 더 보기, 오른쪽 상세 패널(패널 안에서만 스크롤, Esc): 기본 정보(가입 · 마지막 로그인 · 최근 접속) · 연락처/배송지(최근 주문 기준 — 카카오 로그인은 닉네임·사진만) · 전화/문자 · 카카오톡 채널 관리자센터 링크 · 수강 목록(기간 변경/연장 · 회수, 결제 수강 회수 시 「환불 아님」 경고) · 수강권 부여(온라인 만료일/제한 없음 · 오프라인 회차/정원 초과 확인 · 메모) · 주문 10건 + 「주문 탭에서 보기」(그 회원으로 필터) · 활동(좋아요 · 댓글 · 완료 레슨) · 회원 삭제(본인 · 강사 불가, 주문은 남음). **카카오톡 1:1 채팅은 PASS**: 카카오 정책상 관리자가 먼저 1:1 메시지를 보낼 수 없음(회원이 채널에 먼저 말을 건 대화만 관리자센터에서 답장) → 관리자센터 링크 + 전화/문자로 대체. **클래스**: 관리자 편집에 온라인 「수강 기간」(제한 없음 · 일수 · 1/3/6개월 · 1년, 이후 결제부터 적용) · 목록에 일정/수강 기간 · 종료 행 흐리게. 공개 페이지: 오프라인 「신청 n/정원명」 · 지난 회차 「종료」(선택 불가) · 모두 끝나면 카드 「종료」 · 정원 차면 「마감」 · 온라인은 수강생별 「수강 중 · D-n」 / 「수강 기간 만료」 + 「다시 수강 신청」 · 내 강의실에 만료일 · 만료 시 영상 재생 거절(서버) · 날짜 계산은 브라우저(캐시된 페이지라서). **주문**: 결제 완료 주문에 「직접 환불」(토스 결제는 취소하지 않는다는 경고 · 사유 입력, 수강 취소 · 키트 재고 복구) · 환불 방식/사유 표시 · CSV 열 추가. **삭제 가드**: 클래스 — 결제 수강 중이면 거절(환불 먼저), 관리자 부여 · 끝난 수강만 있으면 확인 후 함께 삭제 / 키트 — 환불 안 된 결제 주문에 있으면 한 번 더 확인. **목록 도구**(`ListTools.tsx`): 클래스(유형 · 공개 · 일정 · 정렬 6) · 키트(공개 · 재고 · 정렬 6) · 수강생 작품(공개 · 클래스 · 정렬 5, 댓글까지 검색). **스크롤 점검**: 1920 · 1100 · 390px 에서 모든 탭 · 클래스 편집 · 회원 상세 패널 가로 넘침 없음(표는 `tableScroll` 가로 스크롤). 검증: `tsc` · `npm run build`(목업) 통과, 목업 3001 복사본에서 수강권 부여(지난 회차 선택 불가 · 0/6명) → 기간 변경 → 만료 → 수강생 화면(만료 배지 · 다시 신청) → 목업 결제 → 직접 환불(수강 취소 · 통계 환불 1/직접 1) → 삭제 확인창 문구 확인. 고친 것: D-n 을 한국 날짜 차이로(내일 만료가 D-2 로 보이던 것), 목업 삭제 확인의 중복 집계. **실제 DB 반영(2026-12-11)**: 사용자가 SQL Editor 에서 실행 → 읽기 전용 확인(일회용 스크립트, 작업 폴더 밖): 새 컬럼 모두 조회됨, 온라인 강좌 2개 `access_days`=365 · 오프라인 null, 기존 수강 1건 `source`=order, 주문 4건 모두 `buyer_name` 채워짐 · 취소 3건 `refund_method`=toss, 익명 `offline_seat_counts()` = c-oneday/l-od-1 1명, 익명은 `profiles.last_seen_at` · `touch_last_seen` · `cancel_order_payment` 모두 거절. 개발 서버(3000)의 /class · 상세에 「신청 1/4명」 · 「결제일부터 1년」 표시. DB 쓰기(부여 · 환불) 테스트는 운영 DB 라 에이전트가 하지 않음. **남은 일**: Vercel 배포 확인(main push 로 자동 배포) · 사용자가 관리자 화면에서 회원관리 · 부여/회수 · 직접 환불 확인
40. **(2026-12-12, `feature/site-settings`, main 병합)** **모바일 히어로 · 토글 버튼 · 사이트 설정 탭** (사용자 요청 + 승인). **모바일 히어로**(≤900px, 소개글이 있는 홈만): 작품이 보이기 시작한 뒤 N초(관리자 설정, 기본 3초)는 지금처럼 글 · 작품 겹침 → 이후 글은 위로(transform, 0.8초) · 그라데이션은 위쪽으로 바뀌고, 작품은 남은 아래 칸 가운데로 **세로 렌즈 이동**(`CameraState.shiftY` 새로 — 투영 행렬 y 행 + 클릭 광선, 캔버스 크기는 그대로라 다시 그리지 않음) + 그 칸에 맞춰 기본 시점 거리 재계산(`heroFitScale(…, fracY)` · `useHeroHomeFit` 7번째 인자, 기본 시점이면 부드럽게 이동). 그 전에 화면을 만지거나 · 스크롤하거나 · 3D 조작을 켜면 바로 나눔, 「동작 줄이기」 · 0초면 처음부터 나눔, 3D 조작을 켜면 글 숨김. PC 는 그대로. **토글 버튼**: 「3D 조작 켜짐」으로 글자가 길어져 넘치던 것 → 글자는 그대로 + 켜지면 녹차색(`--key`) 테두리 링 + 왼쪽 점(색만이 아니라 점으로도 표시, aria-pressed 유지). 적용: 아틀리에 「3D 조작」 · 「작품 설명」, 전시실 「3D 조작」. 미적용(한 번 실행 · 상태 없음): 기본 시점 · 처음으로 · 조명 · 렌더 설정 · 재생 버튼. **사이트 설정 탭**(`SiteSettingsManager.tsx`, `src/lib/siteInfo.ts` 기본값 · zod, `saveSiteInfo`/`loadSiteInfo`, `getSiteInfo()` 캐시 태그 settings — 조회 실패 시 기본값): 모바일 겹침 시간(0~10초, 0.5 단위) · 히어로 윗줄 · 상호 · 대표 · 작가 · 주소 · 운영 시간 · 휴무 · 전화 · 사업자등록번호 · 통신판매업 신고번호 · 개인정보 보호책임자 · 이메일 + 푸터 미리보기 · 되돌리기 · 초기값. 반영: 푸터(`FooterData` 서버 → `Footer`), 홈 히어로 윗줄 · 오시는 길(주소 · 운영 · 새 「문의」 줄), 전시실 소개 · 작가의 한마디 서명. 저장 직후는 브라우저 스토어(`siteInfoStore`)가 바로 반영, 목업 모드는 localStorage. 「샘플 페이지」 안내 · 지도 핀 · 헤더 로고 글자는 고정. 검증: `tsc` · `npm run build`(목업) 통과, 목업 3001 복사본 390×844: 3초 겹침 → 나눔(글 dy −414px · 작품 아래 칸), 3D 조작 버튼 켜짐/꺼짐 너비 78px 같음 · 링 rgb(183,207,143) · 글 숨김, 사이트 설정 저장(이메일 형식 오류 표시 → 수정 → 저장) → 0초 즉시 나눔 · 푸터 새 값, 1400px 는 겹침 그대로. 실제 DB 개발 서버(3000) 홈 · 클래스 · 전시실 200 · 기본값 표시. 추가 수정: 3D 가 안 되는 기기(WebGPU 없음 → 사진 대체)도 같은 시간 뒤 나눔. **휴대폰에서 개발 서버 보기**: WebGPU 는 안전한 주소(https · localhost)에서만 켜짐 → 안드로이드는 USB 디버깅 + PC 크롬 `chrome://inspect/#devices` Port forwarding(3000 → localhost:3000)으로 휴대폰에서 `http://localhost:3000`(3D · 로그인 모두 됨), 같은 Wi-Fi `http://<PC IP>:3000` 은 `allowedDevOrigins` 필요 · 3D 꺼짐 · 로그인 안 됨, 아이폰은 Vercel 배포/미리보기 또는 https 터널. **남은 일**: 실제 휴대폰 확인 · 관리자에서 실제 저장 확인(배포 사이트)
41. **(2026-12-12, `feature/mobile-hero-player`, main 병합)** **모바일 히어로: 3D 조작 켜면 재생 컨트롤** (사용자 요청 + 승인). 모바일(≤900px)에서 「3D 조작」을 켜면 소개글이 사라진 위쪽 가운데(top 16px, 관리자 FPS 표시 중이면 46px)에 PC 와 같은 재생 컨트롤(⏮ · ▶/■ · ⏸ · ⏭ · n / 전체 · 진행 막대) — `HeroPlayer` 의 `mobile` 판(버튼 46×44px, 손가락 크기). 조건은 PC 와 같음(관리자 「Play 버튼」 · 자동 전환 · 무작위 아님 · 2점 이상). 끄면(스크롤로 자동으로 꺼질 때 포함) 컨트롤이 사라지고 소개글이 돌아오며, 일시정지 · 정지였으면 자동 재생으로 되돌림(끄면 다시 재생할 버튼이 없으므로). 그동안 사이트 안내 배너는 숨김. PC · 900px 넘는 태블릿은 그대로. 관리자 재생 설정 토글 이름 「Play 버튼 (PC)」 → 「Play 버튼」(모바일에도 나오므로, 사용자 요청) + 도움말 문구 수정. 검증: `tsc` · `npm run build`(목업) 통과, 실제 DB 개발 서버(3000, Play 버튼 켜짐 · 9점)를 390×844 로 보기만: 3D 켜기 → 위쪽 컨트롤(1 / 9) · PC 컨트롤 숨김, 일시정지 후 다음 → 4 / 9 에서 8초 넘게 멈춤, 3D 끄기 → 컨트롤 사라지고 소개글 보임 · 다시 켜면 재생 중
42. **(2026-12-12, `fix/player-icons`, main 병합)** **재생 컨트롤 기호 → SVG** (사용자 발견: 모바일에서 일시정지 버튼만 주황 바탕 + 흰 기호). 원인: ⏸ ⏮ ⏭ ▶ 는 휴대폰에서 컬러 이모지로 그려짐(PC 는 글자). 다섯 기호(이전 · 재생 · 정지 · 일시정지 · 다음)를 `HeroPlayer` 안의 SVG(currentColor)로 바꿔 기기와 관계없이 흰 기호만, 켜짐 색(#9fc2ff)은 그대로. 크기 PC 11px · 모바일 14px. 검증: `tsc` 통과, 실제 DB 개발 서버(3000) 390px 에서 3D 조작 → 일시정지: SVG 4개 · 배경 없음 · 정지/일시정지 파란색, 관리자 FPS 표시 중 컨트롤이 그 아래로 내려감(41번) 확인. 휴대폰 실물 확인은 배포 후 → **사용자 휴대폰 확인 완료(2026-12-12, 41 · 42 · 43번 이상 없음)**
43. **(2026-12-12, `fix/player-icons`, main 병합)** **PC 푸터 링크 밑줄 간격** (사용자 발견: PC 에서만 「클래스 예약」 등 호버 밑줄이 글자에서 멀리 떨어짐). 원인: PC 는 푸터가 가로 배치(flex)라 링크 묶음이 왼쪽 정보 칸 높이만큼 늘어나고(40번 사이트 설정으로 줄이 늘어 더 커짐) 링크도 같이 늘어나 밑줄(배경 1px, 아래쪽)이 그 끝에 그려짐 — 모바일은 세로 배치라 해당 없음. 수정: `.footerLinks` 에 `align-self · align-items: flex-start` + 링크 `padding-bottom: 2px`. 검증(개발 서버 3000, /community): 글자 아래 ~ 밑줄 간격 1400px · 390px 모두 6px, 링크 높이 26px
44. **(2026-12-12, `feature/micro-interactions`, main 병합)** **마이크로 인터랙션 4곳** (사용자 요청 + 승인, 문구는 그대로). 원칙: 투명도 · 작은 크기 변화 · 가운데에서 좌우로 퍼지는 선 · 작은 위치 변화만(회전 없음), opacity · transform · scale · translate 만, 기존 Reveal 공용 감시자(.is-in) 재사용 · 한 번만 재생, 호버는 `(hover: hover)` 기기만, 「동작 줄이기」는 처음부터 제자리, 스크립트 없으면 숨기지 않음. **누르는 힘 · 미는 방향 · 멈춘 자리**(home.module.css): 카드 위쪽 녹차색(`--accent`) 2px 선이 가운데→좌우로(카드 순서 0.12초씩), 번호 뒤따라 나타남, 호버 3px 떠오름 + 옅은 그림자 · 선 진하게, 누르면 98.5% → 복귀(등장 지연은 opacity · transform 에만, 호버 · 누름은 즉시). **입체감 · 빛 · 흔적**: 위 1px 선(테두리 → ::before)이 가운데→좌우로 칸 순서대로, 단어가 94% · 흐림 → 제자리, 호버 선 녹차색 · 설명 2px 위로. **잘 그릴 필요는 없어요**: 글자 아래 연한 녹차색 띠(형광펜)가 0.55초 뒤 가운데→좌우로 0.9초. 「이런 분들이 오십니다」 목록은 그대로. **수강생 갤러리**(CommunityGrid `useTileReveal`): 화면에 들어온 카드가 흐림 · 97% → 제자리, 한 번에 들어온 카드끼리 60ms 씩(최대 0.48초) — 처음은 줄 순서, 스크롤은 그 줄만, 등장 후 누르면 98% → 복귀, 호버 ♥ · 💬 4px 아래에서 올라옴(기존 사진 확대 · 3px 떠오름 그대로). 검증: `tsc` · `npm run build`(목업) 통과, 목업 3001: 갤러리 1400px 처음 6장 0~300ms · 스크롤 후 나머지 3장 0/60/120ms, 390px 9장 0~480ms, 홈 세 곳 등장 전 scaleX(0) · 0.94 → 등장 후 1, 「입체감」 단어 가운데 정렬 유지(처음에 왼쪽으로 붙은 것 수정), 390px 띠 한 줄 · 가로 넘침 없음
45. **(2026-12-12, `feature/gallery-modal-top`, main 병합)** (사용자 요청 + 승인) **수강생 갤러리 팝업 — 휴대폰만**: 버튼을 검은 영역이 아닌 **사진 모서리**에 붙임 — 사진을 `.photo` 로 감싸(PC 는 `display: contents` 로 기존 배치 그대로) 우하단 확대(⤢) · 우상단 ✕(「갤러리로 돌아가기」, 확대 버튼과 같은 반투명 사각형). 같은 동작의 ✕ 가 둘이 되지 않게 댓글 머리줄 ✕ 는 휴대폰에서 숨김. **Top 버튼**(`src/components/site/ToTop.tsx`, Footer 안에 렌더 → 푸터가 있는 모든 페이지, 전시실은 푸터가 없어 없음): 푸터가 화면에 들어오면(IntersectionObserver 하나, 스크롤 이벤트 없음) 오른쪽 아래에 투명도 · 6px 위치 변화로 나타남, 누르면 맨 위(홈은 히어로)로 부드럽게 이동 · 숨김, 동작 줄이기면 바로 이동, z-index 80(갤러리 팝업 90 아래). 히어로 위치(64px)로 가면 고정 헤더에 가려서 맨 위(0)로 이동. 휴대폰은 푸터 아래 여백 76px(버튼이 마지막 줄을 가리지 않게). 검증: `tsc` · 빌드(목업) 통과, 목업 3001 390px 작품 3개 — 확대 · ✕ 모두 사진 모서리에서 10px, ✕ 로 닫힘, 머리줄 ✕ 숨김 / 1400px 팝업 기존 그대로(머리줄 ✕ 보임, 사진 ✕ 없음) / 홈 1400 · 390, 수강생 갤러리 390: 푸터 도달 시 나타남 → 누르면 맨 위 · 사라짐(홈 약 1.6초), 버튼과 푸터 글자 겹침 없음
46. **(2026-12-18, `feature/admin-analytics`)** (사용자 요청 + 승인, 유입 경로 세분화 추가 요청 반영) **관리자 대시보드 + Google Analytics 4**. 수집: `src/components/site/GoogleAnalytics.tsx`(레이아웃, 로그인 확인 후 gtag.js · 강사 로그인과 `/admin` 은 `ga-disable-` 플래그로 제외 · 개발 서버는 안 보냄, `NEXT_PUBLIC_GA_DEBUG=true` 면 보냄) + `src/lib/analytics/gtag.ts` `track()` — `purchase`(주문 결과 페이지 결제 완료, `TrackPurchase` · 브라우저당 1회 + transaction_id) · `inquiry_click`(작품 문의하기) · `view_class`(클래스 상세). 읽기: `src/lib/analytics/ga-server.ts` — 서비스 계정 JWT(RS256, node:crypto)로 토큰 → GA4 Data API `batchRunReports` 2회(합계 · 일별 · 페이지 · 출처/매체 · 기기 · 지역 · 이벤트, 이번/앞 기간) + `runRealtimeReport`(30분), SDK 없음, 메모리 캐시 10분(실시간 1분, 새로고침도 1분 이내면 캐시), 오류는 고칠 곳 안내 문구로. Server Action `src/app/admin/analytics-actions.ts` `getDashboardData` 하나로 GA · 실시간 · DB(service role 읽기: 결제 · 환불 · 순매출 · 신규 회원 · 일별 결제 · 많이 팔린 상품, KST 기준)를 동시에(Server Action 은 차례로 실행되므로 하나로 묶음), 강사 확인. 화면: `src/components/admin/dashboard/*` — 기간 7/28/90일(앞 같은 기간 비교), 숫자 카드(지금 접속 중 · 방문자 · 페이지뷰 · 세션 · 평균 참여 시간 · 참여율), 일별 추이 SVG(방문자/페이지뷰/세션 전환, 앞 기간 회색 점선, 세로선 + 옆 툴팁, ←→ 키, 표로 보기), 매출 · 회원 카드 + 일별 결제 막대 + 많이 팔린 상품, **유입 경로 2단계**(`src/lib/analytics/sources.ts` 정리표: 검색(네이버 · 구글 · 다음 · 빙 · ChatGPT …) · SNS(인스타그램 · 스레드 · 페이스북 · 유튜브 · X · 밴드 …) · 블로그·카페 · 메신저(카카오톡 · 카카오 채널) · 직접 · 기타 · 로그인·결제 복귀(비율에서 제외), 그룹 누르면 펼침, 서비스별 결제 · 문의 수), 주요 행동 · 기기 · 인기 페이지(경로 → 이름) · 지역(영문 → 시도), **공유 링크 만들기**(페이지 · 공유할 곳 · 캠페인 → UTM 링크 복사, 기준 주소 = `REVALIDATE_TARGET_URL` 또는 `NEXT_PUBLIC_SITE_URL`). 마이크로 인터랙션: 카드 순서대로 떠오름 · 숫자 0.6초 카운트업 · 선 한 번 그려짐 · 막대 자라남 · hover 살짝 뜸 · 펼침 높이 전환 · 복사 ✓, 다시 불러올 때는 흐리게 유지, 동작 줄이기면 모두 끔. GA 키가 없으면 GA 부분은 「샘플」 데이터(`sample.ts`) + 연결 방법 안내, 목업 모드는 전부 샘플. **`/privacy` 개인정보처리방침**(수집 항목 · 보관 · 위탁/국외 이전 · GA 쿠키 · 차단 방법 · 보호책임자=사이트 설정 값, 샘플 안내) + 푸터 링크 + sitemap. 설정 문서 **`docs/GA-SETUP.md`**, `.env.example` 에 GA 4개 + DEBUG. DB 변경 없음. 검증: `tsc` · `next build` 통과, 개발 서버(실제 Supabase, 강사 로그인)에서 대시보드 — GA 샘플 + 실제 DB(결제 5건 491,000원 · 환불 5건 → 순매출 0원), 툴팁 · SNS 펼침(인스타그램 = l.instagram.com + instagram/social 합쳐짐) · 공유 링크 기준 주소가 배포 주소 · 390px 배치 확인, 콘솔 오류 없음. **실제 GA 키로는 아직 확인 못 함**(키 넣은 뒤 사용자 확인)
   - **46 후속 (2026-12-18, GA 실제 연결)**: ① GA 「태그 설정 구성」이 Tag Manager 화면(GTM-… 컨테이너)으로 열림 → GA-SETUP 1-1 을 그 화면 기준으로 전면 수정 + 「GA 화면 변경 기록」 절 ② Cloud 키 생성이 조직 정책(`iam.disableServiceAccountKeyCreation`, 2024-05 이후 조직 기본 켜짐)으로 막힘 → 개인 Gmail · 「조직 없음」 프로젝트 `atelier-analytics-518110` 로 해결 (2-1 · 2-2 옛 프로젝트 삭제, 조직 → 조직 없음 이동은 불가) ③ GA 화면이 새 서비스 계정을 「이메일이 Google 계정과 일치하지 않습니다」로 거부(30분 넘게) → Analytics Admin API `properties.accessBindings.create`(APIs Explorer)로 뷰어 추가 성공, 속성 ID `570819103` (3-1) ④ DebugView: `.env.local` DEBUG 켜도 이 속성의 Google 태그는 `config` 의 `debug_mode` 를 전송에 안 붙임(직접 실험 — 이벤트 매개변수로 넣을 때만 `ep.debug_mode=true`) → 전송은 정상(HAR: collect 204, 이동마다 page_view)이나 DebugView 는 비어 보임 → Tag Assistant 또는 실시간 보고서로 확인 (4-1, 코드 보정은 보류) ⑤ 개발 서버 대시보드가 실제 GA 로 동작 확인(샘플 표시 없음 · 실시간 5명, 일반 보고서는 반영 전 0). 확인 중 localhost 테스트 이벤트 4건을 GA 로 보냄(debug-test · debug_probe · set_probe · page_view). `.gitignore` 에 서비스 계정 키 JSON 패턴 추가
47. **(2026-12-19, `feature/hero-lights`, 같은 날 `main` 병합 · 브랜치 삭제)** (사용자 요청 + 승인 「승인」 ×4) **아틀리에(히어로) Point · Spot Light** — Unity Light 인스펙터 방식.
   - **조명**: Point 1개 · Spot 1개 추가 (`heroOrbitLights()`, id `hero-point` · `hero-spot`, **기본 꺼짐**). 그림자: Point = 큐브 6면(레이어 6장, 셰이더가 주축으로 면 선택), Spot = 원뿔 1장. **조명별 그림자 해상도**(512~4096 · 「장면 공통」, 기기 품질 상한 적용) — 텍스처 한 변 = 조명들 중 최댓값, 작은 조명은 왼쪽 위 영역만 씀(아틀라스 없음 — 조명 2개라 불필요, 사용자 동의). 메모리 참고: 셋 다 2048 이면 약 128MB → Point 기본 1024
   - **위치 = 구좌표** (원점 = 작품 앞면 중심 `ORBIT_ORIGIN`): radius · θ(축에서 벌어진 각, 원뿔면, 0~85°) · φ(축을 도는 각, 0 위 · 90 오른쪽). **벽·바닥·천장 10cm 안쪽 · 작품 뒤(벽면 5°)로 못 감** — 애니메이션 중에도 적용 (`orbitMaxRadius` · `clampOrbit` · `orbitPosition`, src/scene/settings.ts)
   - **Spot 전용**: Rotation X · Y, Range, 「작품 향하기」(aim — 위치가 바뀌어도 작품 중심), 「작품 쪽으로 조준」. **임의 축**: 기준축(작품 평면에 수직)에서 **Axis θ(0~85°, 원뿔면) · Axis φ(평면)** 로 정함 — 위치 θ · φ 는 이 축 기준. **Axis X·Y·Z 는 입력 금지, 길이 1 벡터로 표시만** (+X 오른쪽 · +Y 위 · +Z 작품 정면, 기준축 = (0,0,1)) — 사용자 요청으로 XYZ 입력 → 각도 입력으로 변경
   - **스플라인 애니메이션**: Point 곡선 3개(Radius · θ · φ), Spot 6개(Radius · θ · φ · Rotation X · Y · **Spot Angle**). 처음엔 Spot Range 곡선이었으나 사용자 요청으로 **Spot Angle(10~120°, Inner 는 비율 유지)** 로 교체. 곡선 편집기(`CurveEditor`)는 축 탭 · m/° 단위 · 축별 계단 지원
   - **디버그**: 「벽 통과 (디버그)」(관리자 · 히어로 인스펙터, `src/scene/lightDebug.ts`) — 반지름 12m · θ 180° 까지, **저장 안 됨 · 새로고침하면 꺼짐**, 저장해도 사이트는 벽 안쪽으로. **유니티식 기즈모**(「Light Gizmos」 켜면): Point Range 와이어 구 · Spot 원뿔(바깥/Inner 원) · Directional 화살표 + 구좌표 원점 · 반지름 선 · φ 궤도 · **벽 한계 빨간 십자** · 임의 축 청록 선. **가려진 선은 옅게**(깊이 greater 패스), **고른 조명은 진하게**
   - **화면**: 관리자 › 렌더링 › 아틀리에(Hierarchy 에 Point · Spot, Transform(구좌표) · Animation · Resolution), 히어로 인스펙터 탭 Directional · Point · Spot · Render
   - **설정 형식 v11 → v12 → v13** (`migrateV10` 새 조명 채움 · `migrateV11` Range 곡선 → Spot Angle 곡선 · `migrateV12` XYZ 축 → θ · φ). 프리셋은 없는 조명을 코드 기본값으로 채움, 예전 XYZ 축도 같은 방향으로 읽음
   - **검증**: `tsc` · `next build` 통과, 개발 서버 관리자 미리보기에서 Point/Spot 빛 · 그림자 · 애니메이션 · 벽 한계(θ85 φ0 1.86m 등 계산값 일치) · 축 각도 → XYZ 표시 · 벽 통과 · 기즈모 확인. **남은 확인(사용자)**: 실제로 켜고 「저장」 후 사이트 확인, Point Range 구 · 전시실 Spot 기즈모 눈으로 확인, 기즈모 색(지금은 조명 색 — 7500K 면 흰색, 원하면 유니티처럼 노랑 고정 가능)
48. **(2026-12-19, `feature/og-hero-image`)** (사용자 요청 + 승인 「승인」 — A 대표 작품 자동 반영 · 가 가득 채워 자르기) **공유 이미지 = 아틀리에 대표 작품**.
   - 새 `src/app/opengraph-image.tsx`: `getSiteSettings().heroArtworks` 에서 대표 작품(재생 목록 첫 작품 → 목록 첫 작품 → 기본 작품, `featuredArtwork` 와 같은 규칙)의 Color 사진 → `ogJpegBytes`(1200×630 cover · attention, JPEG). `"use cache"` + `cacheTag(settings)` → 관리자가 대표 작품을 저장하면 이미지도 갱신. 조회 실패면 `public/og-default.jpg`. `heroArtworks.ts` 는 클라이언트 전용 모듈(remoteSync 의 `useSyncExternalStore`)을 불러와 서버 라우트에서 import 하면 빌드 실패 → 라우트 안 `featuredColor` 로 직접 읽음
   - `src/lib/og-image.ts`: `ogJpeg` → `ogJpegBytes`(캐시 가능한 바이트) + `jpegResponse` 로 나눔(상세 페이지는 그대로 `ogJpeg`)
   - `layout.tsx` openGraph 에서 `og-default.jpg` 삭제(넣으면 파일보다 우선). `seo.ts og()` 기본 이미지 = `OG_DEFAULT_IMAGE`(`/opengraph-image`) — 페이지가 openGraph 를 쓰면 부모를 통째로 대체해 루트 파일 이미지도 사라지므로(전시실 · 클래스 목록 · 수강생 갤러리에서 실측) 명시. 클래스 · 키트 상세는 `ownImage` 로 썸네일 그대로
   - **검증**: `tsc` · `next build` 통과(`/opengraph-image` 정적 · 1h). `next start -p 3210` 에서 `/` · `/privacy` · `/login` · `/exhibition` · `/class` · `/community` 모두 og:image 1개 = `/opengraph-image`, 상세 2곳은 자기 썸네일. 이미지 1200×630 JPEG 113KB = 실제 DB 대표 작품(녹색 나무, 예전 og-default 는 들꽃 그림). 로컬은 `NEXT_PUBLIC_SITE_URL` 이 localhost 라 주소가 localhost:3000 으로 나옴(배포는 배포 주소)
49. **(2026-12-19, `feature/og-image-version`)** (사용자 요청 + 승인 「승인」 — A) **공유 이미지 주소에 대표 작품 버전**.
   - **조사**: 배포 사이트는 정상 — `/` 에 og 태그 전부, `og:image` = 바꾼 대표 작품(별이 빛나는 밤), Iframely(Notion 미리보기) · 페이스북 · 트위터 · 카카오 UA 모두 200 · 0.2초 · 태그가 `<head>` 안. `robots.txt` `Disallow: /` 는 원인 아님(Iframely 문서: 미리보기 봇은 robots.txt 를 보지 않음). 원인 = 미리보기 쪽 캐시: 대표 작품을 바꿔도 이미지 주소가 `/opengraph-image?a558e0365d66507b`(Next 파일 규칙의 고정 해시)로 같음 + Iframely 는 이미지를 주소 단위로 오래 캐시 + 이미지 응답 max-age 하루. 관리자 「공유 링크」(UTM)도 같은 페이지라 같은 이미지(확인함)
   - **수정**: `app/opengraph-image.tsx`(파일 규칙 — 메타데이터보다 우선하고 주소 고정) → 일반 라우트 **`app/og/route.ts`**. 새 `lib/og-default.ts`: `featuredColor`(대표 작품 규칙) · `featuredOgSource` · `ogDefaultImage()` = `/og?v=<대표 작품 사진 주소 sha1 10자>`. 루트 layout · 전시실 · 클래스 목록 · 수강생 갤러리가 `generateMetadata` 로 이 이미지(설정 조회는 use cache + settings 태그 — 페이지 · 이미지 같은 태그로 함께 갱신). `og(page, image?)` — 이미지 생략 = 상세 페이지(자기 opengraph-image 썸네일). 이미지 Cache-Control 하루 → 1시간(+ swr 1일). `next.config` 리디렉트 `/opengraph-image` → `/og`(307, 이미 공유된 예전 주소)
   - **검증**: `tsc` · `next build` 통과(`/og` 정적 1h, 페이지 정적 유지). `next start -p 3210`: `/` · UTM 링크 · `/exhibition` · `/class` · `/community` · `/privacy` · `/login` 모두 og · twitter 이미지 1개 = `/og?v=f0bcc5c685`, 상세 2곳은 썸네일 그대로, `/og` = 배포 사이트 지금 이미지와 바이트 같음, 예전 주소 307 → 200 image/jpeg. 대표 작품 규칙(재생 목록 순서 바꾸면 다른 사진 → 다른 버전) tsx 로 확인. **남은 확인(사용자)**: 배포 후 관리자에서 대표 작품 바꾸고 → 페이지 `og:image` 의 `v=` 가 바뀌는지, Notion 에 북마크로 새로 넣어 카드 확인
   - **`v=` 확인 위치** (사용자 질문)
     - 소스: `src/lib/og-default.ts` `featuredColor()`(대표 작품 고르기) → `featuredOgSource()`(DB 설정 읽기) → `createHash("sha1")` 앞 10자 = `v` → `` `${OG_DEFAULT_PATH}?v=${v}` `` · 메타 태그에 넣는 곳 `src/app/layout.tsx` `generateMetadata` · `src/app/{exhibition,class,community}/page.tsx` `generateMetadata` · 이미지 본문 `src/app/og/route.ts` `GET`(`v` 는 읽지 않음, 주소 구분용)
     - 크롬: ① `Ctrl+U`(페이지 소스) → `Ctrl+F` `og:image` → `content="…/og?v=…"` (가장 확실 — 서버가 보낸 원본) ② `F12` Elements → `<head>` 의 `og:image` · `twitter:image`(같은 값) ③ `F12` Network(Disable cache) → 새로고침 → 맨 위 문서 → Response 에서 `og:image`. 이미지 자체는 그 주소를 주소창에
     - 순서: 지금 `v=` 적어 두기(배포 후 `f0bcc5c685`) → 관리자 › 렌더링 › 아틀리에 › Artworks 에서 재생 목록 첫 작품 변경(자동 저장) → 페이지 새로고침 후 다시 보기 = 값이 달라져야 함. 배포 전 사이트는 예전 주소(`/opengraph-image?a558…`)
   - **배포 후 (2026-12-19, 사용자 확인)**: 배포 사이트 `og:image` = `/og?v=f0bcc5c685` 정상. **Notion 은 여전히 예전 대표 작품 그림** — 기존 북마크를 지우고 새 주소(`/?share=2` 등 처음 쓰는 주소)로 넣어도 그대로. 같은 시점 배포 사이트 확인(Iframely UA): `/` · `/?v=…` · UTM 링크 모두 `og:image` 새 주소, 예전 `/opengraph-image?a558…` 도 307 → `/og` 로 새 그림과 바이트 같음 → 사이트 문제 아님. 추정: Notion(Iframely)이 주소를 `canonical` · `og:url`(꼬리 없는 기본 주소)로 묶어 예전 카드 · 이미지를 캐시(Iframely 문서: 이미지는 한 번 받으면 오래 캐시, 다시 받는 주기는 첫날 최대 1시간에 한 번 → 점점 길어짐). 사이트에서 지울 방법 없음 → **사용자가 기다려 보기로 함**. Iframely 디버거(`iframely.com/debug?uri=`)는 `debug.iframely.com` 으로 넘어가 주소가 빠져서 확인 못 함
   - **남은 일**: 하루쯤 뒤 Notion 에 북마크로 새로 넣어 확인 → 며칠 지나도 예전 그림이면 다른 방법 찾기. 다음부터는 대표 작품을 바꾸면 `v=` 가 바뀌어 새로 넣는 북마크는 새 그림을 받아 갈 것
50. **(2026-12-22, `feature/login-community-logo`)** 로그인 버튼 · 수강생 갤러리 공식 로고. DB 변경 없음
   - **로그인**: 카카오 버튼 배경은 **카카오 디자인 가이드대로 노란색(#FEE500) 유지**(사용자 B안 선택 — 녹차색 배경은 가이드 위반), 둘레에 녹차색 링(`auth.module.css .kakao`, hover · focus 는 `--key-line`). 「Google로 시작하기 (준비 중)」 버튼 삭제(자리도 없음) — 구글 로그인을 붙일 때 `LoginPanel.tsx` 에 다시 넣기
   - **수강생 갤러리**: 프로필 자리 녹차색 원 → **공식 로고 `LogoMark`(⏻ 물감 획)** 을 담은 원(링은 그대로 녹차색). 새 `components/community/CommunityLogo.tsx`
     - 로딩: 헤더와 같은 그려지기를 1.6배 느리게(`--logo-slow`)
     - 스크롤: 스크롤 속도만큼 로고 전체가 다이얼처럼 기울고(최대 22°) 물감 덩어리가 들리며 반대로 흔들림 → 멈추면 스프링으로 제자리. 고리만 돌리면 ⏻ 모양(틈 = 세로 획 자리)이 깨져서 로고 전체를 돌림. passive 스크롤 · 움직일 때만 rAF · 화면 밖이면 계산 안 함 · CSS 변수 직접 기록(React 다시 그리기 없음)
     - 화면 밖으로 완전히 나갔다가 다시 보이면 다시 그려짐. 동작 줄이기 설정이면 완성된 로고만
     - `LogoMark` 에 바깥 조절 CSS 변수(`--logo-slow` · `--logo-blob-y` · `--logo-blob-r`, 기본값 = 예전과 같음 → 헤더 · 푸터 로고 변화 없음). 덩어리는 개별 속성(translate · rotate)이라 등장 transform 과 겹치지 않음
   - **검증**: `tsc` · `next build` 통과. `next start -p 3210`(실제 DB): 로그인 버튼 1개(배경 rgb(254,229,0) · 녹차 링). 갤러리 로고 81px(PC) · 44px(390px iframe, 가로 넘침 없음), 스크롤 40px → 5.0° → 약 0.8초 뒤 0°, 아래로 갔다 돌아오면 다시 그려짐 확인. **남은 확인(사용자)**: 실제 휴대폰에서 스크롤 느낌

---

## 7. 알려진 사항 / 남은 일

- **주의 (2026-12-06)**: 개발 서버를 켠 뒤에 `.env.local` 을 만들거나 Supabase URL 을 바꾸면 `Invalid src prop … hostname … is not configured` 오류가 납니다. `.env.local` 은 다시 읽히지만 `next.config.ts` 의 `images.remotePatterns`(Supabase 호스트)는 서버 시작 때 한 번만 계산되기 때문입니다. **개발 서버를 다시 시작**하면 해결됩니다(코드 문제 아님). 같이 뜨는 `Could not validate instant` 는 이 오류의 결과입니다
- **해결 (2026-12-06)**: 개발 서버에서 로그인하면 Vercel(운영)으로 돌아가던 문제 — ① 돌아올 주소를 `NEXT_PUBLIC_SITE_URL` 대신 **지금 접속한 주소**로(`src/app/auth/actions.ts` `requestOrigin`) ② 돌아갈 경로를 `?next=` 대신 **쿠키 `auth_next`**(path `/auth/callback`, 10분, 쓰면 지움)로 — Supabase Redirect URLs 는 쿼리까지 포함해 비교해서 `…/auth/callback?next=…` 가 허용 목록과 안 맞으면 Site URL(운영)로 보냈음. 이제 각 사이트의 `…/auth/callback` 하나만 등록하면 됨. 확인: `localhost:3000/login?next=/admin` → 카카오 → `localhost:3000/admin` 도착. 또 전시실 3D `context is not configured` 수정(`Engine`·`Relighter` dispose 에서 `context.unconfigure()` 제거 — 개발 모드 두 번 마운트에서 늦은 dispose 가 새 연결을 풀었음)
- **23번 남은 일**: 사용자 확인(실제 브라우저·휴대폰), 카카오맵 JavaScript 키 + 도메인 등록 + 카카오맵 사용 설정 → `.env.local`·Vercel 에 `NEXT_PUBLIC_KAKAO_MAP_KEY`. 운영 배포 후 운영에서도 로그인 확인(Supabase Redirect URLs 에 운영 `…/auth/callback` 필요). 로컬 `.env.local` 의 `NEXT_PUBLIC_SITE_URL` 은 `http://localhost:3000` 으로 바꿈(Vercel 환경 변수는 그대로). 실제 Supabase 작품(업로드한 작품)으로 빛·단면 확인 — 하이트맵을 fetch + 캔버스로 읽으므로 Storage CORS 필요(히어로도 fetch 하므로 같은 조건)

- **22번 남은 일 (다음에 이어서)** — 모두 목업 모드·헤드리스로만 검증했으므로 사용자 확인 필요:
  - 실제 Supabase(강사 로그인)에서 아틀리에 작품 업로드·저장·삭제, 재생 목록 자동 저장
  - 관리자에서: 대표 작품 바꾸기(미리보기 해제) · 범위 왕복 내림차순(예: 40 ~ -20) · 「계단 (부하 줄이기)」 칸·그래프 계단선·「실제 그린 횟수」 표시 · 숫자 칸 지우기
  - 배포 사이트(Vercel)에서 자동 전환·계단 간격이 방문자 화면에 반영되는지 (렌더링 툴바 「저장」 후)
  - 보류(사용자가 2026-12-06 「중지」): 계단 간격을 X·Y 곡선마다 따로 둘지 — 지금은 X·Y 공통 1칸(따로 두면 다시 그리는 횟수가 늘어 부하 감소 효과가 줄어듦)
  - 참고: Supabase 모드에서 이미 열려 있던 다른 탭은 새로고침해야 새 재생 목록·설정이 보임(hydrate 는 브라우저에서 처음 한 번)
  - 검증 도구: 목업 관리자 확인은 프로젝트를 `.env*` 없이 임시 폴더로 복사(robocopy, node_modules 포함 약 540MB) → `next dev -p 3001` → localStorage `atelier.session` 에 목업 강사 세션. 사용자 3000 서버와 같은 폴더에서는 dev 서버를 하나 더 띄울 수 없음. `next build` 는 같은 폴더에서 해도 됨(dev 는 `.next/dev` 사용)
- (22번 후속, 2026-12-06 해결) 하이트맵 **무손실 WebP**: Chrome 캔버스 `toBlob("image/webp", 1)` 은 무손실이 아님(VP8, 실측) → 사용자가 설치한 **`@jsquash/webp@1.5.0`**(libwebp wasm, Apache-2.0)의 lossless 모드로 인코딩(`convertHeightMap`, 관리자 업로드 때만 동적 import, wasm 은 빌드가 `.next/static/media` 에 묶음). 실패 시 무손실 PNG. 실측: 1200×1600 PNG 871KB → VP8L 314KB(픽셀 오차 0), 2048² 인코딩 약 3.2초
- (22번 후속, 2026-12-06) **작품 크기에 맞춘 기본 시점**: `heroFitScale`(heroCamera.ts) — 기준 작품(90×90cm)이 기본 시점에서 차지하던 화면 비율을 새 작품도 같게: 세로는 FOV, 가로는 화면 비율 × (1 − 렌즈 이동 shiftX)로 더 빠듯한 쪽 → 거리 배율. 저장 Distance = 기준 작품 거리, 실제 = Distance × 배율. 관리자 Main Camera › 기본 시점 「작품 크기에 맞춤」(`camera.fitArtwork`, 없으면 켬 — 버전 올리지 않음), 「기본 시점으로 저장」은 실제 거리 ÷ 배율로 저장. `useHeroHomeFit`: 처음 = 바로, 작품이 바뀌면 기본 시점에 있을 때(조작 안 함, `OrbitController.atHome()`)만 ScLERP 로 이동·조작했으면 「기본 시점」 버튼 목적지만, 화면 크기 변경 = 기본 시점이면 바로. 실측(150cm 3:4): 1600×900 ×1.667 → 2.917m · 1000×900 ×1.335 · 390×844 ×1.25, 모두 계산값과 같음. 기존 동작: 아틀리에 기본 시점 Pivot 은 충돌 보정으로 z −0.05 → −0.102 로 밀려 「기본 시점으로 저장」 버튼이 처음엔 켜져 있음(이번 변경 전부터)
- (22번 후속, 2026-12-06 해결) **관리자 렌더링 ▲▼ 겹침**: 순서 바꾸기 ▲▼(Sortable `.ctl`, absolute)가 자리 없이 떠 있어 패널 제목줄 켜기/끄기 체크박스(Animation (Spline) — 패널이 커서 편집 내내 hover·체크 후 focus-within 으로 계속 보임)·Hierarchy 오른쪽 설명(Dir · 대표 · 개수)·재생 목록 「빼기」를 가림. → `Sortable` 에 `reserve`(px): ▲▼ 가 보이는 조건과 같은 조건에서 항목 첫 요소에 오른쪽 여백 → 내용이 비켜남(Hierarchy 그룹·조명·작품, 재생 목록). 패널은 오른쪽 컨트롤이 있으면 ▲▼ 를 그 왼쪽(right 34px)으로, 제목줄 padding-right 80px. 검증: 헤드리스로 모든 선택 항목 × 모든 순서 항목에 실제 마우스를 올리고 글자·입력·버튼 사각형 겹침 검사(스크롤로 잘린 부분 제외) — 아틀리에 1600/1100/390px · 전시실 1600px 모두 0건(예전 CSS 를 넣으면 아틀리에 7건 · 전시실 15건 검출)
- (22번 후속, 2026-12-06 해결) **자동 전환: 다른 페이지 갔다 오면 주기 불규칙 · 이전 작품이 잠깐 보임**. 원인: `cacheComponents` 는 페이지를 언마운트하지 않고 React `<Activity>` 로 숨김 → 효과(엔진)는 정리되고 state(재생 위치)는 남음. ① 돌아오면 엔진을 대표 작품으로 새로 만든 뒤 지금 작품으로 페이드 전환 → 대표 작품이 잠깐 보임 ② 경과 시간이 0 으로 돌아가고(효과 재실행), 엔진 로딩 중에도 세고, 1초 단위 + 사진 받기 시간이 더해짐. 수정: `useSceneEngine({ heroArtwork })` 로 엔진을 지금 작품으로 생성. 시계는 `setHeroArtwork` 가 끝난 뒤(밝아짐까지) 시작, 「작품이 다 나타남 + 히어로 30% 이상 보임 + 탭 보임」일 때만 가고 멈추면 경과 시간을 ref 에 남겨 남은 시간부터 이어서(setTimeout, performance.now). 실측(10초): 전환 간격 10.69 · 10.76 · 10.70 · 10.74초(+페이드 0.6초·사진 받기), 갔다 오기: 떠나기 전 4.4초 + 돌아온 뒤 5.6초 = 10.0초, 돌아올 때 엔진이 바로 그 작품(C)으로 생성 — 다른 작품 안 보임
- (22번 후속, 2026-12-06 해결) **대표 작품을 바꿨는데 가끔 안 바뀜**. 원인: ① 관리자 미리보기 — Hierarchy 작품 더블클릭 · 「지금 이 작품 보기」로 건 미리보기 작품이 계속 우선이라, 한 번이라도 걸어 둔 적이 있으면 재생 목록 순서를 바꿔도 뷰포트가 그대로(그래서 간헐적) ② 홈 — 재생 위치(index)가 다른 페이지에 갔다 와도 남아, 자동 전환으로 넘어간 뒤면 대표가 아닌 그 순번 작품이 보임. 수정: `heroArtworkStore.setPlaylist` 가 대표 작품이 바뀌면 미리보기를 풀고, `useHeroArtwork` 는 대표 작품 id 가 바뀌면 index 0 · 경과 시간 0 부터. (참고: Supabase 모드에서 이미 열려 있던 다른 탭은 새로고침해야 새 값 — hydrate 는 브라우저에서 처음 한 번)
- (22번 후속, 2026-12-06 해결) **범위 왕복 프리셋: 범위 첫 값 = 곡선 첫 키, 둘째 값 = 마지막 키**. 이전에는 작은 값·큰 값으로 정렬해 늘 오름차순. 이제 정렬하지 않음 → 「40 ~ -20」이면 내려가는 곡선. 미입력 표시는 0 대신 NaN(둘 다 0 으로 넣어도 기본 범위로 돌아가던 문제도 같이)
- (22번 후속, 2026-12-06 해결) **숫자 칸: 백스페이스로 지워도 0 이 남고 이어 치면 「085」**. 원인: onChange 에서 `Number("")` = 0 을 바로 반영 → 칸에 0 이 다시 그려짐. 수정: 공용 `components/ui/NumInput` — 입력 중에는 친 글자 그대로, 숫자로 읽힐 때만 반영, 칸을 벗어날 때 비어 있으면 처음 값으로, 범위 제한된 값으로 다시 표시. 관리자 렌더링(NumberBox · 히어로 체험 패널) · 수업 가격/정원/시간 · 키트 가격/재고 · 전시 작품 연도 · 키트 수량 · 장바구니 수량에 적용. 검증(헤드리스, 키트 수량 칸 실제 키 입력): 3 → ⌫ → 빈 칸 → 2 = 「2」, 0 → blur 시 최소 1, 빈 칸 blur → 처음 값
- (22번 후속, 2026-12-06) **조명 애니메이션 계단 간격 (부하 줄이기)**: 부하의 실체는 스플라인 계산(키 몇 개 보간)이 아니라 애니메이션 동안 매 프레임 전체 다시 그리기(그림자 맵·본 화면·반사·AO). `LightAnimation.stepMs`(없음/0 = 지금처럼 매 프레임, 기본 0, 최대 1000) — `animatedRotation` 이 시간을 floor(t/간격)×간격 으로 끊고(계단 함수, X·Y 공통), 엔진 루프는 계단이 바뀔 때만 빛·그림자 dirty + 렌더(그 사이 프레임은 카메라 조작 등이 없으면 건너뜀). 곡선 편집기 「계단 (부하 줄이기)」 칸 + 그래프에 실제 계단선(2px 미만이면 생략). 설정 JSON 에 함께 저장(스키마는 passthrough). 실측(헤드리스, 홈 히어로 3초): 0ms 60회/s · 100ms 10회/s · 250ms 4회/s (렌더 횟수 = 빛 바뀐 횟수)
- (22번 후속, 2026-12-06 해결) **계단 값을 바꿔도 적용이 안 됨**. 재현(목업 관리자, 새로 연 탭): 적용됨(100 입력 → 엔진 stepMs 100 · 초당 59.9 → 10.0회). 원인: ① 개발 서버 HMR 은 모듈만 바꾸고 이미 만든 엔진 인스턴스는 예전 코드(예전 lightCurve)로 계속 돎 — 계단 기능 전에 열어 둔 관리자 탭은 새로고침 전까지 무시(실측: lightCurve.ts · engine.ts 를 고쳐도 엔진 그대로, Fast Refresh 가 효과를 다시 돌리지 않음) ② 곡선 편집기 재생선·「곡선 X·Y 값」 표시가 계단을 반영하지 않아 적용 안 된 것처럼 보였고, 기본 곡선(24초 40°)은 100ms 에 0.17°라 움직임으로는 구분 불가. 수정: A 재생선·값 표시도 `quantizeTime` 으로 계단마다 · B 「실제 그린 횟수」(엔진 renderedFrames 를 0.5초마다 세어 실측 초당 N번) · C `ENGINE_CODE_VERSION`(engine.ts, 개발 중 모듈이 다시 실행될 때마다 새 값, 배포는 0)을 useSceneEngine 효과 의존성에 → 엔진 관련 코드가 바뀌면 그 자리에서 새 코드로 엔진 재생성. 검증: lightCurve.ts · engine.ts 수정 → 페이지 새로고침 없이 엔진 새로 만듦, 컴포넌트(SceneInspector)만 수정 → 엔진 유지. 표시: 0ms 60.7회/s · 100ms 10.3 · 250ms 4.3 (재생선·값·실측 모두 같음)

- 데이터: 3단계부터 **Supabase**. Supabase 키가 없을 때만 예전 localStorage 목업으로 동작
- 이미지 대부분 **샘플 이미지**: 전시실 = 아틀리에 작품 복사본, 썸네일 · 상세 = 녹차색 생성 이미지(상세페이지는 "SAMPLE" 표시). 36번 이전 사진(ex-* · st-* · course-* · kit-* · detail-* · work-*)은 파일만 남아 있음(work-03 · work-04 는 「새 클래스」 · sw10 이 사용). 37 · 38번 반영 전 DB 값 백업: `docs/sample-art-before-37.json`
- 설정 버전: v5(조명 위치·반사·SSAO 반경 갱신) → v6(camera.position/yaw/pitch/distance, render.showFps 추가) → v7(render.pbr, materials, render.gloss 제거) → v8(tour: rememberValue·rememberUnit·debugPanel) → v9(tour.panelOpacity). `render.culling` 은 버전 올리지 않고 "없으면 켬"으로 처리
- 업로드 사진은 Supabase Storage(`site-images`). 교체 전 파일은 지우지 않음
- Safari 는 WebP 인코딩 제한 → JPG 로 저장될 수 있음 (안내 표시)
- **성능 측정 결과**(이 PC, 전시실, 120프레임 평균): GPU 패스 합 약 3.4~4.0ms — 메인 1.7~2.3 · 반사 약 1.1 · SSAO 0.33~0.43 · 반사 블러 0.31 · 그림자 12장 0.44(평소엔 변경 시에만). 컬링 켬/끔 차이는 측정 오차 이내, 컬링 compute 0.002~0.005ms. 속도 개선이 목표라면 메인·반사 패스가 대상
- 확인 못 한 것: 작품 5번 앞에서 반사 패스가 0ms 로 측정된 이유, 실제 마우스 드래그로 카메라 연동(키보드로만 확인), 터치 기기에서 순서 끌기, beforeunload 확인창 실제 표시, 실제 기기 fps·모바일 화면
- PBR 바닥 반사는 물리적으로 정면에서 약하고 비스듬할수록 강함 → 이전처럼 진하게 보려면 Planar Reflection Strength 를 올림(1 = 물리값 2배)
- 이번 측정은 이전(메인 1.7~2.3ms)보다 전체가 느리게 나옴(전시실 1920×855, 히어로 1273×831 — 창 크기·GPU 상태 차이로 보임). 비교는 같은 조건의 켬/끔 차이로만 판단
- 프리셋 JSON 저장 시 개발 서버 HMR 이 `settings.ts`·`presets.ts` 를 다시 실행함 → 스토어·프리셋 상태를 `globalThis` 싱글턴으로 둬서 저장 안 된 변경이 사라지지 않게 함. 설정 스토어 코드를 고친 뒤에는 페이지 새로고침해야 새 코드가 적용됨
- 렌더링 설정·프리셋은 3-3 부터 DB(`site_settings`: `scene` · `presets.hero` · `presets.gallery`). `src/scene/presets/*.json`(사용자가 개발 서버에서 저장한 아틀리에 1~3번·전시실 1~2번)은 **DB 에 아직 없을 때의 처음 값**. 값 순서: 관리자가 저장한 값 → ★ 프리셋 → 코드 초기값
- 저장 안 된 변경 비교는 키 순서와 무관(`stable`). 이전에 없던 키(예: `render.culling`)는 프리셋을 불러오면 값이 채워져 「저장 안 됨」으로 보일 수 있음(실제 동작 같음)
- 모아보기 기억은 페이지를 열 때만 확인 → 열어 둔 채 기간이 지나도 새로고침 전까지는 공개 상태 유지
- 확인 못 한 것(15): 로그아웃(방문자) 상태에서 디버그 패널 숨김(코드 조건 `role === "instructor"` 로만 확인). 모바일 폭 배치는 16에서 390px iframe 으로 확인
- **21번(아틀리에 리뉴얼) 이후 남은 일**: ① 사용자 휴대폰 확인 — 3D 첫 화면·하단 글 배치·커진 본문·단어 등장·「3D 조작」, 모바일 헤더 메뉴(햄버거) 버튼 표시(헤드리스 390px 캡처에서 안 보였음 — CSS 는 그대로라 실기기 확인 필요) ② 제목 애니메이션 대안(사용자 선택 대기): (B) 글자 단위 흐림→또렷 (C) 핵심 단어 아래 녹차색 밑줄 그어짐 ③ PC 「3D 조작」 켜진 동안 3D 위 휠은 줌만 됨 → 끄거나 스크롤바로 내려감(히어로가 30% 미만 보이면 자동 꺼짐) ④ 히어로 인스펙터 패널은 <참고1> 금색 계열 그대로(갈색 제거 대상에서 제외) ⑤ 개발 서버는 `localhost` 로 열 것(`127.0.0.1` 은 Next 개발 리소스 차단으로 3D 가 「준비 중」에서 멈춤) ⑥ 로고·색·카피 기준은 `docs/05-atelier-renewal.md`, 견본 `docs/design/05-preview.html`
- 보류된 선택지: 관리자 Artworks 순서 = **실제 전시 순서** 변경(B안), 히어로 방문자 버튼 「조명 · 렌더 설정」 명칭 변경
- GitHub: `think040/page_atelier_impasto` — 38번(2026-12-11)까지 **`main`** 에 병합됨, 작업 브랜치 모두 삭제(브랜치는 `main` 하나). 이전: 26번(2026-12-08 목업 모드 경고·배포 사이트 캐시 갱신, `feature/local-dev-env` 삭제)·27번(배포 사이트 반영 결과 표시, `feature/remote-sync-status` 삭제)까지 **`main`** 에 병합됨. 이전: 22번(2026-12-06 아틀리에 작품 교체·조명 애니메이션)까지 **`main`** 에 병합됨 (`feature/orders-gallery-touch-video`·`feature/atelier-renewal`·`feature/hero-artworks-light-curve` 삭제). 이전: 3단계까지 **`main`** 에 병합됨 (`feature/stage3-supabase` 는 병합 후 삭제). 이전: 19번까지 (`feature/dq-camera-culling` 은 삭제됨, `feature/pbr-presets-camera` 도 삭제됨)

---

## 8. 3단계 기록 (인증 · Supabase · SEO · 관리자 저장 · Mux · 토스 · Vercel) — ✅ 완료

처음 계획 때의 준비물 표 (모두 연결됨, 구글 로그인만 나중):

| 서비스 | 필요한 것 | 연결할 곳 |
|---|---|---|
| Supabase | 프로젝트 (URL, anon key, service role key) | `src/data/db.ts` 함수 시그니처 유지한 채 쿼리로 교체, `settingsStore.save()` → `site_settings` 테이블, 이미지 업로드 → Storage |
| 카카오 로그인 | 카카오 디벨로퍼스 앱 (REST 키, Client Secret, Redirect URI). 이메일 받으려면 비즈앱 전환 필요할 수 있음 | Supabase Auth Kakao provider, `src/data/session.ts` 교체, 강사 역할은 `profiles.role` |
| 구글 로그인 | 나중에 추가 (Supabase Google provider) | 로그인 버튼 활성화 |
| Mux | Access Token ID / Secret, (서명 재생 시) Signing Key | 관리자 영상 업로드, `LessonPlayer` → `@mux/mux-player-react` |
| 토스페이먼츠 | 테스트 클라이언트 키 / 시크릿 키 | `CartView` 결제위젯, 서버 라우트에서 금액 검증 후 승인 API |
| Vercel | 프로젝트 연결, 위 환경 변수 등록 | 배포 |

- 3단계 진행 방식: 단계마다 필요한 **환경 변수 이름과 설정 방법을 먼저 설명**하고 진행 (요청서 [작업 순서])
- **3단계 결정(2026-12-02 승인)**: Supabase **새 프로젝트** · 공개 페이지(클래스·키트·갤러리·소개 글)는 **서버에서 그리기 + SEO**(메타·OG·JSON-LD Course/Product·sitemap·robots·canonical·캐시+재검증), 3D·관리자·장바구니·내 강의실은 브라우저. 가상 업체라 `LocalBusiness` 구조화 데이터는 넣지 않고 `NEXT_PUBLIC_ALLOW_INDEXING`(기본 false=noindex)로 검색 노출 제어
- **순서**: 3-1 Supabase·카카오 → 3-2 공개 페이지 서버 렌더링 + SEO → 3-3 관리자 저장(DB·Storage·재검증) → 3-4 Mux → 3-5 토스 → 3-6 Vercel
- **3-1 (코드 완료, 키 연결 대기)** — 설정 방법: `docs/STAGE3-SETUP.md`
  - `supabase/migrations/20261202000000_core_schema.sql`: profiles(가입 트리거, role 은 SQL 로만) · courses/sections/lessons(course_id 트리거 동기화) · kits · course_kits · student_works · work_likes · work_comments · orders · enrollments · lesson_progress · site_settings · exhibition_artworks. RLS 헬퍼는 `private` 스키마. 주문·수강은 클라이언트 쓰기 불가(결제 서버 코드가 service role 로)
  - `…010000_storage.sql`: 공개 버킷 `site-images`(강사만 쓰기, webp/jpeg/png, 10MB)
  - `supabase/seed.sql` ← `npm run db:seed-sql`(`scripts/make-seed-sql.mjs`, seed.ts·artworks.ts 를 그대로 읽음). 샘플 좋아요 수·댓글은 실제 회원이 필요해 넣지 않음 → Supabase 모드에서 좋아요 0부터
  - 검증: PGlite(메모리 Postgres)에 auth·storage 스텁을 두고 마이그레이션+시드 적용, 권한 27개 시나리오 확인(익명 쓰기 거부, 수강생 role 변경 거부, 남의 이름 댓글 거부, 비공개 작품 댓글 거부, 주문·수강 직접 쓰기 거부, 수강 안 한 레슨 진도 거부, 강사만 설정·이미지 쓰기), 시드 2회 실행 OK
  - 코드: `src/lib/env/*`, `src/lib/supabase/{client,server,public,admin,proxy}.ts`, `src/proxy.ts`(세션 갱신 + /my·/admin·/payments 로그인 필요, 목업 모드에선 통과), `src/app/auth/{actions.ts,callback/route.ts}`, `src/lib/auth/{server,safe-next}.ts`
  - `src/data/session.ts`: **Supabase 키 있으면 카카오 세션, 없으면 목업**(`authMode`). `useSession()` 에 `ready` 추가(관리자·내 강의실·로그인 화면은 확인 전 "불러오는 중"). 체험 계정 버튼은 목업 모드에서만
  - 아직 목업인 것: 클래스·키트·갤러리·장바구니·주문 데이터(`db.ts`) → 3-2·3-3 에서 교체
  - **연결 확인(2026-12-02)**: 사용자가 Supabase 키·SQL 적용, 카카오 로그인 성공(KOE006 = 카카오 앱 Redirect URI 미등록이었음), 강사 지정 완료
- **3-2 (완료, 2026-12-02)** — 공개 페이지 서버 렌더링 + SEO
  - `next.config.ts`: **`cacheComponents` + `partialPrefetching`**, `images.remotePatterns`(Supabase Storage), `htmlLimitedBots` = Next 기본 목록 + `kakaotalk-scrap|Daumoa|Daum`(메타 태그를 스트리밍하지 않고 head 에)
  - `src/lib/queries/public.ts`: anon 클라이언트 + `"use cache"` + `cacheLife("hours")` + 태그(`courses`·`kits`·`community`·`artworks`). 목업 모드면 seed 반환. 3-3 관리자 저장 시 이 태그를 `updateTag`/`revalidateTag`
  - 페이지: `/class`·`/class/[slug]`·`/kits/[slug]`·`/community`·`/exhibition`·홈 클래스 미리보기가 서버에서 데이터를 받아 그림(클라이언트 컴포넌트는 props 만 받음). 상세는 `generateStaticParams` 로 빌드 때 미리 생성, 새 slug 는 첫 방문 때 생성
  - SEO: `metadataBase`·페이지별 title/description/canonical, `og()` 헬퍼(openGraph 얕은 병합 대비), 상세 공유 이미지 `opengraph-image.tsx`(썸네일 → sharp 1200×630 JPEG, `src/lib/og-image.ts`), 기본 `public/og-default.jpg`(`scripts/make-og-default.mjs`), JSON-LD(Course+CourseInstance 일정 · Product · BreadcrumbList · ItemList, `src/lib/seo.ts`), `sitemap.ts`(DB 공개분 + 이미지), `robots.ts`, 로그인 전용 화면 noindex, 한국어 `not-found.tsx`, 전시실 3D 작품 정보를 `sr-only` 목록(h1 포함)으로 서버 HTML 에 제공
  - **검색 노출 스위치** `NEXT_PUBLIC_ALLOW_INDEXING`: false(기본) → 전 페이지 `noindex, nofollow` + robots.txt `Disallow: /`
  - 갤러리: 좋아요·댓글·삭제 = Server Action(`src/app/community/actions.ts`, RLS) → `updateTag("community")` 로 작성자가 바로 봄. 내가 누른 좋아요만 브라우저에서 1회 조회. 목업 모드에선 저장 안 된다는 안내
  - `useEnrolled()`(`src/data/enrollment.ts`): Supabase 모드는 내 enrollments 1행 조회
  - `won` → `src/lib/format.ts`(서버 컴포넌트에서도 사용). 헤더·푸터는 `usePathname` 때문에 layout 에서 `Suspense`(헤더 자리 `HeaderShell`). 강의실·결제 완료는 `instant = false`
  - `sharp` 를 dependencies 로 이동(배포 서버에서 OG 이미지 변환)
  - 검증(프로덕션 빌드 `next start`): 빌드 통과(`/class`·`/community`·`/exhibition`·상세 4+3 미리 생성, 1h 캐시), HTML 에 제목·설명·canonical·og:image(상세는 자체 JPEG 200 image/jpeg)·JSON-LD·본문 포함, 데이터는 Supabase(sitemap lastmod = DB updated_at), 없는 slug → 브라우저 200+noindex(Partial Prerender 스트리밍 한계)·**로봇(Bingbot·카카오·Googlebot UA)은 404**. 실제 로그인 세션으로 좋아요 0→1→0, 댓글 작성 즉시 표시 → 삭제(테스트 데이터 남기지 않음), 콘솔 에러 없음
  - 주의: `next.config.ts` 를 바꾼 뒤 **이미 떠 있던 개발 서버(3000)는 초당 여러 번 새로고침** 반복(`[HMR] connected → Fast Refresh rebuilding`) → 개발 서버 재시작 필요(프로덕션 빌드는 정상)
  - 아직 목업: 장바구니 가격 조회·주문(`CartView` → 3-5), 내 강의실·강의 재생(`MyPage`·`LessonPlayer` → 3-4), 관리자 편집(→ 3-3). 장바구니는 seed 와 DB id 가 같아서 지금은 동작
- **3-3 (완료, 2026-12-02)** — 관리자 저장. 요약·검증: `docs/STAGE3-SETUP.md` 3-3
  - DB: `supabase/migrations/20261203000000_admin_save_course.sql` = `public.admin_save_course(p jsonb)` (security invoker, 강사 확인, 클래스+섹션+레슨+course_kits 원자적 저장, 빠진 레슨·섹션 삭제). **사용자가 SQL Editor 에서 실행해야 함**(미실행 시 PGRST202 → 안내 문구)
  - 서버: `src/app/admin/actions.ts` (zod 검사 → `getCurrentUser` 강사 확인 → RLS 쓰기 → `updateTag`), `getSiteSettings()`(태그 `settings`) in `queries/public.ts`
  - 공용 변환: `src/data/mappers.ts` (toCourse·toKit·toWork·toArtwork + SELECT 문자열, 서버·브라우저 공용)
  - 브라우저: `src/data/adminRepo.ts`(useAdminCourses/Kits/Works/Orders = 브라우저 Supabase 로 최신 목록, `adminApi` = Server Action, 목업 모드면 db.ts), `src/lib/upload.ts`(WebP 변환 → Storage `site-images/{folder}/날짜-랜덤.webp`), `ImageInput`/`ImageList` 에 `folder` 필수
  - 렌더링 설정: `settingsStore.hydrate(remote)`(브라우저는 처음 1회, 서버는 매번 — SSR 과 값 일치) · `save()` 가 async(SaveResult) → `saveSceneSettings` · `reload()` = 마지막 저장값. Supabase 모드에서는 localStorage 안 씀
  - 프리셋: `hydratePresets()` · `PRESETS_WRITABLE = supabaseConfigured || dev` · `writePresets` → `savePresetFile`
  - 전시 작품: `artworkStore` Supabase 모드 — `hydrate(list)` · 없으면 `load()` 가 브라우저에서 1회 조회 · `update` 는 0.7초 디바운스 저장(렌더링 Scale 슬라이더 포함) · `setImage` 는 Storage 업로드 후 즉시 저장 · 저장 상태 `statusOf/subscribeStatus`
  - `src/components/site/SiteData.tsx`: 서버가 읽은 설정·프리셋·작품을 자식(3D)보다 먼저 스토어에 넣음 — `/`(HeroView), `/exhibition`, `/admin` 에서 사용
  - CartItem 에 `title?`·`unitPrice?`(주문 스냅샷, 3-5)
  - 개발 서버 오류 `settingsStore.hydrate is not a function`: globalThis 싱글턴이 예전 클래스 인스턴스 → `settings.ts` 에서 prototype 교체로 해결
- **3-4 (코드 완료, 2026-12-03)** — Mux. 요약·설정: `docs/STAGE3-SETUP.md` 3-4
  - DB `20261203010000_mux.sql`: lessons + `mux_upload_id`·`mux_asset_id`·`video_status`(none/waiting/processing/ready/errored)·`video_updated_at`. anon/authenticated 는 **열 단위 권한**(Mux 열 SELECT·INSERT·UPDATE 불가, video_status 는 읽기만). `admin_save_course` 재정의(Mux 열 미사용 — 예전 정의는 저장 시 playback id 를 덮어쓸 수 있었음). **사용자 실행 필요 — 실행 전에는 실제 DB 빌드·클래스 페이지가 `video_status does not exist`**
  - 서버: `src/lib/mux.ts`(Direct Upload signed·passthrough=레슨 id · 서명 토큰 3h · 웹훅 검증 · `syncLessonFromMux` · `updateLessonVideo` service role), `src/app/admin/video-actions.ts`(createLessonUpload·syncLessonVideo·removeLessonVideo), `src/app/class/playback-actions.ts`(getLessonPlayback: 미리보기+공개 / 수강 등록 / 강사), `src/app/api/webhooks/mux/route.ts`(upload.asset_created·asset.ready·errored·deleted, revalidateTag courses), `muxApiEnv`·`muxSigningEnv`·`muxWebhookEnv`·`muxConfigured()` in env/server.ts. `saveCourse`·`deleteCourse` 가 지워진 레슨의 Mux asset 삭제
  - 브라우저: `LessonVideo.tsx`(MuxUploader, 상태 배지, 백오프 확인 5s→2m 8회, 교체·빼기), `VideoPlayer.tsx`(MuxPlayer + tokens), `LessonPlayer` 는 서버가 넘긴 course + `useEnrolled` + `useLessonProgress`(`src/data/progress.ts`), 강의실 페이지는 `getCourse` → 온라인만. 내 강의실 `useClassroom()`(`src/data/classroom.ts`)
  - mappers: lessons SELECT 에서 mux_playback_id 제거, `videoStatus` 추가. Lesson.muxPlaybackId 는 deprecated
  - 검증: PGlite 열 권한·저장 함수, 웹훅 401, 목업 모드 빌드 통과. Mux 실제 업로드·재생은 키 없어 미확인
  - (2026-12-03) Mux 키 입력 후 확인: 사용자 업로드 영상 재생 가능·길이 자동 갱신, 서명 재생(무서명·위조 403, 토큰 200), 로그아웃 시 미리보기 재생·비미리보기 레슨 주소 직접 입력 시 로그인 안내(사용자 확인)
- **3-6 (진행 중, 2026-12-03)** — Vercel. 결정(승인): ① GitHub 연결 배포(main push → 자동 배포) ② 커밋·push·main 병합 ③ 검색 노출은 끈 채(noindex) 배포
  - `vercel.json`: 함수 지역 `icn1`(서울, Supabase 와 같은 지역)
  - 배포 전 점검: 비밀 값·개인정보 스캔(커밋 대상 113개 파일, .env.local 은 .gitignore), tsc·수학 테스트·빌드 통과
  - 배포 완료: https://page-atelier-impasto.vercel.app — 점검 결과는 `docs/STAGE3-SETUP.md` 3-6 (서울 리전·SITE_URL 반영·noindex·404·보안 경로·익명 영상 권한·카카오 로그인·관리자·Mux 웹훅 확인)
  - 남은 확인: 배포 사이트 테스트 결제·환불(사용자). 검색 노출을 켤 때는 Vercel 환경 변수 `NEXT_PUBLIC_ALLOW_INDEXING=true` 후 Redeploy
- **3-5 (코드 완료, 2026-12-03)** — 토스페이먼츠. 요약·설정: `docs/STAGE3-SETUP.md` 3-5
  - DB `20261203020000_payments.sql`: orders + order_name·shipping·failure_code/message·canceled_at·cancel_reason. `complete_order_payment(order_no, payment_key, method, paid_at)`(잠금·멱등·정원 SOLD_OUT·재고 OUT_OF_STOCK·수강 등록 lesson_id=회차·order_id) · `cancel_order_payment(order_no, reason)` — 둘 다 service_role 전용. **사용자 실행 필요**
  - 서버: `src/lib/toss.ts`(confirm/get/cancel, Idempotency-Key), `src/lib/payments.ts`(priceCart = DB 가격·공개·중복 신청·정원·재고, processOrderPayment = 금액 검증 → paymentKey 선기록 → 승인 → RPC, SOLD_OUT/OUT_OF_STOCK 이면 토스 자동 취소, failOrder), `src/lib/pricing.ts`(배송비 3,000 · 5만원 이상 무료, 화면·서버 공용), `src/lib/orders.ts`(getMyOrder, RLS), `src/app/payments/actions.ts`(createOrder zod + 배송지 검사 · recheckOrder), `success/route.ts`·`fail/route.ts`, `checkout/[orderNo]`·`orders/[orderNo]` 페이지(instant=false), `src/app/admin/order-actions.ts`(refundOrder)
  - 브라우저: `CartView`(useCartCatalog = DB 공개 상품, 배송지 `AddressFields` = 다음 우편번호 팝업), `TossCheckout`(결제위젯 v2 SDK `@tosspayments/tosspayments-sdk`), `OrderResultActions`(결제 완료 시 장바구니 비움·다시 확인), 관리자 주문 탭(주문자·배송지·상태·환불), 내 강의실 주문 링크
  - `/payments/success` 는 page → route.ts 로 바뀜(토스 리다이렉트 처리). Order 타입 status 에 failed 추가
  - 검증: PGlite 결제·환불 함수 시나리오, 빌드 통과
  - 우편번호 스크립트 주소 `t1.daumcdn.net` → `t1.kakaocdn.net` (카카오 종료 안내, 2026-12-20 까지 변경 요청)
  - (2026-12-03) 사용자 SQL·키 입력 후 테스트 결제 성공(키트+온라인 클래스 75,000원 간편결제). 결과 화면 `Date.now() while prerendering` 오류 → `supabase/server.ts` 에 `await connection()`(참고2 와 같은 대응) 추가로 해결, 결과·내 강의실·관리자 주문 확인. 환불·실패 화면은 미확인
- (이전) (2026-12-03) 사용자가 Mux SQL 실행(실제 DB 빌드 통과). 개발 서버 Instant 경고(`params` 를 Suspense 밖에서 읽음) 수정: `/class/[slug]`·`/kits/[slug]` 는 `Page` → `<Suspense fallback={<DetailSkeleton/>}>` → `CourseContent`/`KitContent` 에서 params. 없는 slug 는 `generateMetadata` 에서 `notFound()` → 브라우저·로봇 모두 **404**(이전: 브라우저 200+noindex). 확인: 클라이언트 이동 3곳 경고 없음, 미리 만든 HTML 에 본문·JSON-LD 포함(자리 표시 아님)
- <참고2>(`../page_lecture_site`)의 `supabase/migrations`, 결제·Mux 코드를 기반으로 이식 예정

---

## 9. 작업 규칙 (사용자 요청 방식)

- 새 요청은 대체로 **"가능 여부 알려주고 승인받고 작업 시작"** — 범위가 모호하면 먼저 확인
- 추천안은 (A, 추천)으로 표시하고, 사용자가 "승인"만 하면 추천안으로 진행
- 성능 관련 요청은 **적용 전 효과 분석**을 먼저, 적용 후 **실측 숫자 그대로** 보고
- 커밋·푸시는 요청할 때만. `main` 에 있으면 브랜치를 만들어 올리고, 병합·브랜치 삭제는 사용자 요청 시
- 응답·문서는 한국어
