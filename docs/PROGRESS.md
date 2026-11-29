# 로그아웃 아틀리에 — 진행 상황 (이어서 작업하기용)

> 마지막 정리: 2026-11-29
> 원본 요청서: `D:\WebProgramming\AI_hompage_data\Prompt\page_atelier_impasto.txt`
> 참고 프로젝트: <참고1> `../page_wgpu_hmap` · <참고2> `../page_lecture_site` · <참고4> GitHub `think040/page_atelier_impasto` (카피 문서만)

---

## 1. 한눈에 보기

| 단계 | 상태 |
|---|---|
| 1단계 · 클라이언트 (3D 포함) | ✅ 완료 + 수정 요청 반영 완료 |
| 2단계 · 중간 점검 | 🔄 진행 중 (사용자 피드백 반영 반복) |
| 3단계 · 인증 / Supabase / Mux / 토스 | ⏳ 시작 전 |

- 샘플 사이트(실존 업체 아님). 업체명 **로그아웃 아틀리에**, 작가명 "한결"(가상)
- 실행: `npm run dev` (현재 세션은 포트 3210에서 띄워 둠) · 빌드: `npm run build` · 수학 테스트: `npm run test:math`
- 마지막 확인: `tsc` 통과, `next build` 통과, wasm 수학 테스트 20/20 통과

---

## 2. 확정된 결정 사항 (사용자 승인)

| 항목 | 결정 |
|---|---|
| 페이지 이름 | 소개=**아틀리에** `/` · 전시=**전시실** `/exhibition` · 공유=**클래스** `/class` · 소통=**수강생 갤러리** `/community` |
| 전시 작품 이미지 | 히어로 원화(`color.webp`)를 잘라 색조를 바꾼 **임시 이미지 9장**. 나중에 같은 파일명으로 교체 |
| 조명 방식 | **Forward+** (compute 타일 컬링). MSAA 때문에 Deferred 대신 선택 |
| 그림자 | 조명별 **depth texture array + PCSS** |
| Worker | **SharedArrayBuffer 없이** Transferable ArrayBuffer (COOP/COEP가 토스·카카오·Mux와 충돌하므로) |
| 강의 구조 | **section / lesson 사용** (오프라인은 회차별 날짜·시간·장소) |
| 히어로 작품 높이 | 눈높이 **1.45m** (<참고1>과 동일) |
| 히어로 인스펙터 | **방문자 체험용** (저장 안 됨). 사이트 반영값은 관리자 페이지에서만 저장 |
| 히어로 카메라 | 조작은 **<참고1>과 동일** + **구 충돌체(반경 4cm) · 면 따라 미끄러짐 · 스프링 암** (튕김 없음). 닫힌 방(벽 4면+천장)과 캔버스 상자 안으로 못 들어감 |
| 전시 작품 위치 | 처음 시점 기준 **왼쪽 벽**, 가까운 쪽부터 1~9번 |
| 작품 크기 입력 | **긴 변 cm** 만 입력, 짧은 변은 사진 비율로 자동 계산 |
| 글꼴 | <참고1> 분위기: **Geist + Geist Mono + Pretendard(자체 호스팅, dynamic subset)** |
| 결제 | 토스페이먼츠 **테스트 모드만** (샘플 사이트) |

---

## 3. 구현된 기능

### 아틀리에 (소개) `/`
- 히어로 3D 감상실: Rasterize만, **Directional 조명만**, 바닥 평면 반사(은은하게), 하이트맵 임파스토(변위 + 자기그림자 + Horizon AO)
- 카메라: <참고1>과 동일 — 좌클릭 회전 / 우클릭·Shift 이동 / 캔버스 클릭 후 휠 줌·WASD·QE·방향키 / Esc 해제 / 터치는 "3D 조작" 켤 때만
- 충돌: 방(벽 4면·바닥·천장, 폭 8 · 깊이 7 · 높이 3.4m)과 캔버스 상자(물감 두께~벽 틈 포함). 회전 중심이 막히면 W 전진량은 다가가는 데 사용, 줌아웃은 벽 앞에서 멈춤 (`src/scene/heroCamera.ts`)
- 인스펙터: <참고1> 디자인, 탭은 **Directional Light · Render** 두 개만. Auto Rotate(°/s)로 빛 회전. 품질 프리셋 변경 시 렌더러 재시작, 물감 두께 변경 시 노멀/AO GPU 재계산
- "빛 움직이기" 버튼은 제거됨
- 본문: <참고4> 카피를 바탕으로 절제된 문구 (공감 → 손끝·물감·빛 → 임파스토 설명 → 대상 → 클래스 → 전시 → 오시는 길)

