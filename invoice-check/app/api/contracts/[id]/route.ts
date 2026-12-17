import { getContract } from '@/lib/ap';
import { respond } from '@/lib/api-route';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return respond(() => getContract(id));
}
