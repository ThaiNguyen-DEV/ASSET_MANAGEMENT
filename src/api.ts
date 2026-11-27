import type { Asset } from './types';
import type { CatalogKind, Catalogs } from './service';

const TOKEN_KEY = 'caro-admin-token';
const API_ROOT = '/api';

type LoginResult = { access_token: string; token_type: string; expires_in: number };

async function request<T>(path: string, options: RequestInit = {}, token = getToken()): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API_ROOT}${path}`, { ...options, headers });
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = await response.json() as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch { /* Keep HTTP fallback. */ }
    throw new Error(detail);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export const apiService = {
  token: getToken,
  async login(username: string, password: string) {
    const result = await request<LoginResult>('/auth/login', {
      method: 'POST', body: JSON.stringify({ username, password }),
    }, '');
    localStorage.setItem(TOKEN_KEY, result.access_token);
    return result;
  },
  logout() {
    localStorage.removeItem(TOKEN_KEY);
  },
  listAssets() {
    return request<Asset[]>('/assets');
  },
  publicAsset(token: string) {
    return request<Asset>(`/assets/public/${encodeURIComponent(token)}`, {}, '');
  },
  saveAsset(asset: Asset, create: boolean) {
    const path = create ? '/assets' : `/assets/${encodeURIComponent(asset.id)}`;
    return request<Asset>(path, { method: create ? 'POST' : 'PUT', body: JSON.stringify(asset) });
  },
  deleteAsset(id: string) {
    return request<void>(`/assets/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  importAssets(mode: string, assets: Asset[]) {
    return request<{ added: number; updated: number; skipped: number }>('/assets/import', {
      method: 'POST', body: JSON.stringify({ mode, assets }),
    });
  },
  listCatalogs() {
    return request<Catalogs>('/catalogs');
  },
  addCatalog(kind: CatalogKind, name: string) {
    return request<{ name: string }>(`/catalogs/${kind}`, { method: 'POST', body: JSON.stringify({ name }) });
  },
  renameCatalog(kind: CatalogKind, oldName: string, newName: string) {
    return request<{ name: string }>(`/catalogs/${kind}`, { method: 'PATCH', body: JSON.stringify({ oldName, newName }) });
  },
  deleteCatalog(kind: CatalogKind, name: string) {
    return request<{ deleted: boolean }>(`/catalogs/${kind}/delete`, { method: 'POST', body: JSON.stringify({ name }) });
  },
};
