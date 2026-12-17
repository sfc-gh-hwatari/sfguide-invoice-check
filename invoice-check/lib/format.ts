// Display helpers (Japanese dates, yen, masking). Dates are plain 'YYYY-MM-DD' strings from Snowflake.
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

function parts(d: string) {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return { y, m, day, w: WEEK[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] };
}

/** 2026-12-10 -> 2026年12月10日（木） */
export function jpDate(d: string | null | undefined): string {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return '—';
  const p = parts(d);
  return `${p.y}年${p.m}月${p.day}日（${p.w}）`;
}

/** 2026-12-10 -> 12/10（木） */
export function md(d: string | null | undefined): string {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return '—';
  const p = parts(d);
  return `${p.m}/${p.day}（${p.w}）`;
}

/** 2026-12-01 09:12 -> 12/1（火）09:12 */
export function mdTime(d: string | null | undefined): string {
  if (!d) return '—';
  const t = d.slice(11, 16);
  return `${md(d)}${t ? ` ${t}` : ''}`;
}

/** 2027-01-10 -> 2027/1/10 */
export function ymd(d: string | null | undefined): string {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return '—';
  const p = parts(d);
  return `${p.y}/${p.m}/${p.day}`;
}

export function num(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return n.toLocaleString('ja-JP');
}

export function yen(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return `¥${Math.round(n).toLocaleString('ja-JP')}`;
}

/** 12,345,678 -> 1,235 万円 (for summary tiles) */
export function man(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  if (Math.abs(n) < 10000) return `${n.toLocaleString('ja-JP')} 円`;
  return `${Math.round(n / 10000).toLocaleString('ja-JP')} 万円`;
}

export function signedYen(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n) || n === 0) return '—';
  return `${n > 0 ? '+' : '−'}¥${Math.abs(Math.round(n)).toLocaleString('ja-JP')}`;
}

/** 1234567 -> ***4567 */
export function maskAccount(no: string | null | undefined): string {
  if (!no) return '—';
  return `${'*'.repeat(Math.max(0, no.length - 4))}${no.slice(-4)}`;
}

/** Values from the checks ('1200', '8%', 'D004（11/28 受領）'): plain integers get digit grouping */
export function fmtValue(v: string | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  return /^-?[1-9]\d{3,}$/.test(v) ? Number(v).toLocaleString('ja-JP') : v;
}

export function daysLabel(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  if (n < 0) return `${Math.abs(n)} 日前に経過`;
  if (n === 0) return '今日';
  return `あと ${n} 日`;
}
