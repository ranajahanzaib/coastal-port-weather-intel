export async function GET(request: Request) {
  const base = process.env.HARBOURSCOPE_API_URL;
  if (!base) return Response.json({ error: "The local Go analysis service is not configured. Start the workspace with `make dev`." }, { status: 503 });
  try {
    const source = new URL(request.url);
    const response = await fetch(`${base}/api/v1/analysis${source.search}`, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
    return new Response(response.body, {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") ?? "application/json; charset=utf-8",
        ...(response.headers.get("content-disposition") ? { "content-disposition": response.headers.get("content-disposition")! } : {}),
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "The Go analysis service is unavailable." }, { status: 502 });
  }
}
