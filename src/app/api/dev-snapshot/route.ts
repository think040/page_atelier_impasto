// 개발 전용: 렌더 캡처 PNG 를 .snapshots/ 에 저장 (렌더링 회귀 확인용). 배포 환경에서는 404.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export async function POST(req: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  const name = (new URL(req.url).searchParams.get("name") ?? "snap").replace(/[^a-z0-9_-]/gi, "");
  const dir = path.join(process.cwd(), ".snapshots");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${name}.png`);
  await writeFile(file, Buffer.from(await req.arrayBuffer()));
  return Response.json({ file });
}
