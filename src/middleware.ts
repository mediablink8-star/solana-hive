import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || 'https://solana-hive-api.onrender.com';
const BACKEND_API_SECRET = process.env.BACKEND_API_SECRET;

export function middleware(request: NextRequest) {
  // Only handle /api/backend/* routes
  if (request.nextUrl.pathname.startsWith('/api/backend/')) {
    // Check if we have the secret
    if (!BACKEND_API_SECRET) {
      console.error('[Middleware] BACKEND_API_SECRET not configured');
      return new NextResponse(
        JSON.stringify({ error: 'Backend authentication not configured' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Build the backend URL
    const backendPath = request.nextUrl.pathname.replace('/api/backend', '');
    const backendUrl = `${BACKEND_URL}${backendPath}${request.nextUrl.search}`;

    // Clone the request headers and add the auth header
    const headers = new Headers(request.headers);
    headers.set('x-api-secret', BACKEND_API_SECRET);
    headers.set('Content-Type', 'application/json');

    // Forward the request to the backend
    return fetch(backendUrl, {
      method: request.method,
      headers,
      body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : undefined,
      // Don't forward these headers
      redirect: 'manual',
    }).then((response) => {
      // Create a new response with the backend's response
      const responseHeaders = new Headers(response.headers);
      // Remove problematic headers
      responseHeaders.delete('content-encoding');
      responseHeaders.delete('transfer-encoding');

      return new NextResponse(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    }).catch((error) => {
      console.error('[Middleware] Proxy error:', error);
      return new NextResponse(
        JSON.stringify({ error: 'Backend proxy error' }),
        { status: 502, headers: { 'Content-Type': 'application/json' } }
      );
    });
  }

  return NextResponse.next();
}

export const config = {
  matcher: '/api/backend/:path*',
};