### 전시실 `/exhibition`
- WebGPU 긴 복도(폭 4.2 · 높이 3.4 · 길이 27.6m), **왼쪽 벽**에 작품 9점(두께 있는 3D 캔버스 메시, 일반 사진 텍스처)
- 시작: 좁은 벽에서 반대편 좁은 벽을 바라봄
- 작품 클릭 → ① 가는 방향 복도 끝을 보도록 회전 → ② 이동 → ③ 작품을 보도록 회전 (다음 작품이 화면 끝에 살짝 보이게)
- "이미지로 보기" → **작가의 한마디** 카드 (사진 + 제목·연도·재료·크기 + 작가 글, `ArtistNoteViewer`)
- 9점 모두 보면 끝 벽에 **3×3 그리드** 등장 + "모아 보기" / "처음 위치로"
- PC 수동 조작: WASD·QE·드래그·휠, 이동 범위 제한 / 모바일: 탭·좌우 스와이프
- 천장 스포트 조명 9 + 그리드 조명 3 + 채움광, 바닥 반사, **SSAO**(모서리 음영 확대, 직접광에도 60% 적용)

### 클래스 `/class`
- 목록(전체/오프라인/온라인 탭) + DIY 키트 섹션
- 상세 `/class/[slug]`: 섹션/레슨, 오프라인 회차 선택(날짜·시간·장소), 함께 살 키트, **이미지형 상세페이지**
- 강의실 `/class/[slug]/learn/[lessonId]`: 플레이어 자리(영상은 3단계 Mux), 미리보기 레슨, 진도 체크
- 키트 상세 `/kits/[slug]`, 장바구니 `/cart`, 결제 완료 `/payments/success`(목업), 내 강의실 `/my`

### 수강생 갤러리 `/community`
- 인스타그램형 3열 그리드, 게시물 모달, 좋아요, **로그인한 사용자만 댓글**(본인·강사 삭제 가능)

### 로그인 `/login`
- 카카오 버튼(목업 로그인), 구글은 "준비 중", 강사 체험 계정 버튼

### 관리자 `/admin` (강사만)
- **전시 작품**: 9점의 제목·연도·재료·작가의 한마디 편집, 사진 교체(PNG/JPG → WebP, 긴 변 2048px), 캔버스 메시 비율 자동 변경 — `src/scene/artworkStore.ts` (정보 localStorage `atelier.artworks`, 사진 IndexedDB `atelier/images`)
- **조명 · 렌더**: Unity 풍 Hierarchy / 실시간 미리보기 / Inspector (반사 해상도 1/4~2x). 탭 순서 [아틀리에] [전시실]
  - Hierarchy **Main Camera**: 기본 시점(전시실 위치·Yaw·Pitch / 아틀리에 Pivot·Yaw·Pitch·Distance)·FOV, "현재 미리보기 시점을 기본으로" → `settings.camera` (처음 화면 · 처음 위치로 / 기본 시점 버튼)
  - 전시실 Hierarchy **Artworks**: 작품별 Scale(긴 변 cm) 슬라이더 → 미리보기 캔버스 즉시 갱신 (artworkStore, 바로 저장)
  - 아틀리에 **Paint Surface** (Height Scale·Gloss·AO·Self-Shadow), Render › **FPS 표시**(디버그, `render.showFps`, 멈춰 있으면 idle)
  - 조명별: 위치·회전·색·색온도·세기·범위·각도·그림자(종류·세기·Bias·Normal Bias·Near·Softness), Auto Rotate(Directional), "작품 쪽으로 조준"
  - 그림자 해상도·PCSS 샘플, 바닥 반사, **SSAO**(반경·세기·직접광 영향·샘플·Bias·블러·해상도·AO만 보기), Render(품질·MSAA·렌더 배율·와이어프레임·기즈모·노출 등), Camera
  - 저장 / 되돌리기 / 기본값
