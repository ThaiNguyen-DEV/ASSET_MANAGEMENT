import { useState, type FormEvent } from 'react';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import type { Asset } from './types';
import type { CatalogKind } from './service';
import { categoryColorClass } from './categoryColor';

type Props = {
  title: string;
  items: string[];
  assets: Asset[];
  kind: CatalogKind;
  add: (kind: CatalogKind, name: string) => void;
  rename: (kind: CatalogKind, from: string, to: string) => void;
  remove: (kind: CatalogKind, name: string) => void;
};

export default function Manage({ title, items, assets, kind, add, rename, remove }: Props) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState('');
  const [edited, setEdited] = useState('');
  const [expanded, setExpanded] = useState('');
  const field = kind === 'departments' ? 'department' : kind === 'locations' ? 'location' : 'category';

  const submitNew = (event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    add(kind, cleanName);
    setName('');
  };

  const submitEdit = (event: FormEvent, original: string) => {
    event.preventDefault();
    const cleanName = edited.trim();
    if (!cleanName) return;
    rename(kind, original, cleanName);
    setEditing('');
  };

  return <>
    <div className="welcome">
      <div><small>DANH MỤC</small><h1>{title}</h1><p>Danh mục dùng trong hồ sơ tài sản.</p></div>
      <form className="buttons" onSubmit={submitNew}>
        <input required placeholder="Tên danh mục mới" value={name} onChange={event => setName(event.target.value)} />
        <button className="primary"><Plus />Thêm mới</button>
      </form>
    </div>
    <div className="managegrid">
      {items.map(item => <div className="card manage-entry" key={item}>
        {editing === item ? <form onSubmit={event => submitEdit(event, item)}>
          <input required value={edited} onChange={event => setEdited(event.target.value)} />
          <button className="primary">Lưu</button>
          <button type="button" className="outline" onClick={() => setEditing('')}>Hủy</button>
        </form> : <>
          <button className="catalog-toggle" aria-expanded={expanded === item} onClick={() => setExpanded(expanded === item ? '' : item)}>
            <span><b className={kind === 'categories' ? `category-chip ${categoryColorClass(item)}` : undefined}>{item}</b><small>{assets.filter(asset => asset[field] === item).length} tài sản</small></span>
            <span aria-hidden="true">{expanded === item ? '−' : '+'}</span>
          </button>
          <div className="manage-actions">
            <button className="plain" aria-label={`Sửa ${item}`} onClick={() => { setEditing(item); setEdited(item); }}><Edit2 size={15} /></button>
            <button className="plain" aria-label={`Xóa ${item}`} onClick={() => { if (window.confirm(`Xóa danh mục “${item}”?`)) remove(kind, item); }}><Trash2 size={15} /></button>
          </div>
          {expanded === item && <div className="catalog-assets">
            {assets.filter(asset => asset[field] === item).length ? assets.filter(asset => asset[field] === item).map(asset => <div key={asset.id} className="catalog-asset"><b>{asset.name || 'Thiết bị chưa có tên'}</b><small>{asset.assetCode || asset.model || 'Chưa có mã tài sản'}</small></div>) : <p>Chưa có thiết bị gắn với danh mục này.</p>}
          </div>}
        </>}
      </div>)}
      {!items.length && <div className="card">Chưa có danh mục. Thêm mục mới để xuất hiện trong form tài sản.</div>}
    </div>
  </>;
}
