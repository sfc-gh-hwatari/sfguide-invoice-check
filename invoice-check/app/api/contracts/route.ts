import { getContracts } from '@/lib/ap';
import { respond } from '@/lib/api-route';

export const dynamic = 'force-dynamic';

export function GET() {
  return respond(getContracts);
}
