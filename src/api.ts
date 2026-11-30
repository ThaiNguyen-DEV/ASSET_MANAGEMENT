import type { Asset, WarrantyCase, WarrantyOverviewCase, WarehouseIssue, WarehouseItem } from './types';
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
  createAssetCopies(asset: Asset, count: number) {
    return request<Asset[]>('/assets/bulk', { method: 'POST', body: JSON.stringify({ ...asset, count }) });
  },
  listWarrantyCases(assetId: string) {
    return request<WarrantyCase[]>(`/assets/${encodeURIComponent(assetId)}/warranty-cases`);
  },
  listWarrantyOverview() {
    return request<WarrantyOverviewCase[]>('/warranty-cases');
  },
  createWarrantyCase(assetId: string, entry: Pick<WarrantyCase, 'sentDate' | 'provider' | 'issue' | 'notes'>) {
    return request<WarrantyCase>(`/assets/${encodeURIComponent(assetId)}/warranty-cases`, { method: 'POST', body: JSON.stringify(entry) });
  },
  returnWarrantyCase(assetId: string, caseId: string, entry: Pick<WarrantyCase, 'returnedDate' | 'resolution' | 'notes'>) {
    return request<WarrantyCase>(`/assets/${encodeURIComponent(assetId)}/warranty-cases/${encodeURIComponent(caseId)}`, { method: 'PATCH', body: JSON.stringify(entry) });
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
  addCatalog(kind: CatalogKind, name: string, categoryGroup?: string) {
    return request<{ name: string }>(`/catalogs/${kind}`, { method: 'POST', body: JSON.stringify({ name, categoryGroup }) });
  },
  renameCatalog(kind: CatalogKind, oldName: string, newName: string) {
    return request<{ name: string }>(`/catalogs/${kind}`, { method: 'PATCH', body: JSON.stringify({ oldName, newName }) });
  },
  deleteCatalog(kind: CatalogKind, name: string) {
    return request<{ deleted: boolean }>(`/catalogs/${kind}/delete`, { method: 'POST', body: JSON.stringify({ name }) });
  },
  listWarehouse() {
    return request<WarehouseItem[]>('/warehouse');
  },
  getWarehouseItem(id: string) {
    return request<WarehouseItem>(`/warehouse/${encodeURIComponent(id)}`);
  },
  addWarehouseStock(item: Omit<WarehouseItem, 'id'>) {
    return request<WarehouseItem>('/warehouse', { method: 'POST', body: JSON.stringify(item) });
  },
  updateWarehouseItem(item: WarehouseItem) {
    return request<WarehouseItem>(`/warehouse/${encodeURIComponent(item.id)}`, { method: 'PUT', body: JSON.stringify(item) });
  },
  deleteWarehouseItem(id: string) {
    return request<void>(`/warehouse/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  importWarehouse(items: Omit<WarehouseItem, 'id'>[]) {
    return request<{ imported: number }>('/warehouse/import', { method: 'POST', body: JSON.stringify({ items }) });
  },
  listWarehouseIssues(includeImages = false) {
    return request<WarehouseIssue[]>(`/warehouse-issues${includeImages ? '?include_images=true' : ''}`);
  },
  issueWarehouseItem(id: string, entry: { count: number; recipientName: string; department: string; location: string; inUseDate: string }) {
    return request<WarehouseIssue>(`/warehouse/${encodeURIComponent(id)}/issue`, { method: 'POST', body: JSON.stringify(entry) });
  },
};