- 클래스(섹션·레슨·회차 일정 편집, 이미지 상세페이지 순서 편집), DIY 키트, 수강생 작품 선정·게시·댓글 관리, 주문 목록, 샘플 데이터 초기화

---

## 4. 기술 구성

| 요구사항 | 구현 위치 |
|---|---|
| CPU 수학 (wasm SIMD, Unity mathematics 스타일) | `wasm/math.wat` → `public/wasm/math.wasm` (wabt, `scripts/build-wasm.mjs`, predev/prebuild 자동) · 래퍼 `src/math/wasm.ts` · 테스트 `scripts/test-math.mjs` |
| GPU 수학 (.wgsl 별도) | `src/gpu/shaders/math.wgsl` |
| 듀얼 쿼터니언 (<참고_dq> `docs/UtilityCS.hlsl` 포팅) | wasm `dq_*` · WGSL `DualQuaternion`/`dq_*` · TS `math.dqScLerp`, `math.scLerpPose(posA, rotA, posB, rotB, t)`. 곱셈 규약 `dq_mul(a,b)` = a∘b (= HLSL `mul(b,a)`). 원본 대비 수정: 모든 각도에서 스크류 보간(0.9 분기 제거, 작은 회전은 순수 이동 극한), 회전각 atan2, Normalize(|real| 로 나눔 + real·dual=0). WGSL 검증: 개발 모드 콘솔 `await __atelier.dqCheck()` |
| CPU 멀티스레드 (Worker + wasm) | `src/workers/geometry.worker.ts` + `src/gpu/geometry.ts` (메시 생성, wasm 정점 일괄 변환). 프로덕션에서도 Worker 동작 확인 |
| GPU compute | Forward+ 컬링 `cull.wgsl`, SSAO `ssao.wgsl`, 반사 블러 `blur.wgsl`, 하이트맵 전처리 `preprocess.wgsl` |
| 렌더링 | `src/gpu/engine.ts` — 섀도우 → 깊이·노멀 사전 패스 → SSAO → 타일 컬링(사전 패스 깊이로 2.5D) → 반사 → 메인(MSAA HDR) → 톤매핑 |
| MSAA / 렌더 배율 / 와이어프레임 | engine.ts (설정: `src/scene/settings.ts`) |
| 좌표계 / 행렬 | 왼손 (x right, y up, z forward), 열우선, NDC z 0~1 |

### 주요 파일
```
src/scene/settings.ts      조명·그림자·반사·SSAO·렌더 설정 + 스토어 (SETTINGS_VERSION = 5, v4 저장값은 migrateV4 로 자동 변환)
src/scene/layout.ts        복도·히어로 공간 치수, 작품 배치
src/scene/artworks.ts      작품 9점 정보 (제목·크기·설명)
src/scene/heroCamera.ts    히어로 카메라 기본값·범위 (<참고1>과 동일)
src/gpu/controllers/       orbit.ts(히어로, <참고1> 조작) · tour.ts(전시실 투어)
src/components/three/      HeroView, GalleryView, ImageViewer, useSceneEngine
src/components/hero/       HeroInspector + <참고1>에서 가져온 fields.tsx / inspector.module.css
src/components/admin/      SceneInspector(조명·렌더), Course/Kit/Works 매니저
src/data/                  types.ts(3단계 DB 스키마와 1:1), seed.ts, db.ts(localStorage 목업), session.ts(목업 로그인)
scripts/                   build-wasm, test-math, make-placeholder-art(npm run art), make-sample-details(npm run samples)
```

