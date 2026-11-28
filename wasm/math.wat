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
;;  초월함수(sin/cos/acos/tan)는 wasm 에 명령이 없으므로 JS Math 를 import 한다.
;;  빌드: node scripts/build-wasm.mjs  (wabt wat2wasm, SIMD 활성)
;; ─────────────────────────────────────────────────────────────────────────────
(module
  (import "env" "sin" (func $sin (param f32) (result f32)))
  (import "env" "cos" (func $cos (param f32) (result f32)))
  (import "env" "acos" (func $acos (param f32) (result f32)))
  (import "env" "tan" (func $tan (param f32) (result f32)))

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

  ;; 축-각 회전 (axis 는 정규화되어 있어야 함)
  (func (export "quat_axis_angle") (param $out i32) (param $axis i32) (param $angle f32)
    (v128.store (local.get $out)
      (f32x4.replace_lane 3
        (f32x4.mul (call $load3 (local.get $axis)) (f32x4.splat (call $sin (f32.mul (local.get $angle) (f32.const 0.5)))))
        (call $cos (f32.mul (local.get $angle) (f32.const 0.5))))))

  (func (export "quat_look_rotation") (param $out i32) (param $forward i32) (param $up i32)
    (v128.store (local.get $out) (call $lookRotv (call $load3 (local.get $forward)) (call $load3 (local.get $up)))))

  ;; 구면 선형 보간 (최단 경로). 각이 매우 작으면 nlerp
  (func (export "quat_slerp") (param $out i32) (param $a i32) (param $b i32) (param $t f32)
    (local $qa v128) (local $qb v128) (local $d f32) (local $th f32) (local $s f32) (local $wa f32) (local $wb f32) (local $r v128)
    (local.set $qa (v128.load (local.get $a)))
    (local.set $qb (v128.load (local.get $b)))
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
    (v128.store (local.get $out)
      (f32x4.div (local.get $r) (f32x4.splat (f32.sqrt (call $dot4v (local.get $r) (local.get $r)))))))
)
