// 개발 전용: 관리자 렌더링 프리셋을 src/scene/presets/{scene}.json 에 저장한다 (빌드에 포함 → 커밋·배포로 반영).
// 배포 환경에서는 404.
import { writeFile } from "node:fs/promises";
import path from "node:path";

const SCENES = new Set(["hero", "gallery"]);
const COUNT = 5;

function valid(body: unknown): body is { version: number; active: number | null; slots: unknown[] } {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  if (typeof b.version !== "number" || !Array.isArray(b.slots) || b.slots.length !== COUNT) return false;
  if (!(b.active === null || (Number.isInteger(b.active) && (b.active as number) >= 0 && (b.active as number) < COUNT))) return false;
  return b.slots.every((s) => {
    if (s === null) return true;
    if (typeof s !== "object") return false;
    const o = s as Record<string, unknown>;
    return typeof o.name === "string" && o.name.length <= 40 && typeof o.savedAt === "string" && typeof o.data === "object" && o.data !== null;
  });
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const scene = new URL(req.url).searchParams.get("scene") ?? "";
  if (!SCENES.has(scene)) return new Response("bad scene", { status: 400 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("bad json", { status: 400 });
  }
  if (!valid(body)) return new Response("bad preset file", { status: 400 });
  const file = path.join(process.cwd(), "src", "scene", "presets", `${scene}.json`);
  await writeFile(file, JSON.stringify(body, null, 2) + "\n", "utf8");
  return Response.json({ file: path.relative(process.cwd(), file) });
}
