// サンプル版の入口。中身は app/invoices/[id]/page.tsx と同じ。書類ごとに HTML を書き出す
import { InvoiceView } from '@/components/invoice-view';
import snapshot from '@/lib/sample/snapshot.json';

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(snapshot.invoices).map((id) => ({ id }));
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InvoiceView docId={id} />;
}