---

## 5. 개발·검증 방법 (중요)

- 이 환경의 Chrome 창이 백그라운드로 제한되어 **스크린샷이 타임아웃**됨 (페이지 문제 아님)
- 대신 개발 모드 전용 캡처 사용:
  - 브라우저 콘솔에서 `window.__atelier` → `{ engine, controller, settingsStore }`
  - `await engine.capture()` → PNG Blob → `POST /api/dev-snapshot?name=xxx` → `.snapshots/xxx.png` 저장 (gitignore 됨, 배포 시 404)
  - 애니메이션은 `controller.update(0.05)` 를 반복 호출해 수동으로 진행
- 3D 캔버스 외 일반 페이지는 JS로 텍스트·레이아웃(가로 넘침)만 확인함 → **글꼴이 바뀐 페이지 전체 모습은 사용자가 직접 확인 필요**

---

## 6. 수정 요청 이력 (중간 점검)

1. 강의에 section/lesson 추가 → 반영
2. 히어로: 카메라 <참고1>처럼(근접 질감), "빛 움직이기" 제거, 인스펙터(Directional·Render) 추가 / 전시실: SSAO + 모서리 음영 확대 → 반영
3. 히어로: W로 다가갈 때 일찍 밀림 → 카메라 기준 충돌로 수정 / 글꼴 <참고1> 분위기 → Geist + Pretendard
4. 히어로: A·D 키가 안 먹힘 → 원인(충돌 로직이 좌우 이동까지 막음) 수정
5. 히어로: **카메라 조작만 <참고1>과 완전히 같게** → 충돌·이동 제한·보간 제거
6. 전시실: 작품 왼쪽 벽으로, 반사 고해상도(1.5x·2x) + 해상도 설정, 2D 보기 → 작가의 한마디, 조명 체크박스 표시 오류 수정, 작품 사진 교체(WebP 변환·비율), SSAO 반경 0.3 / 히어로: 반사 고해상도, 구 충돌체 + 미끄러짐 + 스프링 암, 벽 3면 + 천장 추가 
7. 관리자: 탭 순서·아틀리에 명칭, 작품 스케일을 렌더링 전시실로 이동, 기본 시점(위치·회전·FOV) 편집, 아틀리에 Paint Surface, 전시 작품 썸네일 넘침 수정, FPS 표시 / 히어로: Renderer의 Rasterize 탭 제거
8. <참고_dq> 쿼터니언·듀얼 쿼터니언을 math.wat·math.wgsl 로 포팅 
9. 카메라 보간에 ScLERP 적용: 전시실 투어(가까운 이동은 ScLERP 한 번의 곡선 — 이전/다음 작품·처음↔1번·모아보기↔8번, 먼 이동·경로가 복도 밖이면 복도 경로), 히어로 「기본 시점」 버튼 부드러운 전환(오빗 리그를 ScLERP + 스프링 암, 조작 시 그 자리에서 정지), 관리자 「기본 시점으로 이동」
10. 관리자 렌더링: Hierarchy 그룹 접기(Lights·Artworks·Settings, localStorage `atelier.admin.hierarchy`), 조명 Rail Offset(작품 중심 기준 레일 좌우 이동 + 작품 조준 유지), Main Camera 「미리보기와 연동」(직접 조작 시 기본 시점 값 갱신, 전시실은 quat_to_euler_zxy), 저장 안 된 변경 표시(● 저장·탭 점·이탈 경고, `settingsStore.dirty()`) / wasm·WGSL `quat_to_euler_zxy` 추가
11. 관리자 「조명 · 렌더」 → 「렌더링」. Hierarchy 그룹·항목과 Inspector 패널 표시 순서 바꾸기(끌어서 놓기 · ▲▼ · Alt+↑/↓, `Sortable`·`useOrder`, localStorage `atelier.admin.order.*`, 「순서 초기화」), 기본 순서 Main Camera → Settings → Lights → Artworks, 조명 Transform 패널 분리 + 「기본 위치·회전으로」, 미리보기 연동 기본 꺼짐
12. 전시실 작품 절두체 컬링: compute `shaders/objcull.wgsl`(시점 × 작품, viewProj 에서 6평면 → 경계 구 early-out + OBB) → `drawIndexedIndirect`. 시점 = 메인(사전 패스·SSAO 공용)·반사·그림자 레이어. 기기 기능 `indirect-first-instance` 필요(없으면 직접 그리기), 설정 `render.culling`(관리자 Render › Frustum Culling). GPU 패스 시간 측정 `src/gpu/profiler.ts`(timestamp-query), 개발용 `engine.benchmark(frames, culling)`. 측정 결과: 켬/끔 차이 측정 오차 이내(전체 GPU ≈3.4~4.0ms, 컬링 compute 0.002~0.005ms) (현재 상태)

