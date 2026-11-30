import { useEffect, useState } from 'react';
import { apiService } from './api';

type QuantityEvent = {
  id: string;
  quantityBefore: number | null;
  quantityAfter: number;
  eventType: 'initial' | 'baseline' | 'change';
  changedAt: string;
};

type Props = { assetId: string; notify: (message: string) => void };

const formatDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date);
};

export default function QuantityHistory({ assetId, notify }: Props) {
  const [events, setEvents] = useState<QuantityEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiService.listQuantityHistory(assetId)
      .then(items => { if (active) setEvents(items); })
      .catch(error => { if (active) notify('Không tải được lịch sử số lượng: ' + (error as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [assetId]);

  return <section className="card quantity-history">
    <div className="sectionhead">
      <div><h3>Lịch sử thay đổi số lượng</h3><p>Lưu số lượng ban đầu và các lần điều chỉnh của hồ sơ này.</p></div>
    </div>
    {loading ? <p>Đang tải lịch sử…</p> : events.length ? <div className="quantity-history-list">
      {events.map(event => <article className="quantity-history-event" key={event.id}>
        <div><b>{event.eventType === 'change' ? 'Điều chỉnh số lượng' : event.eventType === 'baseline' ? 'Bắt đầu theo dõi số lượng' : 'Số lượng khi tạo thiết bị'}</b>
          <span>{event.eventType === 'change' && event.quantityBefore !== null ? `${event.quantityBefore.toLocaleString('vi-VN')} → ` : ''}{event.quantityAfter.toLocaleString('vi-VN')} cái</span>
        </div>
        <time dateTime={event.changedAt}>{formatDateTime(event.changedAt)}</time>
      </article>)}
    </div> : <p className="warranty-empty">Chưa có lịch sử số lượng.</p>}
  </section>;
}
