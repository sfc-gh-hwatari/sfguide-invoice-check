// Wraps a route handler: JSON on success, a Japanese error message (never a stack) on failure.
import { BadRequest, NotFound } from '@/lib/ap';

export async function respond(fn: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await fn(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof BadRequest) return Response.json({ error: e.message }, { status: 400 });
    if (e instanceof NotFound) return Response.json({ error: e.message }, { status: 404 });
    console.error('[api]', e);
    return Response.json({ error: 'Snowflake からデータを取得できませんでした。しばらくしてから再読み込みしてください。' }, { status: 500 });
  }
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const j = await req.json();
    return typeof j === 'object' && j !== null ? (j as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
