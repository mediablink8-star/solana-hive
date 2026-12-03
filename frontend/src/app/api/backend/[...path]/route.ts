export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const BACKEND_URL = (process.env.BACKEND_API_URL || '').replace(/\/+$/, '');

type RouteContext = { params: Promise<{ path: string[] }> };

async function proxy(request: Request, context: RouteContext) {
  const secret = process.env.BACKEND_API_SECRET;
  if (!BACKEND_URL) {
    return Response.json({ error: 'Backend proxy is missing BACKEND_API_URL.' }, { status: 503 });
  }
  if (!secret) {
    return Response.json({ error: 'Backend proxy is missing BACKEND_API_SECRET.' }, { status: 503 });
  }

  const { path = [] } = await context.params;
  const segments = path.map((part) => encodeURIComponent(part));
  const incomingUrl = new URL(request.url);
  const targetUrl = `${BACKEND_URL}/${segments.join('/')}${incomingUrl.search}`;
  const headers = new Headers();
  headers.set('Authorization', `Bearer ${secret}`);
  headers.set('Accept', request.headers.get('accept') || 'application/json');
  if (segments[0] === 'openbot') {
    const chatKey = request.headers.get('x-openbot-chat-key');
    if (chatKey) headers.set('X-OpenBot-Chat-Key', chatKey);
  }
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);

  const method = request.method.toUpperCase();
  const body = method === 'GET' || method === 'HEAD' ? undefined : await request.arrayBuffer();

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body,
      cache: 'no-store',
      redirect: 'manual',
    });
    const responseHeaders = new Headers();
    const upstreamType = upstream.headers.get('content-type');
    if (upstreamType) responseHeaders.set('Content-Type', upstreamType);
    responseHeaders.set('Cache-Control', 'no-store, max-age=0');
    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Backend request failed';
    return Response.json({ error: message }, { status: 502 });
  }
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
  proxy as OPTIONS,
};