import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download } from 'lucide-react';
import { apiService } from './api';
import type { WarehouseIssue } from './types';
import { exportStyledReport, normalizeExcelImage } from './utils/excelExport';

export default function WarehouseHistoryPage({ notify }: { notify: (message: string) => void }) {
  const [issues, setIssues] = useState<WarehouseIssue[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiService.listWarehouseIssues().then(setIssues)
      .catch(error => notify('Không tải được lịch sử xuất kho: ' + (error as Error).message))
      .finally(() => setLoading(false));
  }, []);

  const exportHistory = () => {
    void apiService.listWarehouseIssues(true).then(exportRows => {
    return Promise.all(exportRows.map(async entry => normalizeExcelImage(entry.itemDetails.imageData || ''))).then(normalizedImages => {
    const columns = ['NGÀY XUẤT','TÊN HÀNG','DANH MỤC','PHÂN LOẠI','MODEL','SỐ LƯỢNG','ĐƠN VỊ TÍNH','NGƯỜI NHẬN','BỘ PHẬN','VỊ TRÍ SỬ DỤNG','NGÀY BẮT ĐẦU SỬ DỤNG','TỦ','TẦNG','NGĂN LƯU TRỮ','PACK','THÔNG SỐ','NHÀ CUNG CẤP','HÌNH ẢNH'];
    exportStyledReport({
      fileName: 'caro-lich-su-xuat-kho.xlsx', sheetName: 'Lịch sử xuất kho', title: 'LỊCH SỬ XUẤT THIẾT BỊ KHỎI KHO',
      subtitle: `Tổng số lượt xuất: ${exportRows.length}`, columns,
      widths: [24,32,34,22,20,15,15,30,22,26,24,18,16,22,18,42,30,24], imageColumnIndex: columns.length - 1,
      images: normalizedImages.map((data,rowIndex)=>({rowIndex,data})).filter(image=>image.data),
      rows: exportRows.map(entry => [
        entry.issuedAt ? new Date(entry.issuedAt).toLocaleString('vi-VN') : '', entry.itemName,
        entry.itemDetails.categoryGroup || '', entry.itemDetails.category || '', entry.itemDetails.model || '', entry.quantity, entry.unitName,
        entry.recipientName, entry.department, entry.location, entry.inUseDate,
        entry.itemDetails.cabinetName || '', entry.itemDetails.floorName || '', entry.itemDetails.storageSection || '',
        entry.itemDetails.packName || '', entry.itemDetails.specifications || '', entry.itemDetails.supplier || '', '',
      ]),
    });
    });
    }).catch(error => notify('Không thể xuất Excel lịch sử kho: ' + (error as Error).message));
  };

  return <>
    <div className="welcome"><div><small>QUẢN LÝ KHO</small><h1>Lịch sử xuất kho</h1><p>Theo dõi thiết bị, số lượng và người nhận qua từng lần xuất kho.</p></div>
      <div className="buttons"><Link className="outline warehouse-back" to="/warehouse"><ArrowLeft size={16}/>Quay lại Kho</Link><button className="outline" onClick={exportHistory} disabled={!issues.length}><Download/>Xuất Excel</button></div>
    </div>
    <section className="card warehouse-history-page"><div className="sectionhead"><div><h2>Các lượt xuất</h2><p>{issues.length} lượt · lịch sử vẫn được lưu nếu mặt hàng kho bị xóa.</p></div></div>
      <div className="table-scroll warehouse-history-scroll"><table className="asset-table warehouse-history-table"><thead><tr>{['NGÀY XUẤT','TÊN HÀNG','PHÂN LOẠI / MODEL','SỐ LƯỢNG','NGƯỜI NHẬN','BỘ PHẬN','VỊ TRÍ'].map(label=><th key={label}>{label}</th>)}</tr></thead>
        <tbody>{issues.map(entry=><tr key={entry.id}><td>{entry.issuedAt ? new Date(entry.issuedAt).toLocaleString('vi-VN') : '—'}</td><td><b>{entry.itemName}</b></td><td>{[entry.itemDetails.category,entry.itemDetails.model].filter(Boolean).join(' · ')||'—'}</td><td>{entry.quantity} {entry.unitName}</td><td>{entry.recipientName}</td><td>{entry.department || '—'}</td><td>{entry.location || '—'}</td></tr>)}
          {!loading&&!issues.length&&<tr><td className="empty" colSpan={7}>Chưa có lịch sử xuất kho.</td></tr>}{loading&&<tr><td className="empty" colSpan={7}>Đang tải lịch sử...</td></tr>}
        </tbody></table></div>
    </section>
  </>;
}
