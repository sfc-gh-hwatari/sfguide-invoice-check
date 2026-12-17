'use client';

import { SfChip } from '@/components/bits';
import { Button } from '@/components/ui/button';
import { usePost } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { Draft, DraftAudience } from '@/lib/types';
import { Copy, LoaderCircle, Sparkles } from 'lucide-react';
import { useState } from 'react';

/** Drafts sometimes mark headings with Markdown bold (**…**): show them bold instead of the asterisks */
function DraftText({ text }: { text: string }) {
  const parts = text.replace(/^#{1,4}\s+/gm, '').split(/(\*\*[^*\n]+\*\*)/g);
  return <>{parts.map((p, i) => (/^\*\*[^*\n]+\*\*$/.test(p) ? <b key={i}>{p.slice(2, -2)}</b> : p))}</>;
}

/** AI_COMPLETE で、指摘ごとに取引先への確認・課長への報告の下書きを作る（送信はしない） */
export function DraftBox({ docId, code }: { docId: string; code: string }) {
  const post = usePost<{ docId: string; checkCode: string; audience: DraftAudience }, Draft>('/api/drafts');
  const [audience, setAudience] = useState<DraftAudience | null>(null);
  const [copied, setCopied] = useState(false);
  const ask = (a: DraftAudience) => {
    setAudience(a);
    setCopied(false);
    post.mutate({ docId, checkCode: code, audience: a });
  };
  const vendorLabel = code === 'BANK' ? '電話で確認するときのメモ' : '取引先への確認メール';
  return (
    <div className="mt-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11.5px]" disabled={post.isPending} onClick={() => ask('vendor')}>
          <Sparkles className="h-3 w-3" />{vendorLabel}の下書き
        </Button>
        <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11.5px]" disabled={post.isPending} onClick={() => ask('approver')}>
          <Sparkles className="h-3 w-3" />課長への報告メモの下書き
        </Button>
        <SfChip>AI_COMPLETE（claude-sonnet-4-5）</SfChip>
      </div>
      {audience && (
        <div className={cn('mt-2 rounded-md border border-dashed bg-card px-3 py-2.5 text-[13px] leading-relaxed')} aria-live="polite">
          {post.isPending ? (
            <div className="flex items-center gap-2 text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" />照合の結果をもとに下書きを作っています…</div>
          ) : post.error ? (
            <div className="text-stamp" role="alert">{post.error.message}</div>
          ) : post.data ? (
            <>
              <div className="whitespace-pre-wrap"><DraftText text={post.data.text} /></div>
              <div className="mt-2 flex items-center gap-2 border-t pt-2 text-[11px] text-muted-foreground">
                <span className="flex-1">下書きです。送信はしません。内容を確かめてから、メールや電話で使ってください。</span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
                  onClick={() => { navigator.clipboard?.writeText(post.data.text).then(() => setCopied(true), () => setCopied(false)); }}
                >
                  <Copy className="h-3 w-3" />{copied ? 'コピーしました' : 'コピー'}
                </button>
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
