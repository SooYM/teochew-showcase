import type {
  AdminUser,
  Booth,
  BoothCategory,
  BoothZone,
  EventDay,
  EventItem,
  EventMetaMap,
  EventVenue,
  FaceCluster,
  GalleryPhoto,
} from '../types';

let csrfToken = '';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {});
  if (csrfToken && init?.method && init.method !== 'GET') {
    headers.set('X-CSRF-Token', csrfToken);
  }
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'Invalid server response' }));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  if (typeof data.csrf_token === 'string') {
    csrfToken = data.csrf_token;
  }
  return data as T;
}

export const api = {
  getCsrfToken: () => csrfToken,

  getSession: () =>
    requestJson<{ ok: true; csrf_token: string; admin: AdminUser | null }>('/api/session'),

  adminLogin: (email: string, password: string) =>
    requestJson<{ ok: true; admin: AdminUser; csrf_token: string }>('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),

  adminLogout: () =>
    requestJson<{ ok: true; csrf_token: string }>('/api/admin/logout', { method: 'POST' }),

  // Module 1: Booths
  getBooths: (params?: { category?: string; zone?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.zone) qs.set('zone', params.zone);
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{
      ok: true;
      categories: BoothCategory[];
      zones: BoothZone[];
      booths: Booth[];
    }>(`/api/booths${suffix}`);
  },

  createBooth: (payload: Record<string, unknown>) =>
    requestJson<{ ok: true; id: number; booth: Booth }>('/api/booths', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteBooth: (id: number) =>
    requestJson<{ ok: true }>(`/api/booths/${id}`, { method: 'DELETE' }),

  // Module 2: Events
  getEvents: (day?: string) => {
    const suffix = day ? `?day=${encodeURIComponent(day)}` : '';
    return requestJson<{
      ok: true;
      meta: EventMetaMap;
      days: EventDay[];
      venues: EventVenue[];
      events: EventItem[];
    }>(`/api/events${suffix}`);
  },

  createEvent: (payload: Record<string, unknown>) =>
    requestJson<{ ok: true; id: number }>('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteEvent: (id: number) =>
    requestJson<{ ok: true }>(`/api/events/${id}`, { method: 'DELETE' }),

  // Module 3: Photo Gallery & Facial Clustering
  getGallery: (params?: { sort?: string; cluster_id?: number }) => {
    const qs = new URLSearchParams();
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.cluster_id) qs.set('cluster_id', String(params.cluster_id));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{
      ok: true;
      clusters: FaceCluster[];
      photos: GalleryPhoto[];
    }>(`/api/gallery/photos${suffix}`);
  },

  uploadPhoto: (formData: FormData) =>
    requestJson<{ ok: true; photo_id: number; face_count: number; clusters: FaceCluster[] }>(
      '/api/gallery/photos',
      { method: 'POST', body: formData }
    ),

  searchByFace: (descriptor: number[]) =>
    requestJson<{ ok: true; matched_count: number; photos: GalleryPhoto[] }>(
      '/api/gallery/search-by-face',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ descriptor }),
      }
    ),

  renameCluster: (clusterId: number, label: string) =>
    requestJson<{ ok: true; clusters: FaceCluster[] }>(`/api/gallery/clusters/${clusterId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label }),
    }),

  deletePhoto: (photoId: number) =>
    requestJson<{ ok: true }>(`/api/gallery/photos/${photoId}`, { method: 'DELETE' }),

  // AI RAG Chatbot
  askChat: (question: string, lang: 'zh' | 'en', session_id: string) =>
    requestJson<{ ok: true; answer: string; sources: string[]; blocked: boolean }>('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, lang, session_id }),
    }),

  getChatHistory: (session_id: string) =>
    requestJson<{
      ok: true;
      messages: Array<{ id: number; question: string; answer: string; sources: string[]; created_at: string }>;
    }>(`/api/chat/history?session_id=${encodeURIComponent(session_id)}`),
};
