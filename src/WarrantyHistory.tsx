import { useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { apiService } from './api';
import type { WarrantyCase } from './types';
import { DateField } from './components/DateField';

type Props = { assetId: string; supplier: string; notify: (message: string) => void };
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const displayDate = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value || '—';
};

export default function WarrantyHistory({ assetId, supplier, notify }: Props) {
  const [cases, setCases] = useState<WarrantyCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [sentDate, setSentDate] = useState('');
  const [provider, setProvider] = useState('');
  const [issue, setIssue] = useState('');
  const [notes, setNotes] = useState('');
  const [returning, setReturning] = useState<WarrantyCase | null>(null);
  const [returnedDate, setReturnedDate] = useState('');
  const [resolution, setResolution] = useState('');
  const [returnNotes, setReturnNotes] = useState('');
  const activeCase = cases.find(item => item.status === 'sent');

  const refresh = async () => {
    setLoading(true);
    try {
      setCases(await apiService.listWarrantyCases(assetId));
    } catch (error) {
      notify('Không tải được lịch sử bảo hành / sửa chữa: ' + (error as Error).message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void refresh(); }, [assetId]);

  const startSend = () => {
    setSentDate(today()); setProvider(supplier); setIssue(''); setNotes(''); setSendOpen(true);
  };
  const submitSend = async (event: FormEvent) => {
    event.preventDefault();
    if (!sentDate || !issue.trim()) return;
    setSaving(true);
    try {
      await apiService.createWarrantyCase(assetId, { sentDate, provider, issue, notes });
      await refresh(); setSendOpen(false); notify('Đã ghi nhận gửi thiết bị đi bảo hành / sửa chữa');
    } catch (error) {
      notify('Không thể ghi nhận bảo hành / sửa chữa: ' + (error as Error).message);
    } finally { setSaving(false); }
  };
  const startReturn = (item: WarrantyCase) => {
    setReturning(item); setReturnedDate(today()); setResolution(''); setReturnNotes(item.notes);
  };
  const submitReturn = async (event: FormEvent) => {
    event.preventDefault();
    if (!returning || !returnedDate) return;
    setSaving(true);
    try {
      await apiService.returnWarrantyCase(assetId, returning.id, { returnedDate, resolution, notes: returnNotes });
      await refresh(); setReturning(null); notify('Đã cập nhật thiết bị nhận lại sau bảo hành / sửa chữa');
    } catch (error) {
      notify('Không thể cập nhật đợt bảo hành / sửa chữa: ' + (error as Error).message);
    } finally { setSaving(false); }
  };

  return <section className="card warranty-history">
    <div className="sectionhead">
      <div><h3>Lịch sử bảo hành / sửa chữa</h3><p>Lưu từng đợt bảo hành, sửa chữa, gửi và nhận lại thiết bị này.</p></div>
      {!activeCase && !sendOpen && <button type="button" className="primary" onClick={startSend}><Plus />Gửi bảo hành / sửa chữa</button>}
    </div>
    {sendOpen && <form className="warranty-event-form" onSubmit={submitSend}>
      <h4>Ghi nhận gửi bảo hành / sửa chữa</h4>
      <div className="warranty-form-grid">
        <label>Ngày gửi *<DateField value={sentDate} onChange={setSentDate} /></label>
        <label>Đơn vị bảo hành / sửa chữa<input readOnly value={provider} placeholder="Chưa khai báo trong hồ sơ thiết bị" /><small>Tự lấy từ thông tin thiết bị</small></label>
        <label className="wide">Lỗi / lý do gửi *<textarea required value={issue} onChange={event => setIssue(event.target.value)} rows={2} /></label>
        <label className="wide">Ghi chú<textarea value={notes} onChange={event => setNotes(event.target.value)} rows={2} /></label>
      </div>
      <div className="buttons"><button type="button" className="outline" onClick={() => setSendOpen(false)}>Hủy</button><button className="primary" disabled={saving || !sentDate || !issue.trim()}>{saving ? 'Đang lưu…' : 'Lưu lần gửi'}</button></div>
    </form>}
    {activeCase && <div className="warranty-active-note"><b>Đang gửi bảo hành / sửa chữa</b><span>Gửi ngày {displayDate(activeCase.sentDate)}{activeCase.provider ? ' · ' + activeCase.provider : ''}</span></div>}
    {loading ? <p>Đang tải lịch sử…</p> : !cases.length && !sendOpen ? <p className="warranty-empty">Thiết bị chưa có lịch sử bảo hành / sửa chữa.</p> : <div className="warranty-case-list">
      {cases.map(item => <article className="warranty-case" key={item.id}>
        <div className="warranty-case-head"><div><b>{item.status === 'sent' ? 'Đợt bảo hành / sửa chữa đang mở' : 'Đợt bảo hành / sửa chữa đã hoàn tất'}</b><span className={'badge ' + (item.status === 'sent' ? 'soon' : 'returned')}>{item.status === 'sent' ? 'Đang gửi' : 'Đã nhận lại'}</span></div>
          {item.status === 'sent' && !returning && <button type="button" className="outline" onClick={() => startReturn(item)}>Ghi nhận nhận lại</button>}
        </div>
        <div className="warranty-case-details">
          <span><small>Ngày gửi</small>{displayDate(item.sentDate)}</span>
          {item.returnedDate && <span><small>Ngày nhận</small>{displayDate(item.returnedDate)}</span>}
          {item.provider && <span><small>Đơn vị</small>{item.provider}</span>}
          <span className="wide"><small>Lỗi / lý do</small>{item.issue || '—'}</span>
          {item.resolution && <span className="wide"><small>Kết quả xử lý</small>{item.resolution}</span>}
          {item.notes && <span className="wide"><small>Ghi chú</small>{item.notes}</span>}
        </div>
        {returning?.id === item.id && <form className="warranty-event-form" onSubmit={submitReturn}>
          <h4>Ghi nhận nhận lại thiết bị</h4>
          <div className="warranty-form-grid">
            <label>Ngày nhận lại *<DateField value={returnedDate} onChange={setReturnedDate} /></label>
            <label className="wide">Kết quả xử lý<textarea value={resolution} onChange={event => setResolution(event.target.value)} rows={2} placeholder="Mô tả sửa chữa / đổi thiết bị" /></label>
            <label className="wide">Ghi chú<textarea value={returnNotes} onChange={event => setReturnNotes(event.target.value)} rows={2} /></label>
          </div>
          <div className="buttons"><button type="button" className="outline" onClick={() => setReturning(null)}>Hủy</button><button className="primary" disabled={saving || !returnedDate}>{saving ? 'Đang lưu…' : 'Lưu nhận lại'}</button></div>
        </form>}
      </article>)}
    </div>}
  </section>;
}
