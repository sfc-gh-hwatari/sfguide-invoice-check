// Sample build only: answers same-origin /api/* requests in the browser (see lib/sample/api.ts).
// Imported by components/sample-install.tsx from app/layout.sample.tsx, before any screen fetches data.
import { SAMPLE_MODE } from '@/lib/hosted';

import { handleApi } from './api';

// AI の下書きと、照合をやり直す修正（Live 版では数秒〜十数秒）は少し待たせて、読み込み中の表示を見せる
const SLOW = /\/api\/(drafts|corrections)$/;

type W = Window & { __invoiceCheckSample?: boolean };

if (typeof window !== 'undefined' && SAMPLE_MODE && !(window as W).__invoiceCheckSample) {
  (window as W).__invoiceCheckSample = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.includes('/api/')) return original(input, init);
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    let body: unknown = {};
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = {};
      }
    }
    const res = handleApi(method, url.pathname.slice(url.pathname.indexOf('/api/')), body);
    await new Promise((r) => setTimeout(r, SLOW.test(url.pathname) ? 700 + Math.random() * 500 : 80));
    return new Response(JSON.stringify(res.json), {
      status: res.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
}
