// Tells the UI which providers have a key configured (never returns the keys).
export async function GET() {
  return Response.json({
    bodhan: Boolean(process.env.BODHAN_API_KEY),
    sarvam: Boolean(process.env.SARVAM_API_KEY),
  });
}
