import "server-only";

import { z } from "zod";

// 서버 전용 비밀 환경 변수. `server-only` 덕분에 클라이언트 코드에서 import 하면 빌드가 실패한다.
// 기능(단계)별로 처음 쓸 때만 검사한다 → 아직 안 넣은 Mux·토스 키 때문에 로그인이 막히지 않는다.

function lazyEnv<S extends z.ZodType>(name: string, schema: S): () => z.infer<S> {
  let value: z.infer<S> | undefined;
  return () => {
    if (value === undefined) {
      const parsed = schema.safeParse(process.env);
      if (!parsed.success) {
        throw new Error(`서버 환경 변수(${name})가 올바르지 않습니다: ${z.prettifyError(parsed.error)}`);
      }
      value = parsed.data;
    }
    return value;
  };
}

export const supabaseServerEnv = lazyEnv(
  "Supabase",
  z.object({ SUPABASE_SERVICE_ROLE_KEY: z.string().min(1) }),
);

// ── Mux (3-4) — 기능별로 나눠서 검사 (업로드만 시험할 때 서명 키가 없어도 동작하도록) ──
export const muxApiEnv = lazyEnv(
  "Mux API",
  z.object({ MUX_TOKEN_ID: z.string().min(1), MUX_TOKEN_SECRET: z.string().min(1) }),
);
export const muxWebhookEnv = lazyEnv("Mux Webhook", z.object({ MUX_WEBHOOK_SECRET: z.string().min(1) }));
export const muxSigningEnv = lazyEnv(
  "Mux Signing",
  z.object({ MUX_SIGNING_KEY_ID: z.string().min(1), MUX_SIGNING_PRIVATE_KEY: z.string().min(1) }),
);

/** Mux 키가 들어 있는지 (값 검증 없이 존재만) — 화면 안내용 */
export function muxConfigured(): { api: boolean; signing: boolean; webhook: boolean } {
  return {
    api: Boolean(process.env.MUX_TOKEN_ID && process.env.MUX_TOKEN_SECRET),
    signing: Boolean(process.env.MUX_SIGNING_KEY_ID && process.env.MUX_SIGNING_PRIVATE_KEY),
    webhook: Boolean(process.env.MUX_WEBHOOK_SECRET),
  };
}

// ── 토스페이먼츠 (3-5) — 결제위젯 시크릿 키 (test_gsk_… / 운영 live_gsk_…) ──
export const tossEnv = lazyEnv("Toss", z.object({ TOSS_SECRET_KEY: z.string().min(1) }));
