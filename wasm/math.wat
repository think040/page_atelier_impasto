;; ─────────────────────────────────────────────────────────────────────────────
;;  atelier math — CPU 수학 라이브러리 (WebAssembly SIMD, f32x4)
;;
;;  Unity.Mathematics 규약을 따른다.
;;   · 좌표계 : 왼손 좌표계  x = right, y = up, z = forward   (Unity / Direct3D)
;;   · 행렬   : 열우선(column-major).  m[col*4 + row],  clip = M * v
;;   · 쿼터니언: (x, y, z, w)
;;   · 투영   : NDC z ∈ [0, 1]  (WebGPU / D3D)
;;
;;  모든 인자는 선형 메모리의 바이트 오프셋(포인터)이다.
;;   float3 = 12B(읽기 시 16B 를 로드하므로 뒤에 4B 여유 필요), float4 / quaternion = 16B,
;;   float4x4 = 64B. out 은 입력과 같은 주소여도 안전하다(입력을 먼저 레지스터에 읽는다).
;;
;;  내부 스크래치: 3072~3135 (dq_sclerp 가 사용) — JS 쪽 인자 슬롯과 겹치지 않게 둔다.
;;
;;  초월함수(sin/cos/acos/tan/atan2)는 wasm 에 명령이 없으므로 JS Math 를 import 한다.
;;  빌드: node scripts/build-wasm.mjs  (wabt wat2wasm, SIMD 활성)
;; ─────────────────────────────────────────────────────────────────────────────
(module
  (import "env" "sin" (func $sin (param f32) (result f32)))
  (import "env" "cos" (func $cos (param f32) (result f32)))
  (import "env" "acos" (func $acos (param f32) (result f32)))
  (import "env" "tan" (func $tan (param f32) (result f32)))
  (import "env" "atan2" (func $atan2 (param f32) (param f32) (result f32)))

  ;; 64 페이지(4MB) 시작, 최대 1024 페이지(64MB). JS 쪽에서 grow 한다.
  (memory (export "memory") 64 1024)

  ;; ── 내부 헬퍼 ────────────────────────────────────────────────────────────

  ;; c0*v.x + c1*v.y + c2*v.z + c3*v.w   (열우선 행렬 × 벡터)
  (func $lin (param $c0 v128) (param $c1 v128) (param $c2 v128) (param $c3 v128) (param $v v128) (result v128)
    (f32x4.add
      (f32x4.add
        (f32x4.mul (local.get $c0) (i8x16.shuffle 0 1 2 3 0 1 2 3 0 1 2 3 0 1 2 3 (local.get $v) (local.get $v)))
        (f32x4.mul (local.get $c1) (i8x16.shuffle 4 5 6 7 4 5 6 7 4 5 6 7 4 5 6 7 (local.get $v) (local.get $v))))
      (f32x4.add
        (f32x4.mul (local.get $c2) (i8x16.shuffle 8 9 10 11 8 9 10 11 8 9 10 11 8 9 10 11 (local.get $v) (local.get $v)))
        (f32x4.mul (local.get $c3) (i8x16.shuffle 12 13 14 15 12 13 14 15 12 13 14 15 12 13 14 15 (local.get $v) (local.get $v))))))

  ;; x*x + y*y + z*z (w 무시)
  (func $dot3v (param $a v128) (param $b v128) (result f32)
    (local $m v128)
    (local.set $m (f32x4.mul (local.get $a) (local.get $b)))
    (f32.add
      (f32.add (f32x4.extract_lane 0 (local.get $m)) (f32x4.extract_lane 1 (local.get $m)))
      (f32x4.extract_lane 2 (local.get $m))))

  ;; 4 성분 내적
  (func $dot4v (param $a v128) (param $b v128) (result f32)
    (local $m v128)
    (local.set $m (f32x4.mul (local.get $a) (local.get $b)))
    (f32.add
      (f32.add (f32x4.extract_lane 0 (local.get $m)) (f32x4.extract_lane 1 (local.get $m)))
      (f32.add (f32x4.extract_lane 2 (local.get $m)) (f32x4.extract_lane 3 (local.get $m)))))

  ;; cross(a, b) — w = 0
  (func $cross3v (param $a v128) (param $b v128) (result v128)
    ;; a.yzx * b.zxy - a.zxy * b.yzx
    (f32x4.replace_lane 3
      (f32x4.sub
        (f32x4.mul
          (i8x16.shuffle 4 5 6 7 8 9 10 11 0 1 2 3 12 13 14 15 (local.get $a) (local.get $a))
          (i8x16.shuffle 8 9 10 11 0 1 2 3 4 5 6 7 12 13 14 15 (local.get $b) (local.get $b)))
        (f32x4.mul
          (i8x16.shuffle 8 9 10 11 0 1 2 3 4 5 6 7 12 13 14 15 (local.get $a) (local.get $a))
          (i8x16.shuffle 4 5 6 7 8 9 10 11 0 1 2 3 12 13 14 15 (local.get $b) (local.get $b))))
      (f32.const 0)))

  ;; normalize(xyz) — w = 0. 길이 0 이면 0 벡터
  (func $normalize3v (param $a v128) (result v128)
    (local $len f32)
    (local.set $len (f32.sqrt (call $dot3v (local.get $a) (local.get $a))))
    (if (result v128) (f32.gt (local.get $len) (f32.const 1e-20))
      (then
        (f32x4.replace_lane 3
          (f32x4.div (local.get $a) (f32x4.splat (local.get $len)))
          (f32.const 0)))
      (else (v128.const f32x4 0 0 0 0))))

  ;; float3 로드 (w = 0)
  (func $load3 (param $p i32) (result v128)
    (f32x4.replace_lane 3 (v128.load (local.get $p)) (f32.const 0)))

  ;; float3 저장 (3 성분만 쓴다)
  (func $store3 (param $p i32) (param $v v128)
    (f32.store (local.get $p) (f32x4.extract_lane 0 (local.get $v)))
    (f32.store offset=4 (local.get $p) (f32x4.extract_lane 1 (local.get $v)))
    (f32.store offset=8 (local.get $p) (f32x4.extract_lane 2 (local.get $v))))

  ;; 쿼터니언 곱 a*b (b 를 먼저 적용한 뒤 a)
  (func $qmulv (param $a v128) (param $b v128) (result v128)
    (local $sign v128)
    (local.set $sign (v128.const f32x4 1 1 1 -1))
    (f32x4.sub
      (f32x4.add
        (f32x4.add
          ;; a.wwww * b.xyzw
          (f32x4.mul
            (i8x16.shuffle 12 13 14 15 12 13 14 15 12 13 14 15 12 13 14 15 (local.get $a) (local.get $a))
            (local.get $b))
          ;; a.xyzx * b.wwwx * (1,1,1,-1)
          (f32x4.mul
            (f32x4.mul
              (i8x16.shuffle 0 1 2 3 4 5 6 7 8 9 10 11 0 1 2 3 (local.get $a) (local.get $a))
              (i8x16.shuffle 12 13 14 15 12 13 14 15 12 13 14 15 0 1 2 3 (local.get $b) (local.get $b)))
            (local.get $sign)))
        ;; a.yzxy * b.zxyy * (1,1,1,-1)
        (f32x4.mul
          (f32x4.mul
            (i8x16.shuffle 4 5 6 7 8 9 10 11 0 1 2 3 4 5 6 7 (local.get $a) (local.get $a))
            (i8x16.shuffle 8 9 10 11 0 1 2 3 4 5 6 7 4 5 6 7 (local.get $b) (local.get $b)))
          (local.get $sign)))
      ;; a.zxyz * b.yzxz
      (f32x4.mul
        (i8x16.shuffle 8 9 10 11 0 1 2 3 4 5 6 7 8 9 10 11 (local.get $a) (local.get $a))
        (i8x16.shuffle 4 5 6 7 8 9 10 11 0 1 2 3 8 9 10 11 (local.get $b) (local.get $b)))))

  ;; q 로 v 회전: t = 2 cross(q.xyz, v);  v' = v + w t + cross(q.xyz, t)
  (func $qrotv (param $q v128) (param $v v128) (result v128)
    (local $u v128) (local $t v128)
    (local.set $u (f32x4.replace_lane 3 (local.get $q) (f32.const 0)))
    (local.set $t (f32x4.mul (call $cross3v (local.get $u) (local.get $v)) (f32x4.splat (f32.const 2))))
    (f32x4.add
      (f32x4.add (local.get $v)
        (f32x4.mul (local.get $t) (f32x4.splat (f32x4.extract_lane 3 (local.get $q)))))
      (call $cross3v (local.get $u) (local.get $t))))

  ;; 정규 직교 3x3(열 c0,c1,c2) → 쿼터니언 (Shepperd)
  (func $quatFromBasis (param $c0 v128) (param $c1 v128) (param $c2 v128) (result v128)
    (local $m00 f32) (local $m11 f32) (local $m22 f32)
    (local $m01 f32) (local $m02 f32) (local $m10 f32) (local $m12 f32) (local $m20 f32) (local $m21 f32)
    (local $tr f32) (local $s f32)
    ;; mRC = 행 R, 열 C
    (local.set $m00 (f32x4.extract_lane 0 (local.get $c0)))
    (local.set $m10 (f32x4.extract_lane 1 (local.get $c0)))
    (local.set $m20 (f32x4.extract_lane 2 (local.get $c0)))
    (local.set $m01 (f32x4.extract_lane 0 (local.get $c1)))
    (local.set $m11 (f32x4.extract_lane 1 (local.get $c1)))
    (local.set $m21 (f32x4.extract_lane 2 (local.get $c1)))
    (local.set $m02 (f32x4.extract_lane 0 (local.get $c2)))
    (local.set $m12 (f32x4.extract_lane 1 (local.get $c2)))
    (local.set $m22 (f32x4.extract_lane 2 (local.get $c2)))
    (local.set $tr (f32.add (f32.add (local.get $m00) (local.get $m11)) (local.get $m22)))
    (if (result v128) (f32.gt (local.get $tr) (f32.const 0))
      (then
        (local.set $s (f32.div (f32.const 0.5) (f32.sqrt (f32.add (local.get $tr) (f32.const 1)))))
        (f32x4.replace_lane 3
          (f32x4.replace_lane 2
            (f32x4.replace_lane 1
              (f32x4.splat (f32.mul (f32.sub (local.get $m21) (local.get $m12)) (local.get $s)))
              (f32.mul (f32.sub (local.get $m02) (local.get $m20)) (local.get $s)))
            (f32.mul (f32.sub (local.get $m10) (local.get $m01)) (local.get $s)))
          (f32.div (f32.const 0.25) (local.get $s))))
      (else
        (if (result v128)
          (i32.and (f32.gt (local.get $m00) (local.get $m11)) (f32.gt (local.get $m00) (local.get $m22)))
          (then
            (local.set $s (f32.mul (f32.const 2)
              (f32.sqrt (f32.sub (f32.sub (f32.add (f32.const 1) (local.get $m00)) (local.get $m11)) (local.get $m22)))))
            (f32x4.replace_lane 3
              (f32x4.replace_lane 2
                (f32x4.replace_lane 1
                  (f32x4.splat (f32.mul (f32.const 0.25) (local.get $s)))
                  (f32.div (f32.add (local.get $m01) (local.get $m10)) (local.get $s)))
                (f32.div (f32.add (local.get $m02) (local.get $m20)) (local.get $s)))
              (f32.div (f32.sub (local.get $m21) (local.get $m12)) (local.get $s))))
          (else
            (if (result v128) (f32.gt (local.get $m11) (local.get $m22))
              (then
                (local.set $s (f32.mul (f32.const 2)
                  (f32.sqrt (f32.sub (f32.sub (f32.add (f32.const 1) (local.get $m11)) (local.get $m00)) (local.get $m22)))))
                (f32x4.replace_lane 3
                  (f32x4.replace_lane 2
                    (f32x4.replace_lane 1
                      (f32x4.splat (f32.div (f32.add (local.get $m01) (local.get $m10)) (local.get $s)))
                      (f32.mul (f32.const 0.25) (local.get $s)))
                    (f32.div (f32.add (local.get $m12) (local.get $m21)) (local.get $s)))
                  (f32.div (f32.sub (local.get $m02) (local.get $m20)) (local.get $s))))
              (else
                (local.set $s (f32.mul (f32.const 2)
                  (f32.sqrt (f32.sub (f32.sub (f32.add (f32.const 1) (local.get $m22)) (local.get $m00)) (local.get $m11)))))
                (f32x4.replace_lane 3
                  (f32x4.replace_lane 2
                    (f32x4.replace_lane 1
                      (f32x4.splat (f32.div (f32.add (local.get $m02) (local.get $m20)) (local.get $s)))
                      (f32.div (f32.add (local.get $m12) (local.get $m21)) (local.get $s)))
                    (f32.mul (f32.const 0.25) (local.get $s)))
                  (f32.div (f32.sub (local.get $m10) (local.get $m01)) (local.get $s))))))))))

  ;; Unity quaternion.LookRotation(forward, up)
  (func $lookRotv (param $f v128) (param $up v128) (result v128)
    (local $z v128) (local $x v128) (local $y v128)
    (local.set $z (call $normalize3v (local.get $f)))
    (local.set $x (call $normalize3v (call $cross3v (local.get $up) (local.get $z))))
    (local.set $y (call $cross3v (local.get $z) (local.get $x)))
    (call $quatFromBasis (local.get $x) (local.get $y) (local.get $z)))

  ;; 쿼터니언 → 회전 행렬의 세 열 (out 에 c0, c1, c2 를 16B 간격으로 저장, w=0)
  (func $quatToCols (param $out i32) (param $q v128)
    (local $x f32) (local $y f32) (local $z f32) (local $w f32)
    (local $xx f32) (local $yy f32) (local $zz f32)
    (local $xy f32) (local $xz f32) (local $yz f32) (local $wx f32) (local $wy f32) (local $wz f32)
    (local.set $x (f32x4.extract_lane 0 (local.get $q)))
    (local.set $y (f32x4.extract_lane 1 (local.get $q)))
    (local.set $z (f32x4.extract_lane 2 (local.get $q)))
    (local.set $w (f32x4.extract_lane 3 (local.get $q)))
    (local.set $xx (f32.mul (local.get $x) (local.get $x)))
    (local.set $yy (f32.mul (local.get $y) (local.get $y)))
    (local.set $zz (f32.mul (local.get $z) (local.get $z)))
    (local.set $xy (f32.mul (local.get $x) (local.get $y)))
    (local.set $xz (f32.mul (local.get $x) (local.get $z)))
    (local.set $yz (f32.mul (local.get $y) (local.get $z)))
    (local.set $wx (f32.mul (local.get $w) (local.get $x)))
    (local.set $wy (f32.mul (local.get $w) (local.get $y)))
    (local.set $wz (f32.mul (local.get $w) (local.get $z)))
    ;; c0
    (f32.store (local.get $out) (f32.sub (f32.const 1) (f32.mul (f32.const 2) (f32.add (local.get $yy) (local.get $zz)))))
    (f32.store offset=4 (local.get $out) (f32.mul (f32.const 2) (f32.add (local.get $xy) (local.get $wz))))
    (f32.store offset=8 (local.get $out) (f32.mul (f32.const 2) (f32.sub (local.get $xz) (local.get $wy))))
    (f32.store offset=12 (local.get $out) (f32.const 0))
    ;; c1
    (f32.store offset=16 (local.get $out) (f32.mul (f32.const 2) (f32.sub (local.get $xy) (local.get $wz))))
    (f32.store offset=20 (local.get $out) (f32.sub (f32.const 1) (f32.mul (f32.const 2) (f32.add (local.get $xx) (local.get $zz)))))
    (f32.store offset=24 (local.get $out) (f32.mul (f32.const 2) (f32.add (local.get $yz) (local.get $wx))))
    (f32.store offset=28 (local.get $out) (f32.const 0))
    ;; c2
    (f32.store offset=32 (local.get $out) (f32.mul (f32.const 2) (f32.add (local.get $xz) (local.get $wy))))
    (f32.store offset=36 (local.get $out) (f32.mul (f32.const 2) (f32.sub (local.get $yz) (local.get $wx))))
    (f32.store offset=40 (local.get $out) (f32.sub (f32.const 1) (f32.mul (f32.const 2) (f32.add (local.get $xx) (local.get $yy)))))
    (f32.store offset=44 (local.get $out) (f32.const 0)))

  ;; ── float4x4 ─────────────────────────────────────────────────────────────

  ;; out = a * b
  (func (export "f44_mul") (param $out i32) (param $a i32) (param $b i32)
    (local $c0 v128) (local $c1 v128) (local $c2 v128) (local $c3 v128)
    (local $r0 v128) (local $r1 v128) (local $r2 v128) (local $r3 v128)
    (local.set $c0 (v128.load (local.get $a)))
    (local.set $c1 (v128.load offset=16 (local.get $a)))
    (local.set $c2 (v128.load offset=32 (local.get $a)))
    (local.set $c3 (v128.load offset=48 (local.get $a)))
    (local.set $r0 (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (v128.load (local.get $b))))
    (local.set $r1 (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (v128.load offset=16 (local.get $b))))
    (local.set $r2 (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (v128.load offset=32 (local.get $b))))
    (local.set $r3 (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (v128.load offset=48 (local.get $b))))
    (v128.store (local.get $out) (local.get $r0))
    (v128.store offset=16 (local.get $out) (local.get $r1))
    (v128.store offset=32 (local.get $out) (local.get $r2))
    (v128.store offset=48 (local.get $out) (local.get $r3)))

  ;; out = m * v  (float4)
  (func (export "f44_mul_f4") (param $out i32) (param $m i32) (param $v i32)
    (v128.store (local.get $out)
      (call $lin
        (v128.load (local.get $m)) (v128.load offset=16 (local.get $m))
        (v128.load offset=32 (local.get $m)) (v128.load offset=48 (local.get $m))
        (v128.load (local.get $v)))))

  ;; out = (A * B0, A * B1, ...)  — count 개의 행렬을 한 번에 곱한다 (인스턴스/조명 배치용)
  (func (export "f44_mul_batch") (param $out i32) (param $a i32) (param $b i32) (param $count i32)
    (local $c0 v128) (local $c1 v128) (local $c2 v128) (local $c3 v128)
    (local $i i32) (local $o i32) (local $s i32)
    (local.set $c0 (v128.load (local.get $a)))
    (local.set $c1 (v128.load offset=16 (local.get $a)))
    (local.set $c2 (v128.load offset=32 (local.get $a)))
    (local.set $c3 (v128.load offset=48 (local.get $a)))
    (block $done
      (loop $L
        (br_if $done (i32.ge_u (local.get $i) (local.get $count)))
        (local.set $s (i32.add (local.get $b) (i32.shl (local.get $i) (i32.const 6))))
        (local.set $o (i32.add (local.get $out) (i32.shl (local.get $i) (i32.const 6))))
        (v128.store (local.get $o) (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (v128.load (local.get $s))))
        (v128.store offset=16 (local.get $o) (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (v128.load offset=16 (local.get $s))))
        (v128.store offset=32 (local.get $o) (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (v128.load offset=32 (local.get $s))))
        (v128.store offset=48 (local.get $o) (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (v128.load offset=48 (local.get $s))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $L))))

  ;; 전치 (SIMD shuffle)
  (func (export "f44_transpose") (param $out i32) (param $m i32)
    (local $c0 v128) (local $c1 v128) (local $c2 v128) (local $c3 v128)
    (local $t0 v128) (local $t1 v128) (local $t2 v128) (local $t3 v128)
    (local.set $c0 (v128.load (local.get $m)))
    (local.set $c1 (v128.load offset=16 (local.get $m)))
    (local.set $c2 (v128.load offset=32 (local.get $m)))
    (local.set $c3 (v128.load offset=48 (local.get $m)))
    (local.set $t0 (i8x16.shuffle 0 1 2 3 16 17 18 19 4 5 6 7 20 21 22 23 (local.get $c0) (local.get $c1)))
    (local.set $t1 (i8x16.shuffle 0 1 2 3 16 17 18 19 4 5 6 7 20 21 22 23 (local.get $c2) (local.get $c3)))
    (local.set $t2 (i8x16.shuffle 8 9 10 11 24 25 26 27 12 13 14 15 28 29 30 31 (local.get $c0) (local.get $c1)))
    (local.set $t3 (i8x16.shuffle 8 9 10 11 24 25 26 27 12 13 14 15 28 29 30 31 (local.get $c2) (local.get $c3)))
    (v128.store (local.get $out) (i8x16.shuffle 0 1 2 3 4 5 6 7 16 17 18 19 20 21 22 23 (local.get $t0) (local.get $t1)))
    (v128.store offset=16 (local.get $out) (i8x16.shuffle 8 9 10 11 12 13 14 15 24 25 26 27 28 29 30 31 (local.get $t0) (local.get $t1)))
    (v128.store offset=32 (local.get $out) (i8x16.shuffle 0 1 2 3 4 5 6 7 16 17 18 19 20 21 22 23 (local.get $t2) (local.get $t3)))
    (v128.store offset=48 (local.get $out) (i8x16.shuffle 8 9 10 11 12 13 14 15 24 25 26 27 28 29 30 31 (local.get $t2) (local.get $t3))))

  ;; 일반 역행렬 (여인수 전개). 반환값 = 행렬식. 특이행렬이면 out 을 건드리지 않고 0 반환
  (func (export "f44_inverse") (param $out i32) (param $m i32) (result f32)
    (local $a00 f32) (local $a01 f32) (local $a02 f32) (local $a03 f32)
    (local $a10 f32) (local $a11 f32) (local $a12 f32) (local $a13 f32)
    (local $a20 f32) (local $a21 f32) (local $a22 f32) (local $a23 f32)
    (local $a30 f32) (local $a31 f32) (local $a32 f32) (local $a33 f32)
    (local $b00 f32) (local $b01 f32) (local $b02 f32) (local $b03 f32) (local $b04 f32) (local $b05 f32)
    (local $b06 f32) (local $b07 f32) (local $b08 f32) (local $b09 f32) (local $b10 f32) (local $b11 f32)
    (local $det f32) (local $inv f32)
    ;; aCR : 열 C, 행 R (메모리 순서 그대로)
    (local.set $a00 (f32.load (local.get $m)))
    (local.set $a01 (f32.load offset=4 (local.get $m)))
    (local.set $a02 (f32.load offset=8 (local.get $m)))
    (local.set $a03 (f32.load offset=12 (local.get $m)))
    (local.set $a10 (f32.load offset=16 (local.get $m)))
    (local.set $a11 (f32.load offset=20 (local.get $m)))
    (local.set $a12 (f32.load offset=24 (local.get $m)))
    (local.set $a13 (f32.load offset=28 (local.get $m)))
    (local.set $a20 (f32.load offset=32 (local.get $m)))
    (local.set $a21 (f32.load offset=36 (local.get $m)))
    (local.set $a22 (f32.load offset=40 (local.get $m)))
    (local.set $a23 (f32.load offset=44 (local.get $m)))
    (local.set $a30 (f32.load offset=48 (local.get $m)))
    (local.set $a31 (f32.load offset=52 (local.get $m)))
    (local.set $a32 (f32.load offset=56 (local.get $m)))
    (local.set $a33 (f32.load offset=60 (local.get $m)))
    (local.set $b00 (f32.sub (f32.mul (local.get $a00) (local.get $a11)) (f32.mul (local.get $a01) (local.get $a10))))
    (local.set $b01 (f32.sub (f32.mul (local.get $a00) (local.get $a12)) (f32.mul (local.get $a02) (local.get $a10))))
    (local.set $b02 (f32.sub (f32.mul (local.get $a00) (local.get $a13)) (f32.mul (local.get $a03) (local.get $a10))))
    (local.set $b03 (f32.sub (f32.mul (local.get $a01) (local.get $a12)) (f32.mul (local.get $a02) (local.get $a11))))
    (local.set $b04 (f32.sub (f32.mul (local.get $a01) (local.get $a13)) (f32.mul (local.get $a03) (local.get $a11))))
    (local.set $b05 (f32.sub (f32.mul (local.get $a02) (local.get $a13)) (f32.mul (local.get $a03) (local.get $a12))))
    (local.set $b06 (f32.sub (f32.mul (local.get $a20) (local.get $a31)) (f32.mul (local.get $a21) (local.get $a30))))
    (local.set $b07 (f32.sub (f32.mul (local.get $a20) (local.get $a32)) (f32.mul (local.get $a22) (local.get $a30))))
    (local.set $b08 (f32.sub (f32.mul (local.get $a20) (local.get $a33)) (f32.mul (local.get $a23) (local.get $a30))))
    (local.set $b09 (f32.sub (f32.mul (local.get $a21) (local.get $a32)) (f32.mul (local.get $a22) (local.get $a31))))
    (local.set $b10 (f32.sub (f32.mul (local.get $a21) (local.get $a33)) (f32.mul (local.get $a23) (local.get $a31))))
    (local.set $b11 (f32.sub (f32.mul (local.get $a22) (local.get $a33)) (f32.mul (local.get $a23) (local.get $a32))))
    (local.set $det
      (f32.add
        (f32.add
          (f32.add
            (f32.sub (f32.mul (local.get $b00) (local.get $b11)) (f32.mul (local.get $b01) (local.get $b10)))
            (f32.mul (local.get $b02) (local.get $b09)))
          (f32.sub (f32.mul (local.get $b03) (local.get $b08)) (f32.mul (local.get $b04) (local.get $b07))))
        (f32.mul (local.get $b05) (local.get $b06))))
    (if (f32.eq (local.get $det) (f32.const 0)) (then (return (f32.const 0))))
    (local.set $inv (f32.div (f32.const 1) (local.get $det)))
    (f32.store (local.get $out) (f32.mul (local.get $inv)
      (f32.add (f32.sub (f32.mul (local.get $a11) (local.get $b11)) (f32.mul (local.get $a12) (local.get $b10))) (f32.mul (local.get $a13) (local.get $b09)))))
    (f32.store offset=4 (local.get $out) (f32.mul (local.get $inv)
      (f32.sub (f32.sub (f32.mul (local.get $a02) (local.get $b10)) (f32.mul (local.get $a01) (local.get $b11))) (f32.mul (local.get $a03) (local.get $b09)))))
    (f32.store offset=8 (local.get $out) (f32.mul (local.get $inv)
      (f32.add (f32.sub (f32.mul (local.get $a31) (local.get $b05)) (f32.mul (local.get $a32) (local.get $b04))) (f32.mul (local.get $a33) (local.get $b03)))))
    (f32.store offset=12 (local.get $out) (f32.mul (local.get $inv)
      (f32.sub (f32.sub (f32.mul (local.get $a22) (local.get $b04)) (f32.mul (local.get $a21) (local.get $b05))) (f32.mul (local.get $a23) (local.get $b03)))))
    (f32.store offset=16 (local.get $out) (f32.mul (local.get $inv)
      (f32.sub (f32.sub (f32.mul (local.get $a12) (local.get $b08)) (f32.mul (local.get $a10) (local.get $b11))) (f32.mul (local.get $a13) (local.get $b07)))))
    (f32.store offset=20 (local.get $out) (f32.mul (local.get $inv)
      (f32.add (f32.sub (f32.mul (local.get $a00) (local.get $b11)) (f32.mul (local.get $a02) (local.get $b08))) (f32.mul (local.get $a03) (local.get $b07)))))
    (f32.store offset=24 (local.get $out) (f32.mul (local.get $inv)
      (f32.sub (f32.sub (f32.mul (local.get $a32) (local.get $b02)) (f32.mul (local.get $a30) (local.get $b05))) (f32.mul (local.get $a33) (local.get $b01)))))
    (f32.store offset=28 (local.get $out) (f32.mul (local.get $inv)
      (f32.add (f32.sub (f32.mul (local.get $a20) (local.get $b05)) (f32.mul (local.get $a22) (local.get $b02))) (f32.mul (local.get $a23) (local.get $b01)))))
    (f32.store offset=32 (local.get $out) (f32.mul (local.get $inv)
      (f32.add (f32.sub (f32.mul (local.get $a10) (local.get $b10)) (f32.mul (local.get $a11) (local.get $b08))) (f32.mul (local.get $a13) (local.get $b06)))))
    (f32.store offset=36 (local.get $out) (f32.mul (local.get $inv)
      (f32.sub (f32.sub (f32.mul (local.get $a01) (local.get $b08)) (f32.mul (local.get $a00) (local.get $b10))) (f32.mul (local.get $a03) (local.get $b06)))))
    (f32.store offset=40 (local.get $out) (f32.mul (local.get $inv)
      (f32.add (f32.sub (f32.mul (local.get $a30) (local.get $b04)) (f32.mul (local.get $a31) (local.get $b02))) (f32.mul (local.get $a33) (local.get $b00)))))
    (f32.store offset=44 (local.get $out) (f32.mul (local.get $inv)
      (f32.sub (f32.sub (f32.mul (local.get $a21) (local.get $b02)) (f32.mul (local.get $a20) (local.get $b04))) (f32.mul (local.get $a23) (local.get $b00)))))
    (f32.store offset=48 (local.get $out) (f32.mul (local.get $inv)
      (f32.sub (f32.sub (f32.mul (local.get $a11) (local.get $b07)) (f32.mul (local.get $a10) (local.get $b09))) (f32.mul (local.get $a12) (local.get $b06)))))
    (f32.store offset=52 (local.get $out) (f32.mul (local.get $inv)
      (f32.add (f32.sub (f32.mul (local.get $a00) (local.get $b09)) (f32.mul (local.get $a01) (local.get $b07))) (f32.mul (local.get $a02) (local.get $b06)))))
    (f32.store offset=56 (local.get $out) (f32.mul (local.get $inv)
      (f32.sub (f32.sub (f32.mul (local.get $a31) (local.get $b01)) (f32.mul (local.get $a30) (local.get $b03))) (f32.mul (local.get $a32) (local.get $b00)))))
    (f32.store offset=60 (local.get $out) (f32.mul (local.get $inv)
      (f32.add (f32.sub (f32.mul (local.get $a20) (local.get $b03)) (f32.mul (local.get $a21) (local.get $b01))) (f32.mul (local.get $a22) (local.get $b00)))))
    (local.get $det))

  ;; float4x4.TRS(t, q, s)
  (func (export "f44_trs") (param $out i32) (param $t i32) (param $q i32) (param $s i32)
    (local $sx f32) (local $sy f32) (local $sz f32) (local $tv v128)
    (local.set $tv (call $load3 (local.get $t)))
    (local.set $sx (f32.load (local.get $s)))
    (local.set $sy (f32.load offset=4 (local.get $s)))
    (local.set $sz (f32.load offset=8 (local.get $s)))
    (call $quatToCols (local.get $out) (v128.load (local.get $q)))
    (v128.store (local.get $out) (f32x4.mul (v128.load (local.get $out)) (f32x4.splat (local.get $sx))))
    (v128.store offset=16 (local.get $out) (f32x4.mul (v128.load offset=16 (local.get $out)) (f32x4.splat (local.get $sy))))
    (v128.store offset=32 (local.get $out) (f32x4.mul (v128.load offset=32 (local.get $out)) (f32x4.splat (local.get $sz))))
    (v128.store offset=48 (local.get $out) (f32x4.replace_lane 3 (local.get $tv) (f32.const 1))))

  ;; 뷰 행렬 = inverse(TR(pos, rot)) — 강체 변환이므로 전치로 역을 구한다
  (func $viewRT (param $out i32) (param $pos v128) (param $q v128)
    (local $c0 v128) (local $c1 v128) (local $c2 v128)
    (call $quatToCols (local.get $out) (local.get $q))
    (local.set $c0 (v128.load (local.get $out)))
    (local.set $c1 (v128.load offset=16 (local.get $out)))
    (local.set $c2 (v128.load offset=32 (local.get $out)))
    ;; 행 0 = c0, 행 1 = c1, 행 2 = c2
    (f32.store (local.get $out) (f32x4.extract_lane 0 (local.get $c0)))
    (f32.store offset=4 (local.get $out) (f32x4.extract_lane 0 (local.get $c1)))
    (f32.store offset=8 (local.get $out) (f32x4.extract_lane 0 (local.get $c2)))
    (f32.store offset=12 (local.get $out) (f32.const 0))
    (f32.store offset=16 (local.get $out) (f32x4.extract_lane 1 (local.get $c0)))
    (f32.store offset=20 (local.get $out) (f32x4.extract_lane 1 (local.get $c1)))
    (f32.store offset=24 (local.get $out) (f32x4.extract_lane 1 (local.get $c2)))
    (f32.store offset=28 (local.get $out) (f32.const 0))
    (f32.store offset=32 (local.get $out) (f32x4.extract_lane 2 (local.get $c0)))
    (f32.store offset=36 (local.get $out) (f32x4.extract_lane 2 (local.get $c1)))
    (f32.store offset=40 (local.get $out) (f32x4.extract_lane 2 (local.get $c2)))
    (f32.store offset=44 (local.get $out) (f32.const 0))
    (f32.store offset=48 (local.get $out) (f32.neg (call $dot3v (local.get $c0) (local.get $pos))))
    (f32.store offset=52 (local.get $out) (f32.neg (call $dot3v (local.get $c1) (local.get $pos))))
    (f32.store offset=56 (local.get $out) (f32.neg (call $dot3v (local.get $c2) (local.get $pos))))
    (f32.store offset=60 (local.get $out) (f32.const 1)))

  (func (export "f44_view") (param $out i32) (param $pos i32) (param $q i32)
    (call $viewRT (local.get $out) (call $load3 (local.get $pos)) (v128.load (local.get $q))))

  ;; 왼손 좌표계 LookAt 뷰 행렬 (eye → target, up)
  (func (export "f44_look_at") (param $out i32) (param $eye i32) (param $target i32) (param $up i32)
    (local $e v128)
    (local.set $e (call $load3 (local.get $eye)))
    (call $viewRT (local.get $out) (local.get $e)
      (call $lookRotv (f32x4.sub (call $load3 (local.get $target)) (local.get $e)) (call $load3 (local.get $up)))))

  ;; 원근 투영 (왼손, z ∈ [0,1]). fovY 는 라디안
  (func (export "f44_perspective") (param $out i32) (param $fovY f32) (param $aspect f32) (param $near f32) (param $far f32)
    (local $f f32) (local $r f32)
    (local.set $f (f32.div (f32.const 1) (call $tan (f32.mul (local.get $fovY) (f32.const 0.5)))))
    (local.set $r (f32.div (local.get $far) (f32.sub (local.get $far) (local.get $near))))
    (v128.store (local.get $out) (f32x4.replace_lane 0 (v128.const f32x4 0 0 0 0) (f32.div (local.get $f) (local.get $aspect))))
    (v128.store offset=16 (local.get $out) (f32x4.replace_lane 1 (v128.const f32x4 0 0 0 0) (local.get $f)))
    (v128.store offset=32 (local.get $out) (f32x4.replace_lane 2 (v128.const f32x4 0 0 0 1) (local.get $r)))
    (v128.store offset=48 (local.get $out)
      (f32x4.replace_lane 2 (v128.const f32x4 0 0 0 0) (f32.neg (f32.mul (local.get $near) (local.get $r))))))

  ;; 직교 투영 (왼손, z ∈ [0,1])
  (func (export "f44_ortho") (param $out i32) (param $l f32) (param $r f32) (param $b f32) (param $t f32) (param $n f32) (param $f f32)
    (local $rl f32) (local $tb f32) (local $fn f32)
    (local.set $rl (f32.div (f32.const 1) (f32.sub (local.get $r) (local.get $l))))
    (local.set $tb (f32.div (f32.const 1) (f32.sub (local.get $t) (local.get $b))))
    (local.set $fn (f32.div (f32.const 1) (f32.sub (local.get $f) (local.get $n))))
    (v128.store (local.get $out) (f32x4.replace_lane 0 (v128.const f32x4 0 0 0 0) (f32.mul (f32.const 2) (local.get $rl))))
    (v128.store offset=16 (local.get $out) (f32x4.replace_lane 1 (v128.const f32x4 0 0 0 0) (f32.mul (f32.const 2) (local.get $tb))))
    (v128.store offset=32 (local.get $out) (f32x4.replace_lane 2 (v128.const f32x4 0 0 0 0) (local.get $fn)))
    (f32.store offset=48 (local.get $out) (f32.neg (f32.mul (f32.add (local.get $r) (local.get $l)) (local.get $rl))))
    (f32.store offset=52 (local.get $out) (f32.neg (f32.mul (f32.add (local.get $t) (local.get $b)) (local.get $tb))))
    (f32.store offset=56 (local.get $out) (f32.neg (f32.mul (local.get $n) (local.get $fn))))
    (f32.store offset=60 (local.get $out) (f32.const 1)))

  ;; 절두체 평면 6개 (left, right, bottom, top, near, far) — (n.xyz, d), 법선은 안쪽
  (func (export "f44_frustum_planes") (param $out i32) (param $m i32)
    (local $c0 v128) (local $c1 v128) (local $c2 v128) (local $c3 v128)
    (local $t0 v128) (local $t1 v128) (local $t2 v128) (local $t3 v128)
    (local $r0 v128) (local $r1 v128) (local $r2 v128) (local $r3 v128)
    (local.set $c0 (v128.load (local.get $m)))
    (local.set $c1 (v128.load offset=16 (local.get $m)))
    (local.set $c2 (v128.load offset=32 (local.get $m)))
    (local.set $c3 (v128.load offset=48 (local.get $m)))
    (local.set $t0 (i8x16.shuffle 0 1 2 3 16 17 18 19 4 5 6 7 20 21 22 23 (local.get $c0) (local.get $c1)))
    (local.set $t1 (i8x16.shuffle 0 1 2 3 16 17 18 19 4 5 6 7 20 21 22 23 (local.get $c2) (local.get $c3)))
    (local.set $t2 (i8x16.shuffle 8 9 10 11 24 25 26 27 12 13 14 15 28 29 30 31 (local.get $c0) (local.get $c1)))
    (local.set $t3 (i8x16.shuffle 8 9 10 11 24 25 26 27 12 13 14 15 28 29 30 31 (local.get $c2) (local.get $c3)))
    (local.set $r0 (i8x16.shuffle 0 1 2 3 4 5 6 7 16 17 18 19 20 21 22 23 (local.get $t0) (local.get $t1)))
    (local.set $r1 (i8x16.shuffle 8 9 10 11 12 13 14 15 24 25 26 27 28 29 30 31 (local.get $t0) (local.get $t1)))
    (local.set $r2 (i8x16.shuffle 0 1 2 3 4 5 6 7 16 17 18 19 20 21 22 23 (local.get $t2) (local.get $t3)))
    (local.set $r3 (i8x16.shuffle 8 9 10 11 12 13 14 15 24 25 26 27 28 29 30 31 (local.get $t2) (local.get $t3)))
    (v128.store (local.get $out) (call $normPlane (f32x4.add (local.get $r3) (local.get $r0))))
    (v128.store offset=16 (local.get $out) (call $normPlane (f32x4.sub (local.get $r3) (local.get $r0))))
    (v128.store offset=32 (local.get $out) (call $normPlane (f32x4.add (local.get $r3) (local.get $r1))))
    (v128.store offset=48 (local.get $out) (call $normPlane (f32x4.sub (local.get $r3) (local.get $r1))))
    (v128.store offset=64 (local.get $out) (call $normPlane (local.get $r2)))
    (v128.store offset=80 (local.get $out) (call $normPlane (f32x4.sub (local.get $r3) (local.get $r2)))))

  (func $normPlane (param $p v128) (result v128)
    (f32x4.div (local.get $p) (f32x4.splat (f32.sqrt (call $dot3v (local.get $p) (local.get $p))))))

  ;; 구(center.xyz, radius) count 개를 절두체 평면 6개로 판정. out[i] = 1(보임) / 0(밖)
  (func (export "cull_spheres") (param $planes i32) (param $spheres i32) (param $count i32) (param $out i32) (result i32)
    (local $i i32) (local $k i32) (local $s v128) (local $c v128) (local $r f32) (local $vis i32) (local $n i32)
    (block $done
      (loop $L
        (br_if $done (i32.ge_u (local.get $i) (local.get $count)))
        (local.set $s (v128.load (i32.add (local.get $spheres) (i32.shl (local.get $i) (i32.const 4)))))
        (local.set $r (f32x4.extract_lane 3 (local.get $s)))
        (local.set $c (f32x4.replace_lane 3 (local.get $s) (f32.const 1)))
        (local.set $vis (i32.const 1))
        (local.set $k (i32.const 0))
        (block $pd
          (loop $P
            (br_if $pd (i32.ge_u (local.get $k) (i32.const 6)))
            (if (f32.lt
                  (call $dot4v (v128.load (i32.add (local.get $planes) (i32.shl (local.get $k) (i32.const 4)))) (local.get $c))
                  (f32.neg (local.get $r)))
              (then (local.set $vis (i32.const 0)) (br $pd)))
            (local.set $k (i32.add (local.get $k) (i32.const 1)))
            (br $P)))
        (i32.store8 (i32.add (local.get $out) (local.get $i)) (local.get $vis))
        (local.set $n (i32.add (local.get $n) (local.get $vis)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $L)))
    (local.get $n))

  ;; ── 정점 배치 변환 (지오메트리 워커에서 사용) ───────────────────────────
  ;; 인터리브 정점 버퍼에서 position(오프셋 0)과 normal(오프셋 nOff) 을 m 으로 제자리 변환.
  ;; 법선은 m 의 3x3 으로 변환 후 정규화 (회전 + 균일 스케일 가정)
  (func (export "transform_vertices") (param $m i32) (param $ptr i32) (param $stride i32) (param $count i32) (param $nOff i32)
    (local $c0 v128) (local $c1 v128) (local $c2 v128) (local $c3 v128)
    (local $i i32) (local $p i32) (local $v v128)
    (local.set $c0 (v128.load (local.get $m)))
    (local.set $c1 (v128.load offset=16 (local.get $m)))
    (local.set $c2 (v128.load offset=32 (local.get $m)))
    (local.set $c3 (v128.load offset=48 (local.get $m)))
    (local.set $p (local.get $ptr))
    (block $done
      (loop $L
        (br_if $done (i32.ge_u (local.get $i) (local.get $count)))
        ;; position (w = 1)
        (local.set $v (f32x4.replace_lane 3 (v128.load (local.get $p)) (f32.const 1)))
        (call $store3 (local.get $p) (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (local.get $v)))
        ;; normal (w = 0)
        (if (i32.ge_s (local.get $nOff) (i32.const 0))
          (then
            (local.set $v (call $load3 (i32.add (local.get $p) (local.get $nOff))))
            (call $store3 (i32.add (local.get $p) (local.get $nOff))
              (call $normalize3v (call $lin (local.get $c0) (local.get $c1) (local.get $c2) (local.get $c3) (local.get $v))))))
        (local.set $p (i32.add (local.get $p) (local.get $stride)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $L))))

  ;; ── quaternion ───────────────────────────────────────────────────────────

  (func (export "quat_mul") (param $out i32) (param $a i32) (param $b i32)
    (v128.store (local.get $out) (call $qmulv (v128.load (local.get $a)) (v128.load (local.get $b)))))

  (func (export "quat_rotate") (param $out i32) (param $q i32) (param $v i32)
    (call $store3 (local.get $out) (call $qrotv (v128.load (local.get $q)) (call $load3 (local.get $v)))))

  (func (export "quat_normalize") (param $out i32) (param $q i32)
    (local $v v128)
    (local.set $v (v128.load (local.get $q)))
    (v128.store (local.get $out)
      (f32x4.div (local.get $v) (f32x4.splat (f32.sqrt (call $dot4v (local.get $v) (local.get $v)))))))

  ;; Unity quaternion.EulerZXY(x, y, z) — Z, X, Y 순서로 적용 (= qy * qx * qz). 라디안
  (func (export "quat_euler_zxy") (param $out i32) (param $x f32) (param $y f32) (param $z f32)
    (local $qx v128) (local $qy v128) (local $qz v128)
    (local.set $qx (f32x4.replace_lane 3
      (f32x4.replace_lane 0 (v128.const f32x4 0 0 0 0) (call $sin (f32.mul (local.get $x) (f32.const 0.5))))
      (call $cos (f32.mul (local.get $x) (f32.const 0.5)))))
    (local.set $qy (f32x4.replace_lane 3
      (f32x4.replace_lane 1 (v128.const f32x4 0 0 0 0) (call $sin (f32.mul (local.get $y) (f32.const 0.5))))
      (call $cos (f32.mul (local.get $y) (f32.const 0.5)))))
    (local.set $qz (f32x4.replace_lane 3
      (f32x4.replace_lane 2 (v128.const f32x4 0 0 0 0) (call $sin (f32.mul (local.get $z) (f32.const 0.5))))
      (call $cos (f32.mul (local.get $z) (f32.const 0.5)))))
    (v128.store (local.get $out) (call $qmulv (local.get $qy) (call $qmulv (local.get $qx) (local.get $qz)))))

  ;; quat_euler_zxy 의 역: 쿼터니언 → Unity EulerZXY 각 (x, y, z) 라디안. out = float3
  ;;   R = Ry·Rx·Rz 에서  x = asin(-m12),  y = atan2(m02, m22),  z = atan2(m10, m11)
  ;;   x 가 ±90° 근처(짐벌 락)면 z = 0 으로 두고 y = atan2(-m20, m00)
  (func (export "quat_to_euler_zxy") (param $out i32) (param $q i32)
    (local $v v128) (local $x f32) (local $y f32) (local $z f32) (local $w f32) (local $sx f32) (local $cx f32)
    (local $ex f32) (local $ey f32) (local $ez f32)
    (local.set $v (v128.load (local.get $q)))
    (local.set $x (f32x4.extract_lane 0 (local.get $v)))
    (local.set $y (f32x4.extract_lane 1 (local.get $v)))
    (local.set $z (f32x4.extract_lane 2 (local.get $v)))
    (local.set $w (f32x4.extract_lane 3 (local.get $v)))
    ;; sx = -m12 = 2(wx - yz)
    (local.set $sx (f32.min (f32.const 1) (f32.max (f32.const -1)
      (f32.mul (f32.const 2) (f32.sub (f32.mul (local.get $w) (local.get $x)) (f32.mul (local.get $y) (local.get $z)))))))
    (local.set $cx (f32.sqrt (f32.max (f32.const 0) (f32.sub (f32.const 1) (f32.mul (local.get $sx) (local.get $sx))))))
    (local.set $ex (call $atan2 (local.get $sx) (local.get $cx)))
    (if (f32.lt (f32.abs (local.get $sx)) (f32.const 0.99999))
      (then
        ;; y = atan2(2(xz + wy), 1 - 2(xx + yy))
        (local.set $ey (call $atan2
          (f32.mul (f32.const 2) (f32.add (f32.mul (local.get $x) (local.get $z)) (f32.mul (local.get $w) (local.get $y))))
          (f32.sub (f32.const 1) (f32.mul (f32.const 2) (f32.add (f32.mul (local.get $x) (local.get $x)) (f32.mul (local.get $y) (local.get $y)))))))
        ;; z = atan2(2(xy + wz), 1 - 2(xx + zz))
        (local.set $ez (call $atan2
          (f32.mul (f32.const 2) (f32.add (f32.mul (local.get $x) (local.get $y)) (f32.mul (local.get $w) (local.get $z))))
          (f32.sub (f32.const 1) (f32.mul (f32.const 2) (f32.add (f32.mul (local.get $x) (local.get $x)) (f32.mul (local.get $z) (local.get $z))))))))
      (else
        ;; y = atan2(-m20, m00) = atan2(2(wy - xz), 1 - 2(yy + zz))
        (local.set $ey (call $atan2
          (f32.mul (f32.const 2) (f32.sub (f32.mul (local.get $w) (local.get $y)) (f32.mul (local.get $x) (local.get $z))))
          (f32.sub (f32.const 1) (f32.mul (f32.const 2) (f32.add (f32.mul (local.get $y) (local.get $y)) (f32.mul (local.get $z) (local.get $z)))))))
        (local.set $ez (f32.const 0))))
    (f32.store (local.get $out) (local.get $ex))
    (f32.store offset=4 (local.get $out) (local.get $ey))
    (f32.store offset=8 (local.get $out) (local.get $ez)))

  ;; 축-각 회전 (axis 는 정규화되어 있어야 함)
  (func (export "quat_axis_angle") (param $out i32) (param $axis i32) (param $angle f32)
    (v128.store (local.get $out)
      (f32x4.replace_lane 3
        (f32x4.mul (call $load3 (local.get $axis)) (f32x4.splat (call $sin (f32.mul (local.get $angle) (f32.const 0.5)))))
        (call $cos (f32.mul (local.get $angle) (f32.const 0.5))))))

  (func (export "quat_look_rotation") (param $out i32) (param $forward i32) (param $up i32)
    (v128.store (local.get $out) (call $lookRotv (call $load3 (local.get $forward)) (call $load3 (local.get $up)))))

  ;; 구면 선형 보간 (최단 경로). 각이 매우 작으면 nlerp
  (func $slerpv (param $qa v128) (param $qb v128) (param $t f32) (result v128)
    (local $d f32) (local $th f32) (local $s f32) (local $wa f32) (local $wb f32) (local $r v128)
    (local.set $d (call $dot4v (local.get $qa) (local.get $qb)))
    (if (f32.lt (local.get $d) (f32.const 0))
      (then
        (local.set $qb (f32x4.neg (local.get $qb)))
        (local.set $d (f32.neg (local.get $d)))))
    (if (f32.gt (local.get $d) (f32.const 0.9995))
      (then
        (local.set $r (f32x4.add (local.get $qa)
          (f32x4.mul (f32x4.sub (local.get $qb) (local.get $qa)) (f32x4.splat (local.get $t))))))
      (else
        (local.set $th (call $acos (local.get $d)))
        (local.set $s (call $sin (local.get $th)))
        (local.set $wa (f32.div (call $sin (f32.mul (f32.sub (f32.const 1) (local.get $t)) (local.get $th))) (local.get $s)))
        (local.set $wb (f32.div (call $sin (f32.mul (local.get $t) (local.get $th))) (local.get $s)))
        (local.set $r (f32x4.add
          (f32x4.mul (local.get $qa) (f32x4.splat (local.get $wa)))
          (f32x4.mul (local.get $qb) (f32x4.splat (local.get $wb)))))))
    (f32x4.div (local.get $r) (f32x4.splat (f32.sqrt (call $dot4v (local.get $r) (local.get $r))))))

  (func (export "quat_slerp") (param $out i32) (param $a i32) (param $b i32) (param $t f32)
    (v128.store (local.get $out)
      (call $slerpv (v128.load (local.get $a)) (v128.load (local.get $b)) (local.get $t))))

  ;; <참고_dq> Quaternion::conjugate
  (func $qconjv (param $q v128) (result v128)
    (f32x4.mul (local.get $q) (v128.const f32x4 -1 -1 -1 1)))

  (func (export "quat_conjugate") (param $out i32) (param $q i32)
    (v128.store (local.get $out) (call $qconjv (v128.load (local.get $q)))))

  ;; <참고_dq> Quaternion::toMat — 회전 행렬 3열 (열우선, 열마다 16B: float3x3 의 WGSL/std140 배치와 같다)
  ;;   HLSL 의 toMat 은 행 벡터(v·M) 규약이라 그 '행'이 여기의 '열'이다. 메모리 값은 같다.
  (func (export "quat_to_mat3") (param $out i32) (param $q i32)
    (call $quatToCols (local.get $out) (v128.load (local.get $q))))

  ;; <참고_dq> Quaternion::fromMat — 회전 행렬(3열, 16B 간격) → 쿼터니언
  (func (export "quat_from_mat3") (param $out i32) (param $m i32)
    (v128.store (local.get $out)
      (call $quatFromBasis
        (call $load3 (local.get $m))
        (call $load3 (i32.add (local.get $m) (i32.const 16)))
        (call $load3 (i32.add (local.get $m) (i32.const 32))))))

  ;; ── dual quaternion ──────────────────────────────────────────────────────
  ;; <참고_dq> UtilityCS.hlsl 의 DualQuaternion 포팅.  q = real + ε·dual
  ;;   메모리: real(16B) + dual(16B) = 32B
  ;;   강체 변환 x ↦ R(real)·x + t,  dual = ½ (t,0) ⊗ real,  t = 2 (dual ⊗ real*).xyz
  ;;   곱셈은 프로젝트 규약 dq_mul(a, b) = a∘b (b 를 먼저 적용) — HLSL DualQuaternion::mul(b, a) 와 같은 결과
  ;;   ⊗ 는 $qmulv (해밀턴 곱, quat_mul 과 같은 규약)

  (func $storeDq (param $out i32) (param $r v128) (param $d v128)
    (v128.store (local.get $out) (local.get $r))
    (v128.store offset=16 (local.get $out) (local.get $d)))

  ;; 회전 r · 이동 t → dual
  (func $dqDualv (param $r v128) (param $t v128) (result v128)
    (f32x4.mul
      (call $qmulv (f32x4.replace_lane 3 (local.get $t) (f32.const 0)) (local.get $r))
      (f32x4.splat (f32.const 0.5))))

  ;; (real, dual) → 이동 t (w = 0)
  (func $dqTransv (param $r v128) (param $d v128) (result v128)
    (f32x4.replace_lane 3
      (f32x4.mul (call $qmulv (local.get $d) (call $qconjv (local.get $r))) (f32x4.splat (f32.const 2)))
      (f32.const 0)))

  ;; (real, dual) 로 점 v 변환
  (func $dqPointv (param $r v128) (param $d v128) (param $v v128) (result v128)
    (f32x4.add (call $qrotv (local.get $r) (local.get $v)) (call $dqTransv (local.get $r) (local.get $d))))

  ;; <참고_dq> fromRigidParam(float4 r, float3 t)
  (func (export "dq_from_rt") (param $out i32) (param $r i32) (param $t i32)
    (local $q v128)
    (local.set $q (v128.load (local.get $r)))
    (call $storeDq (local.get $out) (local.get $q) (call $dqDualv (local.get $q) (call $load3 (local.get $t)))))

  ;; <참고_dq> fromRigidParam(float3x3 R, float3 t) — R 은 3열(16B 간격)
  (func (export "dq_from_mat3") (param $out i32) (param $m i32) (param $t i32)
    (local $q v128)
    (local.set $q (call $quatFromBasis
      (call $load3 (local.get $m))
      (call $load3 (i32.add (local.get $m) (i32.const 16)))
      (call $load3 (i32.add (local.get $m) (i32.const 32)))))
    (call $storeDq (local.get $out) (local.get $q) (call $dqDualv (local.get $q) (call $load3 (local.get $t)))))

  ;; <참고_dq> fromRigidParam(float4x4 M) — 열우선 강체 행렬 (스케일 없음)
  (func (export "dq_from_mat4") (param $out i32) (param $m i32)
    (local $q v128)
    (local.set $q (call $quatFromBasis
      (call $load3 (local.get $m))
      (call $load3 (i32.add (local.get $m) (i32.const 16)))
      (call $load3 (i32.add (local.get $m) (i32.const 32)))))
    (call $storeDq (local.get $out) (local.get $q)
      (call $dqDualv (local.get $q) (call $load3 (i32.add (local.get $m) (i32.const 48))))))

  ;; <참고_dq> toRigidParam(out float4 r, out float3 t)
  (func (export "dq_to_rt") (param $outR i32) (param $outT i32) (param $q i32)
    (local $r v128)
    (local.set $r (v128.load (local.get $q)))
    (v128.store (local.get $outR) (local.get $r))
    (call $store3 (local.get $outT) (call $dqTransv (local.get $r) (v128.load offset=16 (local.get $q)))))

  ;; <참고_dq> toRigidParam(out float4x4 M) — 열우선 강체 행렬
  (func (export "dq_to_mat4") (param $out i32) (param $q i32)
    (local $r v128)
    (local.set $r (v128.load (local.get $q)))
    (call $quatToCols (local.get $out) (local.get $r))
    (v128.store offset=48 (local.get $out)
      (f32x4.replace_lane 3 (call $dqTransv (local.get $r) (v128.load offset=16 (local.get $q))) (f32.const 1))))

  ;; <참고_dq> conjugate0 — 쿼터니언 켤레 (단위 DQ 의 역변환)
  (func (export "dq_conjugate0") (param $out i32) (param $q i32)
    (call $storeDq (local.get $out)
      (call $qconjv (v128.load (local.get $q)))
      (call $qconjv (v128.load offset=16 (local.get $q)))))

  ;; <참고_dq> conjugate1 — 쿼터니언 켤레 + 듀얼 수 켤레
  (func (export "dq_conjugate1") (param $out i32) (param $q i32)
    (call $storeDq (local.get $out)
      (call $qconjv (v128.load (local.get $q)))
      (f32x4.mul (v128.load offset=16 (local.get $q)) (v128.const f32x4 1 1 1 -1))))

  ;; a∘b : real = ar⊗br,  dual = ar⊗bd + ad⊗br
  (func $dqMulReal (param $ar v128) (param $br v128) (result v128)
    (call $qmulv (local.get $ar) (local.get $br)))
  (func $dqMulDual (param $ar v128) (param $ad v128) (param $br v128) (param $bd v128) (result v128)
    (f32x4.add (call $qmulv (local.get $ar) (local.get $bd)) (call $qmulv (local.get $ad) (local.get $br))))

  ;; <참고_dq> mul(b, a) → dq_mul(a, b) : b 를 먼저 적용한 뒤 a
  (func (export "dq_mul") (param $out i32) (param $a i32) (param $b i32)
    (local $ar v128) (local $ad v128) (local $br v128) (local $bd v128)
    (local.set $ar (v128.load (local.get $a)))
    (local.set $ad (v128.load offset=16 (local.get $a)))
    (local.set $br (v128.load (local.get $b)))
    (local.set $bd (v128.load offset=16 (local.get $b)))
    (call $storeDq (local.get $out)
      (call $dqMulReal (local.get $ar) (local.get $br))
      (call $dqMulDual (local.get $ar) (local.get $ad) (local.get $br) (local.get $bd))))

  ;; <참고_dq> transform(v, q) — 점 변환 R·v + t
  (func (export "dq_transform") (param $out i32) (param $q i32) (param $v i32)
    (call $store3 (local.get $out)
      (call $dqPointv (v128.load (local.get $q)) (v128.load offset=16 (local.get $q)) (call $load3 (local.get $v)))))

  ;; <참고_dq> smul(s, a)
  (func (export "dq_scale") (param $out i32) (param $q i32) (param $s f32)
    (call $storeDq (local.get $out)
      (f32x4.mul (v128.load (local.get $q)) (f32x4.splat (local.get $s)))
      (f32x4.mul (v128.load offset=16 (local.get $q)) (f32x4.splat (local.get $s)))))

  ;; <참고_dq> dot(a, b) = dot(a.real, b.real)
  (func (export "dq_dot") (param $a i32) (param $b i32) (result f32)
    (call $dot4v (v128.load (local.get $a)) (v128.load (local.get $b))))

  ;; <참고_dq> Normalize — 수정: |real| 로 나누고(원본은 |real|²), dual 에서 real 방향 성분을 빼 real·dual = 0 으로 맞춘다
  (func (export "dq_normalize") (param $out i32) (param $q i32)
    (local $r v128) (local $d v128) (local $n f32)
    (local.set $r (v128.load (local.get $q)))
    (local.set $d (v128.load offset=16 (local.get $q)))
    (local.set $n (f32.sqrt (call $dot4v (local.get $r) (local.get $r))))
    (if (f32.gt (local.get $n) (f32.const 1e-12))
      (then
        (local.set $r (f32x4.div (local.get $r) (f32x4.splat (local.get $n))))
        (local.set $d (f32x4.div (local.get $d) (f32x4.splat (local.get $n))))
        (local.set $d (f32x4.sub (local.get $d)
          (f32x4.mul (local.get $r) (f32x4.splat (call $dot4v (local.get $r) (local.get $d))))))))
    (call $storeDq (local.get $out) (local.get $r) (local.get $d)))

  ;; <참고_dq> Lerp — 이동은 선형, 회전은 slerp (스크류 아님)
  (func (export "dq_lerp") (param $out i32) (param $a i32) (param $b i32) (param $t f32)
    (local $ta v128) (local $tb v128) (local $r v128) (local $tr v128)
    (local.set $ta (call $dqTransv (v128.load (local.get $a)) (v128.load offset=16 (local.get $a))))
    (local.set $tb (call $dqTransv (v128.load (local.get $b)) (v128.load offset=16 (local.get $b))))
    (local.set $tr (f32x4.add (local.get $ta)
      (f32x4.mul (f32x4.sub (local.get $tb) (local.get $ta)) (f32x4.splat (local.get $t)))))
    (local.set $r (call $slerpv (v128.load (local.get $a)) (v128.load (local.get $b)) (local.get $t)))
    (call $storeDq (local.get $out) (local.get $r) (call $dqDualv (local.get $r) (local.get $tr))))

  ;; <참고_dq> toScrewParam — out: [o, d, 0, 0] [l.xyz, 0] [m.xyz, 0] (48B)
  ;;   o = 회전각, d = 축 방향 이동량, l = 축 방향(단위), m = 축의 모멘트 (축 위의 점 p = cross(l, m))
  ;;   회전이 거의 없으면(축을 정할 수 없음) o = 0, l = 이동 방향, d = 이동 거리, m = 0 (순수 이동의 극한)
  (func $toScrew (param $out i32) (param $r v128) (param $d v128)
    (local $s f32) (local $l v128) (local $dd f32) (local $tr v128) (local $tl f32)
    (local.set $s (f32.sqrt (call $dot3v (local.get $r) (local.get $r))))
    (if (f32.gt (local.get $s) (f32.const 1e-5))
      (then
        (local.set $l (f32x4.replace_lane 3 (f32x4.div (local.get $r) (f32x4.splat (local.get $s))) (f32.const 0)))
        (local.set $dd (f32.div (f32.mul (f32.const -2) (f32x4.extract_lane 3 (local.get $d))) (local.get $s)))
        (v128.store (local.get $out)
          (f32x4.replace_lane 1
            ;; o = 2·atan2(|v|, w) — 원본의 2·acos(w) 와 같은 값이지만, 작은 각에서 w 가 1 로 반올림되어 0 이 되는 문제가 없다
            (f32x4.splat (f32.mul (f32.const 2) (call $atan2 (local.get $s) (f32x4.extract_lane 3 (local.get $r)))))
            (local.get $dd)))
        (v128.store offset=16 (local.get $out) (local.get $l))
        (v128.store offset=32 (local.get $out)
          (f32x4.replace_lane 3
            (f32x4.div
              (f32x4.sub (local.get $d)
                (f32x4.mul (local.get $l)
                  (f32x4.splat (f32.mul (f32.mul (local.get $dd) (f32x4.extract_lane 3 (local.get $r))) (f32.const 0.5)))))
              (f32x4.splat (local.get $s)))
            (f32.const 0))))
      (else
        (local.set $tr (call $dqTransv (local.get $r) (local.get $d)))
        (local.set $tl (f32.sqrt (call $dot3v (local.get $tr) (local.get $tr))))
        (if (f32.gt (local.get $tl) (f32.const 1e-9))
          (then (local.set $l (f32x4.div (local.get $tr) (f32x4.splat (local.get $tl)))))
          (else (local.set $l (v128.const f32x4 0 0 0 0)) (local.set $tl (f32.const 0))))
        (v128.store (local.get $out) (f32x4.replace_lane 1 (v128.const f32x4 0 0 0 0) (local.get $tl)))
        (v128.store offset=16 (local.get $out) (local.get $l))
        (v128.store offset=32 (local.get $out) (v128.const f32x4 0 0 0 0)))))

  (func (export "dq_to_screw") (param $out i32) (param $q i32)
    (call $toScrew (local.get $out) (v128.load (local.get $q)) (v128.load offset=16 (local.get $q))))

  ;; <참고_dq> fromScrewParam(o, d, l, m)
  (func $fromScrew (param $out i32) (param $o f32) (param $dd f32) (param $l v128) (param $m v128)
    (local $sn f32) (local $cs f32) (local $h f32)
    (local.set $sn (call $sin (f32.mul (local.get $o) (f32.const 0.5))))
    (local.set $cs (call $cos (f32.mul (local.get $o) (f32.const 0.5))))
    (local.set $h (f32.mul (local.get $dd) (f32.const 0.5)))
    (call $storeDq (local.get $out)
      (f32x4.replace_lane 3 (f32x4.mul (local.get $l) (f32x4.splat (local.get $sn))) (local.get $cs))
      (f32x4.replace_lane 3
        (f32x4.add
          (f32x4.mul (local.get $m) (f32x4.splat (local.get $sn)))
          (f32x4.mul (local.get $l) (f32x4.splat (f32.mul (local.get $h) (local.get $cs)))))
        (f32.neg (f32.mul (local.get $h) (local.get $sn))))))

  (func (export "dq_from_screw") (param $out i32) (param $o f32) (param $d f32) (param $l i32) (param $m i32)
    (call $fromScrew (local.get $out) (local.get $o) (local.get $d) (call $load3 (local.get $l)) (call $load3 (local.get $m))))

  ;; <참고_dq> scLerp / scLerp_debug — 스크류 선형 보간 (Screw Linear Interpolation)
  ;;   rel = conj0(a)∘b (a 기준 상대 변환), result = a∘rel^t
  ;;   수정: 원본의 'rel.real.w < 0.9 일 때만 스크류, 아니면 Lerp' 분기를 없애고 모든 각도에서 스크류를 쓴다
  ;;         (회전이 거의 없으면 $toScrew 의 순수 이동 극한). 회전각은 acos 대신 atan2 로 구해 작은 각에서도 정확하다.
  ;;   dbg >= 0 이면 scLerp_debug 의 rp, rb, rl 을 16B 간격으로 저장
  (func $sclerp (param $out i32) (param $dbg i32) (param $a i32) (param $b i32) (param $t f32)
    (local $ar v128) (local $ad v128) (local $br v128) (local $bd v128) (local $cr v128) (local $cd v128)
    (local $o f32) (local $dd f32) (local $l v128) (local $m v128) (local $qr v128) (local $qd v128)
    (local $p v128)
    (local.set $ar (v128.load (local.get $a)))
    (local.set $ad (v128.load offset=16 (local.get $a)))
    (local.set $br (v128.load (local.get $b)))
    (local.set $bd (v128.load offset=16 (local.get $b)))
    ;; 최단 경로
    (if (f32.lt (call $dot4v (local.get $ar) (local.get $br)) (f32.const 0))
      (then
        (local.set $br (f32x4.neg (local.get $br)))
        (local.set $bd (f32x4.neg (local.get $bd)))))
    ;; rel = conj0(a)∘b
    (local.set $cr (call $dqMulReal (call $qconjv (local.get $ar)) (local.get $br)))
    (local.set $cd (call $dqMulDual (call $qconjv (local.get $ar)) (call $qconjv (local.get $ad)) (local.get $br) (local.get $bd)))
    ;; 스크류 파라미터 (스크래치: out 위치를 임시로 사용하지 않도록 지역 메모리 대신 레지스터로 계산)
    (call $toScrew (i32.const 3072) (local.get $cr) (local.get $cd))
    (local.set $o (f32.mul (f32.load (i32.const 3072)) (local.get $t)))
    (local.set $dd (f32.mul (f32.load (i32.const 3076)) (local.get $t)))
    (local.set $l (v128.load (i32.const 3088)))
    (local.set $m (v128.load (i32.const 3104)))
    ;; rel^t
    (call $fromScrew (i32.const 3072) (local.get $o) (local.get $dd) (local.get $l) (local.get $m))
    (local.set $qr (v128.load (i32.const 3072)))
    (local.set $qd (v128.load (i32.const 3088)))
    ;; result = a∘rel^t
    (call $storeDq (local.get $out)
      (call $dqMulReal (local.get $ar) (local.get $qr))
      (call $dqMulDual (local.get $ar) (local.get $ad) (local.get $qr) (local.get $qd)))
    (if (i32.ge_s (local.get $dbg) (i32.const 0))
      (then
        (local.set $p (call $cross3v (local.get $l) (local.get $m)))
        ;; rp: 스크류 축 위의 점, rb: 축 위 이동 시작점, rl: 축 위 이동 끝점 (모두 a 좌표계 → 월드)
        (call $store3 (local.get $dbg) (call $dqPointv (local.get $ar) (local.get $ad) (local.get $p)))
        (call $store3 (i32.add (local.get $dbg) (i32.const 16))
          (call $dqPointv (local.get $ar) (local.get $ad)
            (f32x4.sub (call $dqTransv (local.get $qr) (local.get $qd)) (f32x4.mul (local.get $l) (f32x4.splat (local.get $dd))))))
        (call $store3 (i32.add (local.get $dbg) (i32.const 32))
          (call $dqPointv (local.get $ar) (local.get $ad)
            (f32x4.add (local.get $p) (f32x4.mul (local.get $l) (f32x4.splat (local.get $dd)))))))))

  (func (export "dq_sclerp") (param $out i32) (param $a i32) (param $b i32) (param $t f32)
    (call $sclerp (local.get $out) (i32.const -1) (local.get $a) (local.get $b) (local.get $t)))

  (func (export "dq_sclerp_debug") (param $out i32) (param $dbg i32) (param $a i32) (param $b i32) (param $t f32)
    (call $sclerp (local.get $out) (local.get $dbg) (local.get $a) (local.get $b) (local.get $t)))
)
