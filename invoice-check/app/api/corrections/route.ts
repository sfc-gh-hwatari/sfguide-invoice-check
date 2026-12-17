import { correct } from '@/lib/ap';
import { body, respond } from '@/lib/api-route';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const b = await body(req);
  return respond(() => correct(b));
}
