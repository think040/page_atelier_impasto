# 로그아웃 아틀리에 — 진행 상황 (이어서 작업하기용)

> 마지막 정리: 2026-11-29
> 원본 요청서: `D:\WebProgramming\AI_hompage_data\Prompt\page_atelier_impasto.txt`
> 참고 프로젝트: <참고1> `../page_wgpu_hmap` · <참고2> `../page_lecture_site` · <참고4> GitHub `think040/page_atelier_impasto` (카피 문서만) · <참고_dq> `docs/UtilityCS.hlsl` (사용자가 만든 쿼터니언·듀얼 쿼터니언 HLSL)

---

## 0. 다음에 시작할 때 먼저 볼 것

- **Git 상태**: 모든 작업이 **`main` 에 병합·push 완료** (작업 브랜치 `feature/dq-camera-culling` 은 로컬·원격 모두 삭제됨, 브랜치는 `main` 하나)
- 커밋하지 않은 변경 없음
- 개발 서버: 사용자가 **포트 3000** 에서 직접 띄워 둔 경우가 많음. 그 서버가 켜져 있으면 `npm run dev -- --port 3210` 은 "Another next dev server" 로 실패 → 3000 을 그대로 사용 (사용자 브라우저 저장소이므로 **저장하지 말고, 테스트 후 되돌리기**)
- 작업 규칙: 새 요청은 **가능 여부 + 추천안(A, 추천) 제시 → "승인" 후 진행** (9장)

---

## 1. 한눈에 보기

| 단계 | 상태 |
|---|---|
| 1단계 · 클라이언트 (3D 포함) | ✅ 완료 + 수정 요청 반영 완료 |
| 2단계 · 중간 점검 | 🔄 진행 중 (사용자 피드백 반영 반복, 이력 13건) |
| 3단계 · 인증 / Supabase / Mux / 토스 | ⏳ 시작 전 |

- 샘플 사이트(실존 업체 아님). 업체명 **로그아웃 아틀리에**, 작가명 "한결"(가상)
- 실행: `npm run dev` · 빌드: `npm run build` · 수학 테스트: `npm run test:math`
- 마지막 확인: `tsc` 통과, `next build` 통과, wasm 수학 테스트 **56/56** 통과, WGSL 듀얼 쿼터니언 GPU 검사 통과

---

## 2. 확정된 결정 사항 (사용자 승인)

| 항목 | 결정 |
|---|---|
| 페이지 이름 | 소개=**아틀리에** `/` · 전시=**전시실** `/exhibition` · 공유=**클래스** `/class` · 소통=**수강생 갤러리** `/community` |
| 전시 작품 이미지 | 히어로 원화를 잘라 색조를 바꾼 **임시 이미지 9장**. 관리자 「전시 작품」에서 교체 가능 |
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

---

## 3. 구현된 기능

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
- "이미지로 보기" → **작가의 한마디** 카드 (`ArtistNoteViewer`)
- 9점 모두 보면 끝 벽에 **3×3 그리드** 등장(그리드 조명 3개도 이때 켜짐) + "모아 보기" / "처음 위치로"
- PC 수동 조작: WASD·QE·드래그·휠 / 모바일: 탭·좌우 스와이프
- 스포트 조명 **12개**(작품 9 + 그리드 3, 그리드 것은 공개 후에만) + 채움광, 바닥 반사, **SSAO**
- **작품 절두체 컬링**(설정에서 끄기 가능), FPS 표시(관리자에서 켬, 상단 가운데)

### 클래스 `/class`
- 목록(전체/오프라인/온라인) + DIY 키트, 상세(섹션/레슨, 회차 선택, 이미지형 상세페이지), 강의실(플레이어 자리), 키트 상세, 장바구니, 결제 완료(목업), 내 강의실

### 수강생 갤러리 `/community`
- 인스타그램형 3열 그리드, 게시물 모달, 좋아요, **로그인한 사용자만 댓글**

### 로그인 `/login`
- 카카오 버튼(목업), 구글 "준비 중", 강사 체험 계정 버튼

