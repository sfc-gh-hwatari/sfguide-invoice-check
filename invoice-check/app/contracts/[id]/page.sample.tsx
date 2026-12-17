// サンプル版の入口。中身は app/contracts/[id]/page.tsx と同じ。契約ごとに HTML を書き出す
import { ContractView } from '@/components/contract-view';
import snapshot from '@/lib/sample/snapshot.json';

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(snapshot.contractDetails).map((id) => ({ id }));
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContractView contractId={id} />;
}
