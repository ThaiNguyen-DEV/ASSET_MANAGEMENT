import { useState, type FormEvent } from 'react';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import type { Asset } from './types';
import type { CatalogKind } from './service';
import { categoryColorClass, categoryColorStyle } from './categoryColor';
import { ASSET_TAXONOMY } from './assetTaxonomy';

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
      <div><small>DANH MỤC</small><h1>{title}</h1><p>Danh mục dùng trong hồ sơ thiết bị.</p></div>
      <form className="buttons" onSubmit={submitNew}>
        <input required placeholder="Tên danh mục mới" value={name} onChange={event => setName(event.target.value)} />
        <button className="primary"><Plus />Thêm mới</button>
      </form>
    </div>
    {kind === 'categories' && <section className="card taxonomy-overview">
      <div className="sectionhead"><div><h3>Danh mục thiết bị</h3><p>Chọn danh mục chính khi thêm thiết bị; hệ thống sẽ đưa ra các phân loại tương ứng.</p></div></div>
      <div className="taxonomy-groups">{Object.entries(ASSET_TAXONOMY).map(([group, children]) => <div key={group}><b>{group}</b><small>{children.join(' · ')}</small></div>)}</div>
    </section>}
    <div className="managegrid">
      {items.map(item => <div className="card manage-entry" key={item}>
        {editing === item ? <form onSubmit={event => submitEdit(event, item)}>
          <input required value={edited} onChange={event => setEdited(event.target.value)} />
          <button className="primary">Lưu</button>
          <button type="button" className="outline" onClick={() => setEditing('')}>Hủy</button>
        </form> : <>
          <button className="catalog-toggle" aria-expanded={expanded === item} onClick={() => setExpanded(expanded === item ? '' : item)}>
            <span><b style={kind === 'categories' ? categoryColorStyle(item) : undefined} className={kind === 'categories' ? `category-chip ${categoryColorClass(item)}` : undefined}>{item}</b><small>{assets.filter(asset => asset[field] === item).length} thiết bị</small></span>
          </button>
          <div className="manage-actions">
            <button className="plain" aria-label={`Sửa ${item}`} onClick={() => { setEditing(item); setEdited(item); }}><Edit2 size={15} /></button>
            <button className="plain" aria-label={`Xóa ${item}`} onClick={() => { if (window.confirm(`Xóa danh mục “${item}”?`)) remove(kind, item); }}><Trash2 size={15} /></button>
          </div>
          {expanded === item && <div className="catalog-assets">
            {assets.filter(asset => asset[field] === item).length ? assets.filter(asset => asset[field] === item).map(asset => <div key={asset.id} className="catalog-asset"><b>{asset.name || 'Thiết bị chưa có tên'}</b><small>{[asset.categoryGroup, asset.department, asset.location, asset.model, asset.assetCode].filter(Boolean).join(' · ') || 'Chưa có thông tin chi tiết'}</small></div>) : <p>Chưa có thiết bị gắn với danh mục này.</p>}
          </div>}
        </>}
      </div>)}
      {!items.length && <div className="card">Chưa có danh mục. Thêm mục mới để xuất hiện trong form thiết bị.</div>}
    </div>
  </>;
}
