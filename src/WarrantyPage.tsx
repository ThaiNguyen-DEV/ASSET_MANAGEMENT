import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ShieldCheck } from 'lucide-react';
import { apiService } from './api';
import type { WarrantyOverviewCase } from './types';

const displayDate = (value: string) => {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value || '—';
};

export default function WarrantyPage() {
  const [cases, setCases] = useState<WarrantyOverviewCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | 'sent' | 'returned'>('all');

  useEffect(() => {
    let active = true;
    apiService.listWarrantyOverview()
      .then(items => { if (active) setCases(items); })
      .catch(reason => { if (active) setError((reason as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return cases.filter(item => {
      const matchesStatus = status === 'all' || item.status === status;
      const matchesQuery = !term || [item.assetName, item.assetCode, item.department, item.location,
        item.provider, item.issue, item.resolution].some(value => value.toLocaleLowerCase().includes(term));
      return matchesStatus && matchesQuery;
    });
  }, [cases, query, status]);

  const sentCount = cases.filter(item => item.status === 'sent').length;
  const returnedCount = cases.length - sentCount;

  return <>
    <div className="welcome">
      <div><small>THEO DÕI</small><h1>Bảo hành / Sửa chữa</h1><p>Theo dõi các đợt bảo hành, sửa chữa, nhận lại và kết quả xử lý thiết bị.</p></div>
    </div>
    <div className="stats warranty-stats">
      <div className="card stat"><div className="staticon"><ShieldCheck /></div><small>Tổng đợt bảo hành / sửa chữa</small><strong>{cases.length}</strong><span>Tất cả hồ sơ</span></div>
      <div className="card stat"><div className="staticon"><ShieldCheck /></div><small>Đang gửi</small><strong>{sentCount}</strong><span>Chưa nhận lại thiết bị</span></div>
      <div className="card stat"><div className="staticon"><ShieldCheck /></div><small>Đã nhận lại</small><strong>{returnedCount}</strong><span>Đã kết thúc đợt xử lý</span></div>
    </div>
    <section className="card warranty-page-card">
      <div className="filters warranty-page-filters">
        <Search aria-hidden="true" />
        <input placeholder="Tìm thiết bị, mã thiết bị, đơn vị..." value={query} onChange={event => setQuery(event.target.value)} />
        <select value={status} onChange={event => setStatus(event.target.value as typeof status)}>
          <option value="all">Tất cả trạng thái</option>
          <option value="sent">Đang gửi bảo hành / sửa chữa</option>
          <option value="returned">Đã nhận lại</option>
        </select>
        <span>{filtered.length} / {cases.length} đợt</span>
      </div>
      {error && <div className="warranty-page-error">Không tải được dữ liệu bảo hành / sửa chữa: {error}</div>}
      {loading ? <p className="warranty-page-state">Đang tải lịch sử bảo hành / sửa chữa...</p> : <div className="table-scroll">
        <table className="warranty-page-table">
          <thead><tr><th>THIẾT BỊ</th><th>BỘ PHẬN / VỊ TRÍ</th><th>NGÀY GỬI</th><th>ĐƠN VỊ</th><th>LÝ DO / KẾT QUẢ</th><th>TRẠNG THÁI</th><th>NGÀY NHẬN</th><th>HỒ SƠ</th></tr></thead>
          <tbody>{filtered.map(item => <tr key={item.id}>
            <td><b>{item.assetName}</b><small className="warranty-table-secondary">{item.assetCode || 'Chưa có mã thiết bị'}</small></td>
            <td>{[item.department, item.location].filter(Boolean).join(' · ') || '—'}</td>
            <td>{displayDate(item.sentDate)}</td>
            <td>{item.provider || '—'}</td>
            <td className="warranty-table-issue">{item.status === 'sent' ? item.issue || '—' : item.resolution || item.issue || '—'}</td>
            <td><span className={'badge ' + (item.status === 'sent' ? 'soon' : 'returned')}>{item.status === 'sent' ? 'Đang gửi' : 'Đã nhận lại'}</span></td>
            <td>{displayDate(item.returnedDate)}</td>
            <td><Link className="textbutton" to={'/asset/' + item.assetToken}>Chi tiết ↗</Link></td>
          </tr>)}
          {!filtered.length && <tr><td colSpan={8} className="empty">{cases.length ? 'Không có hồ sơ khớp bộ lọc.' : 'Chưa có lịch sử bảo hành / sửa chữa.'}</td></tr>}
          </tbody>
        </table>
      </div>}
    </section>
  </>;
}
