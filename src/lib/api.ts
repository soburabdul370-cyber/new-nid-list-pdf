import type { AuthUser, PdfVisibility } from '../types';

// Keep auth token strictly in JS memory (never localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (memoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message = (data && typeof data.error === 'string' && data.error) || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function uploadPdfInChunks(params: {
  file: File;
  title: string;
  visibility: PdfVisibility;
  description?: string;
  replacePdfId?: string;
  onProgress: (percent: number, stage: string) => void;
}): Promise<{ ok: boolean; pdf: unknown; report: unknown }> {
  params.onProgress(2, 'আপলোড সেশন প্রস্তুত হচ্ছে...');

  const init = await apiFetch<{ uploadId: string; chunkSizeBytes: number }>('/api/upload/init', {
    method: 'POST',
    body: JSON.stringify({ fileName: params.file.name, sizeBytes: params.file.size }),
  });

  const chunkSize = Math.max(512 * 1024, init.chunkSizeBytes || 2 * 1024 * 1024);
  const totalChunks = Math.max(1, Math.ceil(params.file.size / chunkSize));

  for (let i = 0; i < totalChunks; i++) {
    const start = i * chunkSize;
    const end = Math.min(params.file.size, start + chunkSize);
    const slice = params.file.slice(start, end);
    const form = new FormData();
    form.append('uploadId', init.uploadId);
    form.append('chunkIndex', String(i));
    form.append('chunk', slice, `part_${i}`);

    await apiFetch<{ ok: boolean }>('/api/upload/chunk', {
      method: 'POST',
      body: form,
    });

    const pct = Math.round(5 + ((i + 1) / totalChunks) * 70);
    params.onProgress(pct, `খণ্ড ${i + 1} / ${totalChunks} আপলোড সম্পন্ন`);
  }

  params.onProgress(82, 'PDF বিশ্লেষণ ও ইনডেক্স তৈরি হচ্ছে...');
  const completed = await apiFetch<{ ok: boolean; pdf: unknown; report: unknown }>('/api/upload/complete', {
    method: 'POST',
    body: JSON.stringify({
      uploadId: init.uploadId,
      totalChunks,
      fileName: params.file.name,
      title: params.title || params.file.name.replace(/\.pdf$/i, ''),
      visibility: params.visibility,
      description: params.description || '',
      replacePdfId: params.replacePdfId,
    }),
  });

  params.onProgress(100, 'বিশ্লেষণ ও ইনডেক্সিং সম্পন্ন!');
  return completed;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnNumber(value: number | string, enabled = true): string {
  const s = String(value);
  if (!enabled) return s;
  return s.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatBnDate(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function roleLabel(role: AuthUser['role']): string {
  switch (role) {
    case 'super_admin':
      return 'সুপার অ্যাডমিন';
    case 'admin':
      return 'অ্যাডমিন';
    case 'reviewer':
      return 'যাচাইকারী';
    default:
      return 'ভিউয়ার';
  }
}
