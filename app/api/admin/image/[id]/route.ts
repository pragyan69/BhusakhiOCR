import { readImage } from "@/lib/runs";

export async function GET(_req: Request, ctx: RouteContext<"/api/admin/image/[id]">) {
  const buf = await readImage((await ctx.params).id);
  if (!buf) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
}
