import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: { path?: string[] } };

async function proxy(request: NextRequest, context: RouteContext) {
  const backend = process.env.BACKEND_API_URL?.replace(/\/$/, "");
  const secret = process.env.BACKEND_API_SECRET;
  if (!backend || !secret || secret.length < 32) {
    return Response.json({ error: "Backend proxy is not configured. Set BACKEND_API_URL and BACKEND_API_SECRET in Vercel." }, { status: 503 });
  }

  const segments = context.params.path || [];
  const endpoint = segments.map(segment => encodeURIComponent(segment)).join("/");
  const target = `${backend}/${endpoint}${request.nextUrl.search}`;
  const headers = new Headers({ Authorization: `Bearer ${secret}`, Accept: "application/json" });
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.text(),
      cache: "no-store",
      signal: AbortSignal.timeout(20000)
    });
    const body = await upstream.arrayBuffer();
    return new Response(body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json",
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backend request failed";
    return Response.json({ error: message }, { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