### 관리자 `/admin` (강사만)
- **전시 작품**: 9점의 제목·연도·재료·작가의 한마디, 사진 교체(PNG/JPG → WebP, 긴 변 2048px), 크기·비율 표시 — `src/scene/artworkStore.ts` (정보 localStorage `atelier.artworks`, 사진 IndexedDB `atelier/images`)
- **렌더링** (구 "조명 · 렌더"): Unity 풍 Hierarchy / 실시간 미리보기 / Inspector. 탭 [아틀리에] [전시실] (변경 있으면 탭에 노란 점)
  - **Hierarchy**: 기본 순서 **Main Camera → Settings → Lights → Artworks**. 그룹 접기(localStorage `atelier.admin.hierarchy`), 그룹·항목 순서 바꾸기(끌어서 놓기 · ▲▼ · Alt+↑/↓), 「순서 초기화」 (localStorage `atelier.admin.order.*`)
  - **Inspector 패널 순서**도 같은 방식으로 바꾸기 (조명 Transform·Light·Shadows / 그림자·반사·렌더 / Main Camera·Controls)
  - **Main Camera**: 기본 시점(전시실 위치·Yaw·Pitch / 아틀리에 Pivot·Yaw·Pitch·Distance)·FOV, 「현재 미리보기 시점을 기본으로」, 「기본 시점으로 이동」(ScLERP), **「미리보기와 연동」**(기본 꺼짐 — 켜면 직접 조작 시 값이 따라 바뀜, 전시실 회전은 `quat_to_euler_zxy`, 자동 투어 이동은 제외)
  - **조명**: 머리 패널(이름·켜기·Type) + **Transform**(Rail Offset — 작품 중심 기준 레일 좌우 이동, 「작품 조준 유지」, Position, Rotation, Auto Rotate, 「작품 쪽으로 조준」, **「기본 위치·회전으로」**) + Light + Shadows
  - **Artworks**: 작품별 Scale(긴 변 cm), 「이 작품 앞으로」
  - **그림자·반사·렌더**: 그림자 해상도·PCSS, Planar Reflection(해상도 1/4~2x), SSAO, Render(품질·MSAA·렌더 배율·와이어프레임·기즈모·**FPS 표시**·노출 등, 전시실은 **Frustum Culling** 토글), 아틀리에는 **Paint Surface**
  - 미리보기 통계: fps · 해상도 · 조명/그림자 · 타일 · 지오메트리 · **컬링(보이는 작품 n/그릴 수 있는 수 · 반사 · 그림자 n/조명×작품)** · **GPU ms**
  - 저장 / 되돌리기 / 기본값, **저장 안 된 변경 표시**(「● 저장」·「저장 안 됨」·탭 점) + 페이지 이탈 경고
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
| 렌더링 순서 | `src/gpu/engine.ts` — (전시실) 작품 컬링 → 섀도우 → 깊이·노멀 사전 패스 → SSAO → 타일 컬링 → 반사 → 메인(MSAA HDR) → 톤매핑 |
| 작품 컬링 | 시점 × 작품 스레드, viewProj 에서 6평면(WebGPU 깊이 [0,1]) → 경계 구 early-out + OBB → 간접 그리기 인자. 시점 = 0 메인(사전 패스 공용) · 1 반사 · 2+L 그림자 레이어. 기기 기능 `indirect-first-instance` 필요(없으면 직접 그리기). 설정 `render.culling` |
| GPU 시간 측정 | `src/gpu/profiler.ts` (timestamp-query, 패스별 ms), 개발용 `engine.benchmark(frames, culling?)` |
| 좌표계 / 행렬 | 왼손 (x right, y up, z forward), 열우선, NDC z 0~1 |

### 주요 파일
```
src/scene/settings.ts       설정 + 스토어 (SETTINGS_VERSION = 6, v4/v5 자동 변환, dirty() 저장 안 된 변경)
src/scene/layout.ts         복도·히어로 치수, 작품 배치 (CANVAS 두께 등)
src/scene/artworks.ts       작품 9점 기본 정보 · artworkStore.ts(관리자 수정분) · useArtworks.ts
src/scene/heroCamera.ts     히어로 카메라 기본값·범위·충돌체, heroPose()
src/scene/useSiteSettings.ts 설정 구독 훅
src/gpu/engine.ts           렌더러 (컬링·프로파일러 포함)
src/gpu/profiler.ts         GPU 패스 시간
src/gpu/controllers/        orbit.ts(히어로, ScLERP 기본 시점 전환) · tour.ts(전시실 투어, planPath)
src/gpu/shaders/            math · common · scene · shadow · cull · objcull · ssao · blur · preprocess · tonemap
src/math/                   wasm.ts(래퍼) · types.ts(dualquaternion, screw) · dqGpuCheck.ts(개발용)
src/components/three/       HeroView, GalleryView, ArtistNoteViewer, FpsBadge, useSceneEngine
src/components/hero/        HeroInspector (<참고1> 형식)
src/components/admin/       SceneInspector(렌더링), Sortable + useOrder(순서 바꾸기), ArtworkManager(전시 작품), fields, 기타 매니저
src/data/                   types.ts, seed.ts, db.ts(localStorage 목업), session.ts(목업 로그인)
scripts/                    build-wasm, test-math, make-placeholder-art, make-sample-details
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

---

## 7. 알려진 사항 / 남은 일

- 데이터는 모두 **브라우저 localStorage 목업** (결제·로그인·영상 없음)
- 이미지 대부분 **임시 이미지** (상세페이지는 "SAMPLE" 표시 생성 이미지)
- 설정 버전: v5(조명 위치·반사·SSAO 반경 갱신) → v6(camera.position/yaw/pitch/distance, render.showFps 추가). `render.culling` 은 버전 올리지 않고 "없으면 켬"으로 처리
- 업로드한 작품 사진은 이 브라우저 IndexedDB 에만 있음 → 3단계에서 Supabase Storage
- Safari 는 WebP 인코딩 제한 → JPG 로 저장될 수 있음 (안내 표시)
- **성능 측정 결과**(이 PC, 전시실, 120프레임 평균): GPU 패스 합 약 3.4~4.0ms — 메인 1.7~2.3 · 반사 약 1.1 · SSAO 0.33~0.43 · 반사 블러 0.31 · 그림자 12장 0.44(평소엔 변경 시에만). 컬링 켬/끔 차이는 측정 오차 이내, 컬링 compute 0.002~0.005ms. 속도 개선이 목표라면 메인·반사 패스가 대상
- 확인 못 한 것: 작품 5번 앞에서 반사 패스가 0ms 로 측정된 이유, 실제 마우스 드래그로 카메라 연동(키보드로만 확인), 터치 기기에서 순서 끌기, beforeunload 확인창 실제 표시, 실제 기기 fps·모바일 화면
- 보류된 선택지: 관리자 Artworks 순서 = **실제 전시 순서** 변경(B안), 히어로 방문자 버튼 「조명 · 렌더 설정」 명칭 변경
- GitHub: `think040/page_atelier_impasto` — **`main`** 에 전부 병합됨 (작업 브랜치 `feature/dq-camera-culling` 은 삭제됨)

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
- 성능 관련 요청은 **적용 전 효과 분석**을 먼저, 적용 후 **실측 숫자 그대로** 보고
- 커밋·푸시는 요청할 때만. `main` 에 있으면 브랜치를 만들어 올리고, 병합·브랜치 삭제는 사용자 요청 시
- 응답·문서는 한국어