---

## 7. 알려진 사항 / 남은 일

- 데이터는 모두 **브라우저 localStorage 목업** (결제·로그인·영상 없음)
- 전시 작품·클래스·키트·수강생 작품 이미지는 **임시 이미지**, 상세페이지 이미지는 "SAMPLE" 표시가 있는 생성 이미지
- 설정 v5: 저장값은 유지하고 작품 조명 위치·방향, 반사 해상도·블러, SSAO 반경만 새 기본값으로 갱신
- 설정 v6: 저장값 유지 + camera.position/yaw/pitch/distance, render.showFps 만 기본값으로 채움
- 업로드한 작품 사진은 이 브라우저 IndexedDB 에만 있음 (다른 기기·브라우저에는 안 보임 → 3단계에서 Supabase Storage)
- Safari 는 브라우저 안 WebP 인코딩이 제한적이라 JPG 로 저장될 수 있음 (관리자 화면에 안내 표시)
- 실제 기기 fps·모바일 화면은 아직 사용자 확인 전
- GitHub: `think040/page_atelier_impasto` 의 **`main`** 에 병합 완료 (작업 브랜치 `feat/phase1-client` 는 삭제됨)

---

## 8. 다음 단계 (3단계) 준비물

| 서비스 | 필요한 것 | 연결할 곳 |
|---|---|---|
| Supabase | 프로젝트 (URL, anon key, service role key) | `src/data/db.ts` 함수 시그니처 유지한 채 쿼리로 교체, `settingsStore.save()` → `site_settings` 테이블, 이미지 업로드 → Storage |
| 카카오 로그인 | 카카오 디벨로퍼스 앱 (REST 키, Client Secret, Redirect URI). 이메일 받으려면 비즈앱 전환 필요할 수 있음 | Supabase Auth Kakao provider, `src/data/session.ts` 교체, 강사 역할은 `profiles.role` |
| 구글 로그인 | 나중에 추가 (Supabase Google provider) | 로그인 버튼 활성화 |
| Mux | Access Token ID / Secret, (서명 재생 시) Signing Key | 관리자 영상 업로드, `LessonPlayer` → `@mux/mux-player-react` |
| 토스페이먼츠 | 테스트 클라이언트 키 / 시크릿 키 | `CartView` 결제위젯, 서버 라우트에서 금액 검증 후 승인 API |
| Vercel | 프로젝트 연결, 위 환경 변수 등록 | 배포 |

- 3단계 진행 방식: 단계마다 필요한 **환경 변수 이름과 설정 방법을 먼저 설명**하고 진행 (요청서 [작업 순서])
- <참고2>(`../page_lecture_site`)의 `supabase/migrations`, 결제·Mux 코드를 기반으로 이식 예정

---

## 9. 작업 규칙 (사용자 요청 방식)

- 새 요청은 대체로 **"가능 여부 알려주고 승인받고 작업 시작"** — 범위가 모호하면 먼저 확인
- 추천안은 (A, 추천)으로 표시하고, 사용자가 "승인"만 하면 추천안으로 진행
- 응답·문서는 한국어
