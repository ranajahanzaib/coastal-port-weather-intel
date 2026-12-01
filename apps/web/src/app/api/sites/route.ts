export async function GET() {
  const base = process.env.HARBOURSCOPE_API_URL;
  if (!base) return Response.json({ error: "The local Go analysis service is not configured." }, { status: 503 });
  try {
    const response = await fetch(`${base}/api/v1/sites`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return new Response(response.body, { status: response.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "The Go site registry is unavailable." }, { status: 502 });
  }
}
