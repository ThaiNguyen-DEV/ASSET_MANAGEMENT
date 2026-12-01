import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Boxes, Download, Edit2, Eye, FileSpreadsheet, PackagePlus, Search, Trash2, Truck, Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiService } from './api';
import type { WarehouseIssue, WarehouseItem } from './types';
import type { Catalogs } from './service';
import { exportStyledReport, extractEmbeddedImages, normalizeExcelImage } from './utils/excelExport';

type Props = { catalogs: Catalogs; refreshAssets?: () => Promise<void>; notify: (message: string) => void };
type ItemForm = Omit<WarehouseItem, 'id'>;
const emptyForm = (): ItemForm => ({ name: '', category: '', categoryGroup: '', model: '', supplier: '', cabinetName: '', floorName: '', storageSection: '', packName: '', specifications: '', notes: '', unitName: 'Cái', usageLocation: '', imageData: '', quantity: 1, value: '' });
const defaultIssue = () => ({ count: 1, recipientName: '', department: '', location: '', inUseDate: '' });
const warehouseColumns = [
  ['Tên hàng', 'name'], ['Danh mục', 'categoryGroup'], ['Phân loại', 'category'], ['Tủ nào', 'cabinetName'], ['Tầng nào', 'floorName'],
  ['Ngăn lưu trữ nào', 'storageSection'], ['Pack nào', 'packName'], ['Thông số', 'specifications'], ['Ghi chú', 'notes'],
  ['Nhà cung cấp', 'supplier'], ['Số lượng', 'quantity'], ['Đơn vị tính', 'unitName'],
  ['Vị trí sử dụng', 'usageLocation'], ['Đơn giá (VND)', 'value'], ['Hình ảnh', 'imageData'],
] as const;

const normalizeHeader = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]/g, '');
function parseWarehouseRows(rows: Record<string, unknown>[]): Omit<WarehouseItem, 'id'>[] {
  const aliases: Record<string, string[]> = {
    name: ['tenhang','tenthietbi','tenmathang','name'], categoryGroup: ['danhmuc','categorygroup','nhomdanhmuc'], category: ['phanloai','category'], cabinetName: ['tunao','tu','cabinet'],
    floorName: ['tangnao','tang','floor'], storageSection: ['nganluutrunao','nganluutru','ngan','section'],
    packName: ['packnao','pack'], specifications: ['thongso','specifications'], notes: ['ghichu','notes','note'], supplier: ['nhacungcap','supplier'],
    quantity: ['soluong','quantity'], unitName: ['donvitinh','unit'], usageLocation: ['vitrisudung','usageLocation'],
    value: ['dongia','dongiavnd','value'],
    imageData: ['hinhanh','anh','image','imagedata'],
  };
  return rows.flatMap(row => {
    const normalizedEntries = Object.entries(row).map(([key, value]) => [normalizeHeader(key), value] as const);
    const get = (field: string) => {
      const keys = (aliases[field] || [field]).map(normalizeHeader);
      const found = normalizedEntries.find(([key]) => keys.includes(key)) || normalizedEntries.find(([key]) => keys.some(alias => key.includes(alias)));
      return found?.[1] ?? '';
    };
    const name = String(get('name') ?? '').trim();
    if (!name) return [];
    const quantity = Number(String(get('quantity') || 0).replace(/[^0-9-]/g, '')) || 0;
    const value = String(get('value') ?? '').replace(/[^0-9-]/g, '');
    const text = (field: string) => String(get(field) ?? '').trim();
    const specifications = text('specifications');
    const imageData = text('imageData');
    return [{ name, category: text('category'), categoryGroup: text('categoryGroup'), cabinetName: text('cabinetName'), floorName: text('floorName'), storageSection: text('storageSection'), packName: text('packName'), specifications, notes: text('notes'), model: specifications.slice(0, 200), supplier: text('supplier'), quantity, unitName: text('unitName') || 'Cái', usageLocation: text('usageLocation'), value, imageData: imageData.startsWith('data:image/') ? imageData : '' }];
  });
}

