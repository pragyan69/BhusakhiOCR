import { getRun, saveRun } from "@/lib/runs";

export async function GET(_req: Request, ctx: RouteContext<"/api/admin/runs/[id]">) {
  const run = await getRun((await ctx.params).id);
  return run ? Response.json(run) : Response.json({ error: "Not found" }, { status: 404 });
}

// Admin records their own verdict, used to measure how often the AI judge is right.
export async function PATCH(req: Request, ctx: RouteContext<"/api/admin/runs/[id]">) {
  const run = await getRun((await ctx.params).id);
  if (!run) return Response.json({ error: "Not found" }, { status: 404 });
  const { winner, note } = await req.json();
  if (winner === null) delete run.human;
  else if (["bodhan", "sarvam", "both-bad"].includes(winner))
    run.human = { winner, note: note ? String(note).slice(0, 1000) : undefined, at: new Date().toISOString() };
  else return Response.json({ error: "Invalid winner" }, { status: 400 });
  await saveRun(run);
  return Response.json(run);
}
