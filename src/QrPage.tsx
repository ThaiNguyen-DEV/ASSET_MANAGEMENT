import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer, QrCode, Search } from 'lucide-react';
import QRCode from 'qrcode';
import type { Asset } from './types';
import type { Catalogs } from './service';

type Props = { assets: Asset[]; catalogs: Catalogs };
type DateFilter = 'all' | 'today' | 'custom';
const dateKey = (value?: string) => value ? new Date(value).toLocaleDateString('en-CA') : '';
const todayKey = () => new Date().toLocaleDateString('en-CA');

export default function QrPage({ assets, catalogs }: Props) {
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [category, setCategory] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [customDate, setCustomDate] = useState('');

  const labeledAssets = assets.filter(asset => asset.labelRequired !== false);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return labeledAssets.filter(asset => {
      const matchesQuery = !term || [asset.name, asset.assetCode, asset.model, asset.category]
        .some(value => value.toLocaleLowerCase().includes(term));
      const matchesDate = dateFilter === 'all' || (dateFilter === 'today'
        ? dateKey(asset.createdAt) === todayKey()
        : dateKey(asset.createdAt) === customDate);
      return matchesQuery && matchesDate && (!department || asset.department === department)
        && (!category || asset.category === category);
    });
  }, [labeledAssets, query, dateFilter, customDate, department, category]);

  return <>
    <div className="welcome"><div><small>NHẬN DIỆN</small><h1>Mã thiết bị & QR Code</h1><p>Lọc theo ngày thêm, bộ phận hoặc phân loại để in đúng tem cần dùng.</p></div>
      <button className="outline" disabled={!filtered.length} onClick={() => window.print()}><Printer />In {filtered.length} tem</button>
    </div>
    <section className="card qr-page-toolbar">
      <div className="filters qr-page-filters"><Search /><input placeholder="Tìm tên thiết bị, mã thiết bị, model..." value={query} onChange={event => setQuery(event.target.value)} />
        <select value={dateFilter} onChange={event => setDateFilter(event.target.value as DateFilter)}><option value="all">Tất cả ngày thêm</option><option value="today">Thêm hôm nay</option><option value="custom">Chọn ngày</option></select>
        {dateFilter === 'custom' && <input aria-label="Ngày thêm thiết bị" type="date" value={customDate} onChange={event => setCustomDate(event.target.value)} />}
        <select value={department} onChange={event => setDepartment(event.target.value)}><option value="">Tất cả bộ phận</option>{catalogs.departments.map(value => <option key={value}>{value}</option>)}</select>
        <select value={category} onChange={event => setCategory(event.target.value)}><option value="">Tất cả phân loại</option>{catalogs.categories.map(value => <option key={value}>{value}</option>)}</select>
        <span>{filtered.length} / {labeledAssets.length} thiết bị cần dán nhãn</span>
      </div>
    </section>
    {filtered.length ? <div className="qrgrid">{filtered.map(asset => <QrCard key={asset.id} asset={asset} />)}</div>
      : <section className="card qr-page-empty"><QrCode /><b>Không có thiết bị khớp bộ lọc</b><span>Chọn khoảng ngày khác hoặc xóa bớt bộ lọc.</span></section>}
  </>;
}

function QrCard({ asset }: { asset: Asset }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(`${window.location.origin}/asset/${asset.token}`, { width: 144, margin: 1, errorCorrectionLevel: 'M' })
      .then(value => { if (active) setImage(value); }).catch(() => { if (active) setImage(''); });
    return () => { active = false; };
  }, [asset.token]);
  const code = asset.assetCode || asset.labelCode;
  return <article className="card qritem">
    {image ? <img className="qr-code-image" src={image} alt={`QR Code ${asset.name}`} /> : <div className="qr-placeholder"><QrCode size={40} /></div>}
    <b className="qr-asset-name" title={asset.name}>{asset.name || 'Thiết bị chưa có tên'}</b>
    <small className="qr-code-label">MÃ THIẾT BỊ</small><code className="qr-asset-code">{code || 'Chưa cấp mã thiết bị'}</code>
    <small className="qr-token">QR UUID · {asset.token.slice(0, 8)}…</small>
    <Link className="textbutton" to={`/asset/${asset.token}`}>Chi tiết ↗</Link>
  </article>;
}
