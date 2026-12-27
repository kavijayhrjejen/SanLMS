import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../src/server/app.js';

const app = createApiApp();

type VercelRequest = IncomingMessage & {
  url?: string;
  body?: unknown;
  _body?: boolean;
  readableEnded?: boolean;
};

/**
 * Vercel Serverless Function catch-all entry point for all /api/* routes.
 * Normalizes rewritten ?__path=... query params back to /api/<path> while
 * preserving original query parameters and multipart/JSON request bodies.
 */
export default function handler(req: VercelRequest, res: ServerResponse) {
  const rawUrl = req.url || '/api';

  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__path');

    if (rewrittenPath !== null) {
      parsed.searchParams.delete('__path');
      const cleanedSubpath = rewrittenPath.replace(/^\/+/, '');
      const remainingQuery = parsed.searchParams.toString();
      req.url = `/api/${cleanedSubpath}${remainingQuery ? `?${remainingQuery}` : ''}`;
    } else if (!parsed.pathname.startsWith('/api')) {
      const remainingQuery = parsed.searchParams.toString();
      req.url = `/api${parsed.pathname.startsWith('/') ? '' : '/'}${parsed.pathname}${
        remainingQuery ? `?${remainingQuery}` : ''
      }`;
    }
  } catch {
    // Keep original req.url if URL parsing fails
  }

  // If the serverless runtime already consumed the body stream and populated req.body,
  // inform Express body-parser so it does not hang waiting on an ended stream.
  if (req.readableEnded && req.body !== undefined) {
    req._body = true;
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
