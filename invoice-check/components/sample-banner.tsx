'use client';

import { PACK_PAGE, SAMPLE_MODE } from '@/lib/hosted';

/** サンプル版（ブラウザだけで動く版）でだけ出す案内 */
export function SampleBanner() {
  if (!SAMPLE_MODE) return null;
  return (
    <div className="border-b border-hl-edge/40 bg-hl-soft text-foreground">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-xs leading-relaxed sm:px-6">
        <span className="rounded border border-hl-edge/70 bg-card px-1.5 py-0.5 font-medium">サンプル版（ブラウザ内で動作）</span>
        <span className="w-full text-[11px] sm:w-auto sm:min-w-0 sm:flex-1 sm:text-xs">
          取引先・請求書・契約書・金額は架空のデータで、登録番号も実在しません。AI の出力は Live 版で一度生成したものを記録したサンプルで、「【サンプル】」と出ます。承認や修正はブラウザの中だけで、再読み込みで初期状態に戻ります。
        </span>
        <a href={PACK_PAGE} className="shrink-0 font-medium text-primary underline underline-offset-2 hover:opacity-80">
          説明ページ
        </a>
      </div>
    </div>
  );
}