export default function WarehousePage({ catalogs, notify }: Props) {
  const navigate = useNavigate();
  const [items, setItems] = useState<WarehouseItem[]>([]);
  const [issues, setIssues] = useState<WarehouseIssue[]>([]);
  const [importRows, setImportRows] = useState<Record<string, unknown>[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [categoryGroupFilter, setCategoryGroupFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<ItemForm>(emptyForm());
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseItem | null>(null);
  const [issueItem, setIssueItem] = useState<WarehouseItem | null>(null);
  const [deleteItem, setDeleteItem] = useState<WarehouseItem | null>(null);
  const [detailItem, setDetailItem] = useState<WarehouseItem | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [issue, setIssue] = useState(defaultIssue());
  const [busy, setBusy] = useState(false);

  const refresh = async () => setItems(await apiService.listWarehouse());
  const refreshIssues = async () => setIssues(await apiService.listWarehouseIssues());
  useEffect(() => { Promise.all([refresh(), refreshIssues()]).catch(error => notify('Không tải được kho: ' + (error as Error).message)).finally(() => setLoading(false)); }, []);

  const categoryGroupForItem = (item: WarehouseItem) => item.categoryGroup || Object.entries(catalogs.categoryOptions || {}).find(([, options]) => options.includes(item.category))?.[0] || '';
  const availableCategories = [...new Set([...(categoryGroupFilter ? catalogs.categoryOptions?.[categoryGroupFilter] || [] : catalogs.categories), ...items.filter(item => !categoryGroupFilter || categoryGroupForItem(item) === categoryGroupFilter).map(item => item.category)].filter(Boolean))];
  const availableCategoryGroups = [...new Set([...catalogs.categoryGroups, ...items.map(categoryGroupForItem)].filter(Boolean))];
  const visible = items.filter(item => (!categoryGroupFilter || categoryGroupForItem(item) === categoryGroupFilter) && (!categoryFilter || item.category === categoryFilter) && [item.name, item.categoryGroup || '', item.category, item.model, item.specifications, item.supplier, item.cabinetName, item.floorName, item.storageSection, item.packName]
    .some(value => value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const pageCount = Math.max(1, Math.ceil(visible.length / 20));
  const currentPage = Math.min(page, pageCount);
  const pageItems = visible.slice((currentPage - 1) * 20, currentPage * 20);
  const detailIssues = detailItem ? issues.filter(entry => entry.warehouseItemId === detailItem.id) : [];
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);

  const submitStock = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (editing) await apiService.updateWarehouseItem({ ...editing, ...form, quantity: editing.quantity });
      else await apiService.addWarehouseStock(form);
      await refresh(); setEditing(null); setCreateOpen(false); setForm(emptyForm());
      notify(editing ? 'Đã cập nhật mặt hàng trong kho' : 'Đã nhập số lượng vào kho');
    } catch (error) { notify('Không thể lưu kho: ' + (error as Error).message); }
    finally { setBusy(false); }
  };

  const submitIssue = async (event: FormEvent) => {
    event.preventDefault();
    if (!issueItem) return;
    setBusy(true);
    try {
      await apiService.issueWarehouseItem(issueItem.id, { ...issue, recipientName: issue.recipientName.trim() });
      await Promise.all([refresh(), refreshIssues()]);
      setIssueItem(null); setIssue(defaultIssue());
      notify(`Đã xuất ${issue.count} ${issueItem.unitName || 'thiết bị'} và lưu lịch sử xuất kho`);
    } catch (error) { notify('Không thể xuất kho: ' + (error as Error).message); }
    finally { setBusy(false); }
  };

  const exportWarehouse = async () => {
    try {
    const detailedItems = await Promise.all(items.map(item => apiService.getWarehouseItem(item.id)));
    const images = await Promise.all(detailedItems.map(async (item, rowIndex) => ({ rowIndex, data: await normalizeExcelImage(item.imageData) })));
    exportStyledReport({
      fileName: 'caro-kho-thiet-bi.xlsx', sheetName: 'Kho thiết bị', title: 'DANH SÁCH THIẾT BỊ TRONG KHO',
      subtitle: `Tổng mặt hàng: ${items.length} · Tổng số lượng: ${totalUnits}`,
      columns: warehouseColumns.map(([label]) => label),
      widths: [34, 34, 22, 16, 24, 18, 18, 42, 36, 30, 15, 16, 30, 20, 24],
      rows: detailedItems.map(item => warehouseColumns.map(([, key]) => key === 'imageData' ? '' : item[key] ?? '')),
      imageColumnIndex: warehouseColumns.length - 1,
      images: images.filter(image => image.data),
    });
    } catch (error) { notify('Không thể xuất Excel kho: ' + (error as Error).message); }
  };

  const importWarehouse = async () => {
    const parsed = parseWarehouseRows(importRows);
    if (!parsed.length) { notify('File không có dòng nào có Tên hàng.'); return; }
    setBusy(true);
    const validRows = importRows.flatMap((row, sourceIndex) => {
      const [item] = parseWarehouseRows([row]);
      return item ? [{ item, sourceIndex }] : [];
    });
    const batches: Array<{ items: typeof parsed; sourceIndices: number[] }> = [];
    const maxBatchBytes = 7 * 1024 * 1024;
    let batchItems: typeof parsed = [];
    let batchSourceIndices: number[] = [];
    for (const { item, sourceIndex } of validRows) {
      const candidateItems = [...batchItems, item];
      const requestBytes = new TextEncoder().encode(JSON.stringify({ items: candidateItems })).byteLength;
      if (batchItems.length && requestBytes > maxBatchBytes) {
        batches.push({ items: batchItems, sourceIndices: batchSourceIndices });
        batchItems = [item];
        batchSourceIndices = [sourceIndex];
      } else {
        batchItems = candidateItems;
        batchSourceIndices = [...batchSourceIndices, sourceIndex];
      }
    }
    if (batchItems.length) batches.push({ items: batchItems, sourceIndices: batchSourceIndices });
    const completedSourceIndices: number[] = [];
    let importedCount = 0;
    try {
      for (const batch of batches) {
        const result = await apiService.importWarehouse(batch.items);
        importedCount += result.imported;
        completedSourceIndices.push(...batch.sourceIndices);
      }
      await refresh(); setImportRows([]); if (fileRef.current) fileRef.current.value = '';
      notify(`Đã nhập ${importedCount} dòng kho; số lượng được cộng theo mặt hàng trùng tên, phân loại, model và thông số.`);
    } catch (error) {
      if (importedCount > 0) {
        const completed = new Set(completedSourceIndices);
        setImportRows(importRows.filter((_, index) => !completed.has(index)));
        await refresh().catch(() => undefined);
        notify(`Đã nhập ${importedCount} dòng trước khi gặp lỗi. Các dòng đã nhập được gỡ khỏi bản xem trước để tránh nhập trùng; kiểm tra Nginx nếu lỗi là 413.`);
      } else notify('Không thể nhập Excel kho: ' + (error as Error).message);
    }
    finally { setBusy(false); }
  };

  const readWarehouseFile = async (file: File) => {
    try {
      const bytes = await file.arrayBuffer();
      const workbook = XLSX.read(bytes, { cellDates: true });
      const first = workbook.Sheets[workbook.SheetNames[0]];
      if (!first) { setImportRows([]); return; }
      const matrix = XLSX.utils.sheet_to_json(first, { header: 1, defval: '', raw: true }) as unknown[][];
      const headerIndex = matrix.findIndex(row => row.some(value => ['tenhang','tenthietbi','name'].includes(normalizeHeader(value))));
      if (headerIndex < 0) { setImportRows([]); notify('Không tìm thấy cột Tên hàng/Tên thiết bị trong sheet đầu tiên.'); return; }
      const headers = matrix[headerIndex].map(value => String(value ?? '').trim());
      const imageColumnIndex = headers.findIndex(value => ['hinhanh','anh','image','imagedata'].includes(normalizeHeader(value)));
      const embeddedImages = extractEmbeddedImages(bytes);
      const parsedRows = matrix.slice(headerIndex + 1).map((cells, index) => {
        const row = Object.fromEntries(headers.map((header, column) => [header, cells[column] ?? ''])) as Record<string, unknown>;
        if (imageColumnIndex >= 0) {
          const header = headers[imageColumnIndex];
          row[header] = embeddedImages.get(`${headerIndex + index + 1}:${imageColumnIndex}`) || String(row[header] || '');
        }
        return row;
      });
      setImportRows(parsedRows);
      if (imageColumnIndex >= 0 && !parsedRows.some(row => Object.entries(row).some(([key, value]) => ['hinhanh','anh','image','imagedata'].includes(normalizeHeader(key)) && String(value || '').startsWith('data:image/')))) {
        notify(file.name.toLowerCase().endsWith('.xls')
          ? 'File .xls cũ không đọc được ảnh nhúng. Hãy mở file bằng Excel và lưu lại thành .xlsx để nhập kèm ảnh.'
          : 'Chưa tìm thấy ảnh nhúng trong cột Hình ảnh. Hãy dùng file .xlsx và chèn ảnh vào ô hoặc đặt ảnh phủ trên ô dữ liệu.');
      }
    } catch (error) { notify('Không đọc được file Excel: ' + (error as Error).message); }
  };

  const remove = async (item: WarehouseItem) => {
    try { await apiService.deleteWarehouseItem(item.id); await refresh(); setDeleteItem(null); notify('Đã xóa mặt hàng khỏi kho'); }
    catch (error) { notify((error as Error).message); }
  };

  const openEdit = (item: WarehouseItem) => {
    setEditing(item);
    setForm({ ...item });
  };

  const openDetail = async (item: WarehouseItem) => {
    setDetailItem(item); setDetailLoading(true);
    try { setDetailItem(await apiService.getWarehouseItem(item.id)); }
    catch (error) { notify('Không tải được chi tiết mặt hàng: ' + (error as Error).message); }
    finally { setDetailLoading(false); }
  };

  const handleImage = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { notify('Chỉ chọn tệp hình ảnh.'); return; }
    if (file.size > 3 * 1024 * 1024) { notify('Ảnh tối đa 3 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => setForm(current => ({ ...current, imageData: String(reader.result || '') }));
    reader.onerror = () => notify('Không đọc được hình ảnh.');
    reader.readAsDataURL(file);
  };

  return <>
    <div className="welcome"><div><small>QUẢN LÝ KHO</small><h1>Kho thiết bị</h1><p>Quản lý số lượng hàng tồn và lưu lịch sử người nhận khi xuất kho.</p></div>
      <div className="buttons"><button className="outline" onClick={() => void exportWarehouse()}><Download/>Xuất Excel</button><button className="outline" onClick={() => fileRef.current?.click()}><Upload/>Nhập Excel</button><input ref={fileRef} hidden type="file" accept=".xlsx,.xls,.csv" onChange={event => event.target.files?.[0] && void readWarehouseFile(event.target.files[0])}/><button className="primary" onClick={() => { setEditing(null); setForm(emptyForm()); setCreateOpen(true); }}><PackagePlus />Nhập kho</button></div>
    </div>
    {importRows.length > 0 && <section className="card warehouse-import-preview"><div className="sectionhead"><div><h3>Xem trước nhập kho</h3><p>{importRows.length} dòng trong file · cột được ghép theo tên tiêu đề nên không cần cùng thứ tự.</p></div><button className="plain" onClick={() => { setImportRows([]); if (fileRef.current) fileRef.current.value = ''; }}>×</button></div><div className="table-scroll"><table className="asset-table warehouse-import-table"><thead><tr>{Object.keys(importRows[0] || {}).map(key => <th key={key}>{['hinhanh','anh','image','imagedata'].includes(normalizeHeader(key)) ? 'Hình ảnh' : key}</th>)}</tr></thead><tbody>{importRows.slice(0,4).map((row,index)=><tr key={index}>{Object.keys(importRows[0] || {}).map(key=>{const value = String(row[key] ?? ''); const imageColumn = ['hinhanh','anh','image','imagedata'].includes(normalizeHeader(key)); const itemName = String(row['Tên hàng'] || row['Tên mặt hàng'] || row['Tên thiết bị'] || 'mặt hàng trong kho'); return <td key={key}>{imageColumn && value.startsWith('data:image/') ? <button type="button" className="warehouse-import-image-open" onClick={() => setImagePreview(value)} aria-label={`Phóng lớn ảnh ${itemName}`} title="Bấm để phóng lớn"><img className="warehouse-import-image" src={value} alt={`Ảnh ${itemName}`} /></button> : imageColumn ? '—' : value}</td>})}</tr>)}</tbody></table></div><button className="primary" disabled={busy || !parseWarehouseRows(importRows).length} onClick={() => void importWarehouse()}>{busy ? 'Đang nhập…' : `Xác nhận nhập ${parseWarehouseRows(importRows).length} dòng`}</button></section>}
    <div className="stats warehouse-stats">
      <div className="card stat"><div className="staticon"><Boxes /></div><small>Mặt hàng</small><strong>{items.length}</strong><span>Nhóm thiết bị trong kho</span></div>
      <div className="card stat"><div className="staticon"><PackagePlus /></div><small>Tổng số lượng</small><strong>{totalUnits}</strong><span>Thiết bị sẵn sàng xuất</span></div>
      <button type="button" className="card stat warehouse-history-stat" onClick={() => navigate('/warehouse/history')}><div className="staticon"><Download /></div><small>Lịch sử xuất kho</small><strong>{issues.length}</strong><span>Bấm để xem các lượt xuất →</span></button>
    </div>
    <section className="card warehouse-card">
      <div className="filters warehouse-filters"><Search /><input placeholder="Tìm tên hàng, phân loại, model, vị trí..." value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} /><select aria-label="Lọc theo danh mục" value={categoryGroupFilter} onChange={event => { setCategoryGroupFilter(event.target.value); setCategoryFilter(''); setPage(1); }}><option value="">Tất cả danh mục</option>{availableCategoryGroups.map(name => <option key={name} value={name}>{name}</option>)}</select><select aria-label="Lọc theo phân loại" value={categoryFilter} onChange={event => { setCategoryFilter(event.target.value); setPage(1); }}><option value="">{categoryGroupFilter ? 'Tất cả phân loại trong danh mục' : 'Tất cả phân loại'}</option>{availableCategories.map(name => <option key={name} value={name}>{name}</option>)}</select><span>{visible.length} mặt hàng · {visible.reduce((sum, item) => sum + item.quantity, 0)} thiết bị</span></div>
      <div className="table-scroll"><table className="asset-table warehouse-table"><thead><tr>{['TÊN THIẾT BỊ','TỦ','TẦNG','NGĂN LƯU TRỮ','PACK','SỐ LƯỢNG','THAO TÁC'].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{pageItems.map(item => <tr key={item.id}><td><button className="warehouse-name-link" onClick={() => void openDetail(item)}>{item.name}</button></td><td>{item.cabinetName || '—'}</td><td>{item.floorName || '—'}</td><td>{item.storageSection || '—'}</td><td>{item.packName || '—'}</td><td><b className="warehouse-quantity">{item.quantity} {item.unitName || 'cái'}</b></td><td><div className="warehouse-actions"><button className="outline" disabled={!item.quantity} onClick={() => { setIssueItem(item); setIssue({ ...defaultIssue(), location: catalogs.locations.includes(item.usageLocation) ? item.usageLocation : '' }); }}><Truck size={15} />Xuất kho</button><button className="plain" aria-label="Xem chi tiết mặt hàng" onClick={() => void openDetail(item)}><Eye size={16} /></button><button className="plain" aria-label="Sửa mặt hàng" onClick={() => openEdit(item)}><Edit2 size={16} /></button><button className="plain" aria-label="Xóa mặt hàng" title="Xóa mặt hàng và số lượng tồn" onClick={() => setDeleteItem(item)}><Trash2 size={16} /></button></div></td></tr>)}
          {!loading && !visible.length && <tr><td colSpan={7} className="empty">{items.length ? 'Không tìm thấy mặt hàng phù hợp.' : 'Kho chưa có thiết bị. Bấm Nhập kho để thêm.'}</td></tr>}
          {loading && <tr><td colSpan={7} className="empty">Đang tải kho...</td></tr>}
        </tbody></table></div>
      {visible.length > 20 && <div className="pagination"><span className="pagination-info">Hiển thị <b>{(currentPage - 1) * 20 + 1}–{Math.min(currentPage * 20, visible.length)}</b> trong <b>{visible.length}</b> mặt hàng</span><div className="pagination-controls"><button className="page-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>‹ Trước</button><span className="page-indicator">Trang <b>{currentPage}</b> / {pageCount}</span><button className="page-button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Sau ›</button></div></div>}
    </section>

    {editing && <div className="overlay" onClick={event => event.target === event.currentTarget && setEditing(null)}><form className="modal warehouse-modal" onSubmit={submitStock}>
      <div className="sectionhead"><div><h2>Sửa mặt hàng kho</h2><p>Cập nhật thông tin; số lượng chỉ thay đổi qua nhập hoặc xuất kho.</p></div><button type="button" className="plain" onClick={() => setEditing(null)}>×</button></div>
      <WarehouseFields form={form} setForm={setForm} catalogs={catalogs} editing handleImage={handleImage} />
      <div className="modalfoot"><button type="button" className="outline" onClick={() => setEditing(null)}>Hủy</button><button className="primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu thay đổi'}</button></div>
    </form></div>}

    {issueItem && <div className="overlay" onClick={event => event.target === event.currentTarget && setIssueItem(null)}><form className="modal warehouse-modal" onSubmit={submitIssue}>
      <div className="sectionhead"><div><h2>Xuất thiết bị khỏi kho</h2><p>{issueItem.name} · Còn trong kho: {issueItem.quantity}</p></div><button type="button" className="plain" onClick={() => setIssueItem(null)}>×</button></div>
      <div className="formgrid"><label>Số lượng xuất<input type="number" min={1} max={issueItem.quantity} required value={issue.count} onChange={event => setIssue({ ...issue, count: Number(event.target.value) })} /></label>
        <label>Tên người nhận<input required value={issue.recipientName} onChange={event => setIssue({ ...issue, recipientName: event.target.value })} /></label>
        <label>Bộ phận<select value={issue.department} onChange={event => setIssue({ ...issue, department: event.target.value })}><option value="">Chọn bộ phận</option>{catalogs.departments.map(name => <option key={name}>{name}</option>)}</select></label>
        <label>Vị trí sử dụng<select value={issue.location} onChange={event => setIssue({ ...issue, location: event.target.value })}><option value="">Chọn vị trí</option>{catalogs.locations.map(name => <option key={name}>{name}</option>)}</select></label>
        <label>Ngày bắt đầu sử dụng<input type="date" value={issue.inUseDate} onChange={event => setIssue({ ...issue, inUseDate: event.target.value })} /></label>
      </div>
      <p className="warehouse-note">Xuất kho chỉ giảm tồn và lưu lịch sử giao nhận; không tạo hồ sơ thiết bị hoặc QR.</p>
      <div className="modalfoot"><button type="button" className="outline" onClick={() => setIssueItem(null)}>Hủy</button><button className="primary" disabled={busy || issue.count < 1 || issue.count > issueItem.quantity}>{busy ? 'Đang xuất…' : 'Xác nhận xuất kho'}</button></div>
    </form></div>}

    {createOpen && <div className="overlay" onClick={event => event.target === event.currentTarget && setCreateOpen(false)}><form className="modal warehouse-modal" onSubmit={submitStock}>
      <div className="sectionhead"><div><h2>Nhập thiết bị vào kho</h2><p>Thiết bị trong kho chưa được cấp mã thiết bị hoặc QR.</p></div><button type="button" className="plain" onClick={() => setCreateOpen(false)}>×</button></div>
      <WarehouseFields form={form} setForm={setForm} catalogs={catalogs} handleImage={handleImage} />
      <div className="modalfoot"><button type="button" className="outline" onClick={() => setCreateOpen(false)}>Hủy</button><button className="primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Nhập kho'}</button></div>
    </form></div>}

    {deleteItem && <div className="overlay" onClick={event => event.target === event.currentTarget && setDeleteItem(null)}><div className="dialog">
      <AlertTriangle /><h3>Xóa mặt hàng này?</h3>
      <p>“{deleteItem.name}” cùng số lượng tồn ({deleteItem.quantity}) sẽ bị xóa vĩnh viễn. Không thể hoàn tác.</p>
      <button className="outline" onClick={() => setDeleteItem(null)}>Hủy</button>{' '}
      <button className="danger" disabled={busy} onClick={() => void remove(deleteItem)}>{busy ? 'Đang xóa…' : 'Xóa mặt hàng'}</button>
    </div></div>}

    {detailItem && <div className="overlay" onClick={event => event.target === event.currentTarget && setDetailItem(null)}><section className="modal warehouse-detail-modal">
      <div className="sectionhead"><div><h2>Chi tiết mặt hàng kho</h2><p>{detailItem.name}</p></div><button type="button" className="plain" aria-label="Đóng" onClick={() => setDetailItem(null)}><X /></button></div>
      {detailLoading ? <p>Đang tải thông tin đầy đủ...</p> : <div className="warehouse-detail-grid">{[
        ['Tên hàng', detailItem.name], ['Danh mục', categoryGroupForItem(detailItem)], ['Phân loại', detailItem.category], ['Tủ nào', detailItem.cabinetName],
        ['Tầng nào', detailItem.floorName], ['Ngăn lưu trữ nào', detailItem.storageSection], ['Pack nào', detailItem.packName],
        ['Thông số', detailItem.specifications], ['Nhà cung cấp', detailItem.supplier], ['Số lượng', `${detailItem.quantity} ${detailItem.unitName || 'cái'}`],
        ['Ghi chú', detailItem.notes],
        ['Đơn vị tính', detailItem.unitName], ['Vị trí sử dụng', detailItem.usageLocation],
      ].map(([label, value]) => <div key={label}><small>{label}</small><b>{value || '—'}</b></div>)}
      {detailItem.imageData && <div className="warehouse-detail-image"><small>Hình ảnh</small><button type="button" className="warehouse-image-open" onClick={() => setImagePreview(detailItem.imageData)} aria-label="Mở ảnh kích thước lớn"><img src={detailItem.imageData} alt={detailItem.name} /><span>Bấm để xem ảnh lớn</span></button></div>}</div>}
      {!detailLoading && <section className="warehouse-item-history"><div className="sectionhead"><div><h3>Lịch sử xuất kho mặt hàng</h3><p>{detailIssues.length} lần xuất kho</p></div></div><div className="table-scroll"><table className="asset-table warehouse-item-history-table"><thead><tr>{['NGÀY XUẤT','SỐ LƯỢNG','NGƯỜI NHẬN','BỘ PHẬN','VỊ TRÍ','NGÀY SỬ DỤNG'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{detailIssues.map(entry => <tr key={entry.id}><td>{entry.issuedAt ? new Date(entry.issuedAt).toLocaleString('vi-VN') : '—'}</td><td>{entry.quantity} {entry.unitName || 'cái'}</td><td>{entry.recipientName || '—'}</td><td>{entry.department || '—'}</td><td>{entry.location || '—'}</td><td>{entry.inUseDate ? new Date(`${entry.inUseDate}T00:00:00`).toLocaleDateString('vi-VN') : '—'}</td></tr>)}{!detailIssues.length && <tr><td className="empty" colSpan={6}>Mặt hàng chưa có lượt xuất kho nào.</td></tr>}</tbody></table></div></section>}
      <div className="modalfoot"><button className="outline" onClick={() => setDetailItem(null)}>Đóng</button><button className="primary" disabled={detailLoading} onClick={() => { setDetailItem(null); openEdit(detailItem); }}>Chỉnh sửa</button></div>
    </section></div>}
    {imagePreview && <div className="overlay warehouse-image-lightbox" role="presentation" onClick={() => setImagePreview('')}><div className="warehouse-image-lightbox-content" role="dialog" aria-modal="true" aria-label="Ảnh mặt hàng" onClick={event => event.stopPropagation()}><button type="button" className="plain warehouse-image-lightbox-close" aria-label="Đóng ảnh" onClick={() => setImagePreview('')}><X /></button><img src={imagePreview} alt={detailItem?.name || 'Ảnh thiết bị trong kho'} /></div></div>}
  </>;
}

function WarehouseFields({ form, setForm, catalogs, editing = false, handleImage }: { form: ItemForm; setForm: (value: ItemForm) => void; catalogs: Catalogs; editing?: boolean; handleImage: (file?: File) => void }) {
  const categories = form.categoryGroup
    ? catalogs.categoryOptions?.[form.categoryGroup] || []
    : catalogs.categories;
  return <div className="formgrid"><label>Tên hàng<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
    <label>Danh mục<select value={form.categoryGroup || ''} onChange={event => setForm({ ...form, categoryGroup: event.target.value, category: '' })}><option value="">Chọn danh mục</option>{catalogs.categoryGroups.map(name => <option key={name}>{name}</option>)}</select></label>
    <label>Phân loại<select required={!!form.categoryGroup} value={form.category} onChange={event => setForm({ ...form, category: event.target.value })}><option value="">Chọn phân loại</option>{categories.map(name => <option key={name}>{name}</option>)}</select></label>
    <label>Tủ nào<input value={form.cabinetName} onChange={event => setForm({ ...form, cabinetName: event.target.value })} /></label>
    <label>Tầng nào<input value={form.floorName} onChange={event => setForm({ ...form, floorName: event.target.value })} /></label>
    <label>Ngăn lưu trữ nào<input value={form.storageSection} onChange={event => setForm({ ...form, storageSection: event.target.value })} /></label>
    <label>Pack nào<input value={form.packName} onChange={event => setForm({ ...form, packName: event.target.value })} /></label>
    <label className="wide">Thông số<textarea rows={2} value={form.specifications} onChange={event => setForm({ ...form, specifications: event.target.value, model: event.target.value.slice(0, 200) })} /></label>
    <label className="wide">Ghi chú<textarea rows={3} placeholder="Ghi chú thêm về thiết bị trong kho" value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
    <label>Nhà cung cấp<input value={form.supplier} onChange={event => setForm({ ...form, supplier: event.target.value })} /></label>
    {editing ? <label>Số lượng hiện có<input type="number" value={form.quantity} readOnly /><small>Dùng nút Nhập kho hoặc Xuất kho để thay đổi.</small></label> : <label>Số lượng nhập<input required type="number" min={0} max={100000} value={form.quantity} onChange={event => setForm({ ...form, quantity: Number(event.target.value) })} /></label>}
    <label>Đơn vị tính<input value={form.unitName} placeholder="Cái, bộ, pack..." onChange={event => setForm({ ...form, unitName: event.target.value })} /></label>
    <label>Vị trí sử dụng<input value={form.usageLocation} onChange={event => setForm({ ...form, usageLocation: event.target.value })} /></label>
    <label className="wide">Hình ảnh<input type="file" accept="image/*" onChange={event => handleImage(event.target.files?.[0])} />{form.imageData && <span className="warehouse-image-preview"><img src={form.imageData} alt="Ảnh mặt hàng" /><button type="button" className="outline" onClick={() => setForm({ ...form, imageData: '' })}>Gỡ ảnh</button></span>}</label>
  </div>;
}


