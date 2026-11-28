// wasm/*.wat → public/wasm/*.wasm  (wabt 의 wat2wasm, SIMD 활성)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import wabtInit from "wabt";

const SRC = "wasm";
const OUT = join("public", "wasm");
mkdirSync(OUT, { recursive: true });

const wabt = await wabtInit();
for (const file of readdirSync(SRC).filter((f) => f.endsWith(".wat"))) {
  const src = join(SRC, file);
  const dst = join(OUT, basename(file, ".wat") + ".wasm");
  if (existsSync(dst) && statSync(dst).mtimeMs > statSync(src).mtimeMs && !process.argv.includes("--force")) {
    continue;
  }
  const mod = wabt.parseWat(file, readFileSync(src, "utf8"), { simd: true });
  mod.validate();
  const { buffer } = mod.toBinary({ log: false });
  writeFileSync(dst, buffer);
  mod.destroy();
  console.log(`[wasm] ${src} → ${dst} (${buffer.byteLength} B)`);
}
