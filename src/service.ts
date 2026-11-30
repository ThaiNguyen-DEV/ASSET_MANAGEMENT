import type { Asset } from './types';

const KEY = 'caro-assets-v1';
const CATALOG_KEY = 'caro-catalogs-v1';
export type CatalogKind = 'departments' | 'locations' | 'categories' | 'categoryGroups';
export type Catalogs = Record<CatalogKind, string[]> & { categoryOptions?: Record<string, string[]> };

const emptyCatalogs: Catalogs = { departments: [], locations: [], categories: [], categoryGroups: [], categoryOptions: {} };

function makeAssetCode(asset: Asset): string {
  const department = String(asset.department || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return department ? `MRN-${department}-${String(asset.id || '').toUpperCase()}` : '';
}

export const assetService = {
  list(): Asset[] {
    try {
      const stored = JSON.parse(localStorage.getItem(KEY) || '[]') as (Asset & { serial?: string })[];
      let changed = false;
      const rows = stored.map(({ serial, ...asset }) => {
        const code = asset.assetCode || asset.labelCode || makeAssetCode(asset as Asset);
        if (asset.assetCode !== code || asset.labelCode !== code) changed = true;
        return { ...asset, assetCode: code, labelCode: code, quantity: asset.quantity ?? serial ?? '' } as Asset;
      });
      // Backfill legacy browser records once so existing assets show their unified code.
      if (changed) localStorage.setItem(KEY, JSON.stringify(rows));
      return rows;
    } catch {
      return [];
    }
  },
  save(rows: Asset[]) {
    localStorage.setItem(KEY, JSON.stringify(rows));
  },
  upsert(row: Asset) {
    const rows = this.list();
    const index = rows.findIndex((asset) => asset.id === row.id);
    if (index < 0) rows.unshift(row);
    else rows[index] = row;
    this.save(rows);
  },
  remove(id: string) {
    this.save(this.list().filter((asset) => asset.id !== id));
  },
};

export const catalogService = {
  list(): Catalogs {
    try {
      return { ...emptyCatalogs, ...JSON.parse(localStorage.getItem(CATALOG_KEY) || '{}') };
    } catch {
      return emptyCatalogs;
    }
  },
  save(value: Catalogs) {
    localStorage.setItem(CATALOG_KEY, JSON.stringify(value));
  },
  add(kind: CatalogKind, name: string) {
    const values = this.list();
    if (!values[kind].some((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase())) values[kind].push(name);
    this.save(values);
  },
  rename(kind: CatalogKind, oldName: string, newName: string) {
    const values = this.list();
    values[kind] = values[kind].map((item) => item === oldName ? newName : item);
    this.save(values);
  },
  remove(kind: CatalogKind, name: string) {
    const values = this.list();
    values[kind] = values[kind].filter((item) => item !== name);
    this.save(values);
  },
};
