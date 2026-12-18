import { emitLiveSync, inferSyncScopeFromUrl } from '../utils/liveSync';

let csrfToken = '';

export function setCsrfToken(token: string): void {
  if (token) csrfToken = token;
}

export function getCsrfToken(): string {
  return csrfToken;
}

export class ApiError extends Error {
  status: number;
  errors: Record<string, string>;

  constructor(message: string, status: number, errors: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export async function apiGet<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (data && typeof data.csrf_token === 'string') {
    setCsrfToken(data.csrf_token);
  }
  if (!res.ok || data?.ok === false) {
    throw new ApiError(data?.message || `请求失败 (${res.status})`, res.status, data?.errors || {});
  }
  if (!url.includes('/chat/') && !url.includes('/voice/') && !url.includes('/translate')) {
    emitLiveSync(inferSyncScopeFromUrl(url));
  }
  return data as T;
}

export async function apiPostJson<T>(url: string, body: unknown, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'POST'): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: method === 'DELETE' ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (data && typeof data.csrf_token === 'string') {
    setCsrfToken(data.csrf_token);
  }
  if (!res.ok || data?.ok === false) {
    throw new ApiError(data?.message || `请求失败 (${res.status})`, res.status, data?.errors || {});
  }
  if (!url.includes('/chat/') && !url.includes('/voice/') && !url.includes('/translate')) {
    emitLiveSync(inferSyncScopeFromUrl(url));
  }
  return data as T;
}

export async function apiDelete<T>(url: string): Promise<T> {
  return apiPostJson<T>(url, null, 'DELETE');
}

export async function apiPostMultipart<T>(
  url: string,
  payload: unknown,
  files: File | File[] | null
): Promise<T> {
  const fd = new FormData();
  fd.append('payload', JSON.stringify(payload));
  if (Array.isArray(files)) {
    for (const f of files) {
      fd.append('receipts[]', f);
    }
  } else if (files) {
    fd.append('receipt', files);
  }
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: fd,
  });
  const data = await res.json().catch(() => ({}));
  if (data && typeof data.csrf_token === 'string') {
    setCsrfToken(data.csrf_token);
  }
  if (!res.ok || data?.ok === false) {
    throw new ApiError(data?.message || `提交失败 (${res.status})`, res.status, data?.errors || {});
  }
  emitLiveSync(inferSyncScopeFromUrl(url));
  return data as T;
}
