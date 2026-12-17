// サンプル版（npm run build:try）の入口。中身は app/page.tsx と同じ（静的に書き出すため force-dynamic を外す）
import { InboxView } from '@/components/inbox-view';

export default function Page() {
  return <InboxView />;
}
