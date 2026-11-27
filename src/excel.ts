import type { Asset } from './types';

export type ExcelParseResult = {
  assets: Asset[];
  missingNames: number[];
  duplicates: number[];
};

const normalizeHeader = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/Đ/g, 'D')
  .toLowerCase()
  .trim();

const excelDateToIso = (value: unknown): string => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
    return [date.getUTCFullYear(), String(date.getUTCMonth() + 1).padStart(2, '0'), String(date.getUTCDate()).padStart(2, '0')].join('-');
  }
  const text = String(value ?? '').trim();
  if (!text || /^na$/i.test(text)) return text;
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const separated = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (separated) {
    const first = Number(separated[1]);
    const second = Number(separated[2]);
    const year = Number(separated[3]) < 100 ? 2000 + Number(separated[3]) : Number(separated[3]);
    const month = first > 12 ? second : second > 12 ? first : first;
    const day = first > 12 ? first : second > 12 ? second : second;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return text;
  return [parsed.getFullYear(), String(parsed.getMonth() + 1).padStart(2, '0'), String(parsed.getDate()).padStart(2, '0')].join('-');
};

const rowIdentity = (asset: Asset) => {
  if (asset.assetCode.trim()) return `code:${asset.assetCode.trim().toLocaleLowerCase()}`;
  return [asset.name, asset.department, asset.location, asset.model, asset.quantity]
    .map(value => String(value ?? '').trim().toLocaleLowerCase())
    .join('|');
};

export function parseExcelRows(rows: Record<string, unknown>[]): ExcelParseResult {
  const seen = new Set<string>();
  const missingNames: number[] = [];
  const duplicates: number[] = [];
  const assets = rows.map((sourceData, index) => {
    const entries = Object.entries(sourceData);
    const find = (...aliases: string[]): unknown => {
      const normalizedAliases = aliases.map(normalizeHeader);
      const match = entries.find(([header]) => normalizedAliases.some(alias => normalizeHeader(header).includes(alias)));
      return match?.[1] ?? '';
    };
    const findDate = (...aliases: string[]): unknown => {
      const normalizedAliases = aliases.map(normalizeHeader);
      const match = entries.find(([header]) => {
        const normalized = normalizeHeader(header);
        return normalized.startsWith('ngay ') && normalizedAliases.some(alias => normalized.includes(alias));
      });
      return match?.[1] ?? '';
    };
    const stringValue = (...aliases: string[]) => String(find(...aliases) ?? '').trim();
    const quantityValue = find('so luong', 'so hieu', 'serial');
    const unifiedCode = stringValue('ma tai san') || stringValue('dan nhan', 'ma nhan');
    const asset: Asset = {
      id: crypto.randomUUID(),
      token: crypto.randomUUID(),
      stt: stringValue('stt') || String(index + 1),
      name: stringValue('ten thiet bi', 'ten dung cu', 'dung cu', 'ten'),
      department: stringValue('bo phan'),
      location: stringValue('vi tri'),
      userTitle: stringValue('chuc danh'),
      assetCode: unifiedCode,
      model: stringValue('model'),
      quantity: typeof quantityValue === 'number' ? quantityValue : String(quantityValue ?? '').trim(),
      inUseDate: excelDateToIso(findDate('ngay dua', 'su dung')),
      invoiceDate: excelDateToIso(findDate('ngay xuat hoa don', 'ngay hoa don')),
      value: find('gia tri') as number | string,
      warranty: stringValue('thoi gian bao hanh', 'bao hanh'),
      labelCode: unifiedCode,
      category: stringValue('category', 'loai'),
      sourceData,
    };
    if (!asset.name) missingNames.push(index + 1);
    const identity = rowIdentity(asset);
    if (asset.name && seen.has(identity)) duplicates.push(index + 1);
    if (asset.name) seen.add(identity);
    return asset;
  });
  return { assets: assets.filter(asset => asset.name), missingNames, duplicates };
}

export function assetIdentity(asset: Asset): string {
  return rowIdentity(asset);
}

export function formatExcelPreviewValue(header: string, value: unknown): string {
  const normalized = normalizeHeader(header);
  if (normalized.includes('ngay') && (normalized.includes('su dung') || normalized.includes('hoa don'))) {
    const date = excelDateToIso(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return new Intl.DateTimeFormat('vi-VN').format(new Date(`${date}T00:00:00`));
  }
  return String(value ?? '');
}
