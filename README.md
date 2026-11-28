# 로그아웃 아틀리에 · 임파스토 화실 공방 (샘플 페이지)

홈페이지 제작 업체의 **샘플 사이트**입니다. 업체명·주소·연락처·작품은 모두 가상의 내용입니다.

| 메뉴 | 경로 | 내용 |
|---|---|---|
| 아틀리에 (소개) | `/` | 히어로 3D 감상실(Raster · Directional · 바닥 평면 반사) + 소개 글 |
| 전시실 (전시) | `/exhibition` | WebGPU 긴 복도, 작품 9점 투어, 3x3 그리드 공개, 2D 이미지 보기 |
| 클래스 (공유) | `/class` | 온·오프라인 클래스(섹션/레슨, 오프라인 회차 일정), DIY 키트, 이미지형 상세페이지 |
| 수강생 갤러리 (소통) | `/community` | 인스타그램형 그리드, 로그인한 수강생 댓글 |
| 관리자 | `/admin` | 조명·그림자·반사·렌더 인스펙터(Unity 풍) + 클래스/키트/작품/주문 관리 |

```bash
npm install
npm run dev          # http://localhost:3000  (predev 에서 .wat → .wasm 자동 빌드)
npm run build
npm run test:math    # wasm SIMD 수학 라이브러리 검증 (JS 레퍼런스와 비교)
npm run art          # 임시 작품 이미지 9장 다시 생성
npm run samples      # 샘플 상세페이지 이미지 다시 생성
```

## 진행 단계

1. **클라이언트 (완료)** — 3D 포함 모든 화면. 데이터는 `src/data/db.ts`(localStorage 목업), 로그인은 목업 세션
2. 중간 점검
3. 인증(카카오)·Supabase·Mux·토스페이먼츠 연결 — `src/data/*` 함수 시그니처를 유지한 채 교체

## 3D 구조

```
wasm/math.wat            CPU 수학 (WebAssembly SIMD f32x4) → public/wasm/math.wasm (wabt)
src/math/wasm.ts         wasm 래퍼 (float4x4 · quaternion · 배치 변환 · 절두체 컬링)
src/gpu/shaders/
  math.wgsl              GPU 수학 (float3/float4x4/quaternion 별칭과 함수)
  common.wgsl            Frame / Light / Instance 구조체, 머티리얼, BRDF
  scene.wgsl             메인·반사 패스 (Forward+ 셰이딩, PCSS 그림자, 반사 합성, 와이어프레임, 기즈모)
  cull.wgsl              Forward+ 타일 조명 컬링 (compute, 사전 패스 깊이로 2.5D 컬링)
  ssao.wgsl              SSAO (compute: 반구 샘플링 + 깊이 경계 보존 블러)
  shadow.wgsl            섀도우 깊이 패스
  blur.wgsl              반사 텍스처 가우시안 블러 (compute)
  preprocess.wgsl        히어로 하이트맵 전처리 (compute: 스무딩, 노멀, AO)
  tonemap.wgsl           ACES + sRGB, 렌더 스케일 리샘플
src/gpu/engine.ts        렌더러 (히어로/전시실 공용)
src/gpu/geometry.ts      메시 생성 — src/workers/geometry.worker.ts 에서 실행 (wasm SIMD 정점 변환)
src/gpu/controllers/     orbit(히어로) · tour(전시실 투어 + PC 수동 조작)
src/scene/settings.ts    조명·그림자·반사·렌더 설정 (관리자 인스펙터가 편집)
```

- 좌표계: 왼손 (x right, y up, z forward), 행렬 열우선, NDC z ∈ [0, 1] — Unity / Direct3D 와 같음
- 조명: **Forward+** (16px 타일, compute 컬링). MSAA 와 함께 쓰기 위해 Deferred 대신 선택
- 그림자: 조명별 **depth texture array + PCSS** (차폐물 거리에 따른 부드러운 반그림자)
- SSAO(전시실): 깊이·노멀 사전 패스 → compute AO → 블러. 반경을 크게 잡아 벽·바닥·천장 모서리 음영을 넓게, 직접광에도 일부 적용
- 히어로 카메라·인스펙터: <참고1>과 같은 조작(좌클릭 회전, 우클릭/Shift 이동, 포커스 후 휠 줌·WASD·QE)과 Directional Light / Render 탭. 인스펙터 값은 체험용(저장 안 됨)
- 반사: 바닥 평면 기준 거울 카메라로 저해상도 렌더 → compute 블러 → 프레넬·높이 감쇠로 은은하게 합성
- 렌더링: MSAA 4x, 렌더 타깃 배율(0.5–1.5), 와이어프레임(겹쳐 보기 / 선만)
- 장면이 정적이므로 카메라·설정·애니메이션이 바뀔 때만 다시 그림

## 이미지 교체

- 전시 작품: `public/art/works/work-01.webp` … `work-09.webp` 를 같은 이름으로 교체. 작품 정보(제목·크기)는 `src/scene/artworks.ts`
- 히어로 작품: `public/art/hero/color.webp`, `height.webp` (하이트맵, 같은 크기)
- 지금의 작품 9점은 히어로 원화를 자르고 색조를 바꾼 **임시 이미지**입니다

## 개발 도구

- `POST /api/dev-snapshot?name=x` — 개발 모드 전용. 엔진 `capture()` 결과를 `.snapshots/x.png` 로 저장 (배포 시 404)
- 개발 모드에서 `window.__atelier` 로 엔진·컨트롤러·설정 스토어 접근

## 홍보 원고

공방 소개 원고(임파스토 기법, 전체·축약·공감 버전)는 [`docs/00-copy-index.md`](docs/00-copy-index.md) 에 정리되어 있습니다.
