export function formatVnd(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const isGroupedInteger = /^[+-]?\d{1,3}([.,]\d{3})+$/.test(raw);
  const normalized = isGroupedInteger ? raw.replace(/[.,]/g, '') : raw.replace(/,/g, '');
  const amount = Number(normalized);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(amount)
    : raw;
}
