// 기본 공유 이미지(public/og-default.jpg, 1200×630) — 히어로 원화를 가운데 기준으로 잘라 만든다.
// 카카오톡·페이스북 등이 WebP 를 못 읽는 경우가 있어 JPEG 로 만든다.
import sharp from "sharp";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const src = fileURLToPath(new URL("public/art/hero/color.webp", root));
const out = fileURLToPath(new URL("public/og-default.jpg", root));
await sharp(src).resize(1200, 630, { fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toFile(out);
console.log("og-default.jpg 생성");
