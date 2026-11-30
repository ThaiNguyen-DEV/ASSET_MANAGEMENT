import { useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import type { Asset } from './types';
import type { Catalogs } from './service';
import { DateField } from './components/DateField';

type Props = {
  asset: Asset;
  isNew: boolean;
  close: () => void;
  save: (asset: Asset, count?: number) => void;
  addCategoryGroup: (name: string) => Promise<void>;
  addClassification: (name: string, categoryGroup: string) => Promise<void>;
  assets: Asset[];
  catalogs: Catalogs;
};

export default function AssetModal({ asset, isNew, close, save, addCategoryGroup, addClassification, assets, catalogs }: Props) {
  const inferredGroup = Object.entries(catalogs.categoryOptions || {}).find(([, children]) => children.includes(asset.category))?.[0] || '';
  const [value, setValue] = useState({ ...asset, categoryGroup: asset.categoryGroup || inferredGroup });
  const [otherWarranty, setOtherWarranty] = useState('');
  const [batchCount, setBatchCount] = useState('1');
  const [unlabeledCount, setUnlabeledCount] = useState(String(asset.quantity || 1));
  const [labelRequired, setLabelRequired] = useState(asset.labelRequired !== false);
  const [confirmUnlabeled, setConfirmUnlabeled] = useState(false);
  const [otherCategory, setOtherCategory] = useState('');
  const [otherCategoryGroup, setOtherCategoryGroup] = useState('');
  const [saving, setSaving] = useState(false);
  const choices: Partial<Record<keyof Asset, string[]>> = {
    department: [...new Set([...assets.map(item => item.department), ...catalogs.departments].filter(Boolean))],
    location: [...new Set([...assets.map(item => item.location), ...catalogs.locations].filter(Boolean))],
  };
  const warrantyOptions = ['Không rõ', '1 tháng', '3 tháng', '6 tháng', '12 tháng', '24 tháng', '36 tháng', 'Khác'];
  const subcategoryChoices = [...new Set([...(catalogs.categoryOptions?.[value.categoryGroup || ''] || []), value.category].filter(item => Boolean(item) && item !== '__other__'))];
  const parseMoney = (raw: string | number) => {
    const text = String(raw ?? '').trim();
    if (!text) return '';
    const grouped = /^-?\d{1,3}([.,]\d{3})+$/.test(text);
    const amount = Number(grouped ? text.replace(/[.,]/g, '') : text.replace(/,/g, ''));
    return Number.isFinite(amount) ? String(Math.round(amount)) : '';
  };
  const formatMoney = (raw: string | number) => {
    const amount = parseMoney(raw);
    return amount ? Number(amount).toLocaleString('vi-VN') : '';
  };
  const fields: [keyof Asset, string][] = [
    ['name', 'Tên thiết bị'], ['department', 'Bộ phận'], ['location', 'Vị trí'],
    ['model', 'Model'],
    ['notes', 'Ghi chú'],
    ['supplier', 'Nhà cung cấp/Đơn vị bảo hành, sửa chữa'],
    ['inUseDate', 'Ngày đưa vào sử dụng'], ['invoiceDate', 'Ngày xuất hóa đơn'],
    ['value', 'Giá trị thiết bị (VNĐ)'], ['warranty', 'Thời hạn bảo hành'],
  ];

  const createAsset = async () => {
    const count = isNew ? Number(labelRequired ? batchCount : unlabeledCount) : Number(labelRequired ? 1 : unlabeledCount);
    const categoryGroup = value.categoryGroup === '__other__' ? otherCategoryGroup.trim() : value.categoryGroup || '';
    const category = value.category === '__other__' ? otherCategory.trim() : value.category;
    try {
      setSaving(true);
      if (value.categoryGroup === '__other__') await addCategoryGroup(categoryGroup);
      if (value.category === '__other__') await addClassification(category, categoryGroup);
      save({ ...value, categoryGroup, category, labelRequired, quantity: isNew ? labelRequired ? 1 : count : labelRequired ? value.quantity : count, value: parseMoney(value.value), warranty: value.warranty === 'Khác' ? otherWarranty.trim() : value.warranty }, count);
    } catch (error) {
      alert(`Không thể tạo danh mục hoặc phân loại mới: ${(error as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if ([value.inUseDate, value.invoiceDate].some(date => date && !/^na$/i.test(String(date)) && !/^\d{4}-\d{2}-\d{2}$/.test(String(date)))) {
      alert('Vui lòng nhập ngày hợp lệ theo dd/mm/yyyy');
      return;
    }
    const count = isNew ? Number(labelRequired ? batchCount : unlabeledCount) : 1;
    if (!Number.isInteger(count) || count < 1 || count > (labelRequired ? 100 : 100000)) {
      alert(labelRequired ? 'Số thiết bị cần tạo phải từ 1 đến 100' : 'Số lượng phải từ 1 đến 100.000');
      return;
    }
    const categoryGroup = value.categoryGroup === '__other__' ? otherCategoryGroup.trim() : value.categoryGroup || '';
    const category = value.category === '__other__' ? otherCategory.trim() : value.category;
    if (value.categoryGroup === '__other__' && !categoryGroup) {
      alert('Vui lòng nhập tên danh mục mới');
      return;
    }
    if (value.category === '__other__' && !category) {
      alert('Vui lòng nhập tên phân loại mới');
      return;
    }
    if (value.category === '__other__' && !value.categoryGroup) {
      alert('Vui lòng chọn danh mục chính trước khi tạo phân loại');
      return;
    }
    if (isNew && !labelRequired) { setConfirmUnlabeled(true); return; }
    await createAsset();
  };

  return <div className="overlay" onClick={event => event.target === event.currentTarget && close()}>
    <div className="modal">
      <div className="sectionhead">
        <div><h2>{isNew ? 'Thêm thiết bị' : 'Chỉnh sửa thiết bị'}</h2><p>{isNew ? 'Nhập thông tin chung; có thể chọn tạo hồ sơ số lượng không cần dán nhãn.' : 'Thông tin thiết bị khách sạn'}</p></div>
        <button type="button" className="plain" onClick={close} aria-label="Đóng"><X /></button>
      </div>
      <form onSubmit={submit}>
        <div className="formgrid">
          {fields.map(([key, label]) => <label key={key}>{label}
            {key === 'department' || key === 'location' ? <select required={isNew && key === 'department'} value={String(value[key] ?? '')} onChange={event => setValue({ ...value, [key]: event.target.value })}>
              <option value="">Chọn {label.toLowerCase()}</option>
              {[...new Set([...(choices[key] || []), String(value[key] || '')].filter(Boolean))].map(item => <option key={item} value={item}>{item}</option>)}
            </select> : key === 'inUseDate' || key === 'invoiceDate' ? <DateField value={String(value[key] || '')} onChange={date => setValue({ ...value, [key]: date })} />
              : key === 'warranty' ? <><select value={String(value[key] || '')} onChange={event => setValue({ ...value, warranty: event.target.value })}>
                <option value="">Chọn thời hạn</option>
                {[...new Set([...warrantyOptions, String(value.warranty || '')].filter(Boolean))].map(item => <option key={item} value={item}>{item}</option>)}
              </select>{value.warranty === 'Khác' && <input required placeholder="Nhập thời hạn (ví dụ: 18 tháng)" value={otherWarranty} onChange={event => setOtherWarranty(event.target.value)} />}</>
                : key === 'value' ? <input type="text" inputMode="numeric" placeholder="Ví dụ: 4.000.000" value={formatMoney(value.value)} onChange={event => setValue({ ...value, value: event.target.value.replace(/\D/g, '') })} />
                  : key === 'notes' ? <textarea rows={3} placeholder="Ghi chú thông số, cấu hình hoặc đặc điểm thiết bị" value={String(value.notes || '')} onChange={event => setValue({ ...value, notes: event.target.value })} />
                  : <input required={key === 'name'} type="text" value={String(value[key] ?? '')} onChange={event => setValue({ ...value, [key]: event.target.value })} />}
          </label>)}
          <label>Danh mục<select required={isNew} value={value.categoryGroup || ''} onChange={event => {
            const categoryGroup = event.target.value;
            const allowed = catalogs.categoryOptions?.[categoryGroup] || [];
            setOtherCategoryGroup('');
            setValue({ ...value, categoryGroup, category: allowed.includes(value.category) ? value.category : '' });
          }}><option value="">Chọn danh mục</option>{(catalogs.categoryGroups || []).map(item => <option key={item} value={item}>{item}</option>)}<option value="__other__">Khác</option></select>{value.categoryGroup === '__other__' && <input required placeholder="Nhập tên danh mục mới" value={otherCategoryGroup} onChange={event => setOtherCategoryGroup(event.target.value)} />}<small>Danh mục mới sẽ được lưu để dùng lại cho các thiết bị sau.</small></label>
          <label>Phân loại<select required={isNew} value={value.category} onChange={event => { setOtherCategory(''); setValue({ ...value, category: event.target.value }); }}>
            <option value="">{value.categoryGroup && value.categoryGroup !== '__other__' ? 'Chọn phân loại' : 'Chọn danh mục trước'}</option>
            {subcategoryChoices.map(item => <option key={item} value={item}>{item}</option>)}
            {(value.categoryGroup && value.categoryGroup !== '__other__' || value.categoryGroup === '__other__') && <option value="__other__">Khác</option>}
          </select>{value.category === '__other__' && <input required placeholder="Nhập tên phân loại mới" value={otherCategory} onChange={event => setOtherCategory(event.target.value)} />}<small>Phân loại mới sẽ được lưu vào danh mục chính đang chọn.</small></label>
          {(isNew || asset.labelRequired !== false) && <label className="wide label-choice"><span><input type="checkbox" checked={!labelRequired} onChange={event => { setLabelRequired(!event.target.checked); setConfirmUnlabeled(false); }} /> Không cần dán nhãn thiết bị này</span><small>Nếu chọn, hệ thống không cấp mã thiết bị hoặc QR cho hồ sơ này.</small></label>}
          {!isNew && asset.labelRequired === false && <label className="wide label-choice"><span>✓ Không cần dán nhãn thiết bị này</span><small>Hồ sơ đang được quản lý theo số lượng và không có QR để in.</small></label>}
          {isNew && (labelRequired ? <label>Số thiết bị cần tạo<input required type="number" inputMode="numeric" min={1} max={100} step={1} value={batchCount} onChange={event => setBatchCount(event.target.value)} /><small>Mỗi chiếc được lưu riêng, có mã và QR riêng.</small></label> : <label>Số lượng<input required type="number" inputMode="numeric" min={1} max={100000} step={1} value={unlabeledCount} onChange={event => setUnlabeledCount(event.target.value)} /><small>Lưu thành một hồ sơ chung, không tạo mã hoặc QR riêng từng chiếc.</small></label>)}
          {!isNew && !labelRequired && <label>Số lượng<input required type="number" inputMode="numeric" min={1} max={100000} step={1} value={unlabeledCount} onChange={event => setUnlabeledCount(event.target.value)} /><small>Hồ sơ chung không có mã dán nhãn.</small></label>}
          <label>Mã thiết bị / mã dán nhãn<input readOnly value={isNew ? labelRequired ? 'Mã và UUID sẽ được cấp riêng cho từng thiết bị' : 'Không cấp mã thiết bị và QR' : value.assetCode || value.labelCode} placeholder="Chọn bộ phận và phân loại để hệ thống tự tạo mã" /><small>{isNew ? labelRequired ? 'Hệ thống cấp mã khi lưu' : 'Hồ sơ này không có mã dán nhãn' : 'Mã đã cấp được giữ ổn định'}</small></label>
        </div>
        <div className="modalfoot"><button type="button" className="outline" onClick={close}>Hủy</button><button type="submit" className="primary" disabled={saving}><Check />{saving ? 'Đang lưu…' : isNew ? 'Tạo thiết bị' : 'Lưu thiết bị'}</button></div>
      </form>
    </div>
    {confirmUnlabeled && <div className="overlay" onClick={event => event.target === event.currentTarget && setConfirmUnlabeled(false)}><div className="dialog"><h3>Xác nhận không dán nhãn?</h3><p>Bạn đang tạo một hồ sơ chung cho <b>{unlabeledCount}</b> thiết bị. Hồ sơ này sẽ không có mã thiết bị hoặc QR để dán. Bạn có chắc muốn tiếp tục?</p><button type="button" className="outline" onClick={() => setConfirmUnlabeled(false)}>Quay lại</button>{' '}<button type="button" className="primary" disabled={saving} onClick={() => { setConfirmUnlabeled(false); void createAsset(); }}>{saving ? 'Đang tạo…' : 'Xác nhận tạo không dán nhãn'}</button></div></div>}
  </div>;
}
