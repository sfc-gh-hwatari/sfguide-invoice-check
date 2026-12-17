'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  } catch {
    throw new ApiError('サーバーにつながりませんでした。ネットワークを確かめて、再読み込みしてください。', 0);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok) {
    const msg = (json as { error?: string } | null)?.error;
    throw new ApiError(msg && /[ぁ-んァ-ン一-龥]/.test(msg) ? msg : 'データを取得できませんでした。再読み込みしてください。', res.status);
  }
  return json as T;
}

/** GET /api/... (same origin; the sample build answers it in the browser) */
export function useApi<T>(path: string | null) {
  return useQuery<T, ApiError>({
    queryKey: [path],
    queryFn: () => call<T>(path as string),
    enabled: path !== null,
    staleTime: 30_000,
    retry: (count, err) => err.status >= 500 && count < 1,
  });
}

export function usePost<TBody, TRes>(path: string, invalidate: string[] = []) {
  const qc = useQueryClient();
  return useMutation<TRes, ApiError, TBody>({
    mutationFn: (body) => call<TRes>(path, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      for (const p of invalidate) qc.invalidateQueries({ queryKey: [p] });
    },
  });
}
