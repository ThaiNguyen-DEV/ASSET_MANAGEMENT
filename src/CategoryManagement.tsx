import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Edit2, Plus, Trash2, X } from 'lucide-react';
import type { Asset } from './types';
import type { CatalogKind, Catalogs } from './service';
import { categoryColorClass, categoryColorStyle } from './categoryColor';

type Props = {
  catalogs: Catalogs;
  assets: Asset[];
  add: (kind: CatalogKind, name: string, categoryGroup?: string) => void;
  rename: (kind: CatalogKind, from: string, to: string) => void;
  remove: (kind: CatalogKind, name: string) => void;
};

export default function CategoryManagement({ catalogs, assets, add, rename, remove }: Props) {
  const navigate = useNavigate();
  const { groupName, classificationName } = useParams();
  const group = groupName || '';
  const classification = classificationName || '';
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState('');
  const [editedName, setEditedName] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const submit = (event: FormEvent, kind: 'categoryGroups' | 'categories') => {
    event.preventDefault();
    const value = newName.trim();
    if (!value) return;
    add(kind, value, kind === 'categories' ? group : undefined);
    setNewName('');
    setShowAdd(false);
  };

  const beginEdit = (name: string) => { setEditing(name); setEditedName(name); };
  const saveEdit = (event: FormEvent, kind: 'categoryGroups' | 'categories', oldName: string) => {
    event.preventDefault();
    const value = editedName.trim();
    if (!value) return;
    rename(kind, oldName, value);
    if (kind === 'categoryGroups' && group) navigate(`/categories/group/${encodeURIComponent(value)}`);
    if (kind === 'categories' && classification) navigate(`/categories/classification/${encodeURIComponent(value)}`);
    setEditing('');
  };

  if (classification) {
    const parent = Object.entries(catalogs.categoryOptions || {}).find(([, children]) => children.includes(classification))?.[0] || group;
    const matches = assets.filter(asset => asset.category === classification);
    return <>
      <button className="textbutton" onClick={() => navigate(`/categories/group/${encodeURIComponent(parent)}`)}><ArrowLeft size={16} /> Quay lại danh mục {parent && `· ${parent}`}</button>
      <div className="welcome"><div><small>PHÂN LOẠI</small><h1>{classification}</h1><p>Thiết bị thuộc phân loại này.</p></div>
        <div className="buttons"><button className="outline" onClick={() => beginEdit(classification)}><Edit2 size={15} />Sửa phân loại</button><button className="danger" onClick={() => { if (window.confirm(`Xóa phân loại “${classification}”?`)) remove('categories', classification); }}><Trash2 size={15} />Xóa</button></div>
      </div>
      {editing === classification && <form className="card category-edit-form" onSubmit={event => saveEdit(event, 'categories', classification)}><input required value={editedName} onChange={event => setEditedName(event.target.value)} /><button className="primary">Lưu tên</button><button type="button" className="outline" onClick={() => setEditing('')}>Hủy</button></form>}
      <section className="card category-device-list"><div className="sectionhead"><div><h3>Thiết bị</h3><p>{matches.length} thiết bị · Danh mục: {parent || 'Chưa gán'}</p></div></div>
        {matches.length ? matches.map(asset => <Link className="category-device-row" key={asset.id} to={`/asset/${asset.token}`}><span><b>{asset.name || 'Thiết bị chưa có tên'}</b><small>{[asset.assetCode || asset.labelCode, asset.model, asset.department, asset.location].filter(Boolean).join(' · ') || 'Chưa có thông tin bổ sung'}</small></span><span aria-hidden="true">↗</span></Link>) : <div className="empty category-empty">Chưa có thiết bị thuộc phân loại này.</div>}
      </section>
    </>;
  }

  if (group) {
    const classifications = catalogs.categoryOptions?.[group] || [];
    return <>
      <button className="textbutton" onClick={() => navigate('/categories')}><ArrowLeft size={16} /> Tất cả danh mục</button>
      <div className="welcome"><div><small>DANH MỤC</small><h1>{group}</h1><p>Chọn phân loại để xem các thiết bị thuộc phân loại đó.</p></div></div>
      <div className="category-toolbar"><span>{classifications.length} phân loại trong danh mục</span><button className="primary" onClick={() => setShowAdd(true)}><Plus size={16} />Thêm phân loại</button></div>
      <div className="managegrid">
        {classifications.map(item => {
          const count = assets.filter(asset => asset.category === item).length;
          return <article className="card manage-entry category-entry" key={item}>
            {editing === item ? <form onSubmit={event => saveEdit(event, 'categories', item)}><input required value={editedName} onChange={event => setEditedName(event.target.value)} /><button className="primary">Lưu</button><button type="button" className="outline" onClick={() => setEditing('')}>Hủy</button></form> : <>
              <button className="catalog-toggle" onClick={() => navigate(`/categories/classification/${encodeURIComponent(item)}`)}><span><b style={categoryColorStyle(item)} className={`category-chip ${categoryColorClass(item)}`}>{item}</b><small>{count} thiết bị</small></span><span className="catalog-open-arrow">›</span></button>
              <div className="manage-actions"><button className="plain" aria-label={`Sửa ${item}`} onClick={() => beginEdit(item)}><Edit2 size={15} /></button><button className="plain" aria-label={`Xóa ${item}`} onClick={() => { if (window.confirm(`Xóa phân loại “${item}”?`)) remove('categories', item); }}><Trash2 size={15} /></button></div>
            </>}
          </article>;
        })}
        {!classifications.length && <div className="card">Danh mục này chưa có phân loại. Thêm phân loại ở phía trên.</div>}
      </div>
      {showAdd && <div className="overlay" onClick={event => event.target === event.currentTarget && setShowAdd(false)}><form className="modal category-dialog" onSubmit={event => submit(event, 'categories')}><button type="button" className="plain category-dialog-close" aria-label="Đóng" onClick={() => setShowAdd(false)}><X size={18} /></button><small>PHÂN LOẠI MỚI</small><h2>Thêm phân loại</h2><p>Phân loại sẽ được tạo bên trong danh mục <b>{group}</b>.</p><label>Tên phân loại<input autoFocus required placeholder="Ví dụ: Máy in bill" value={newName} onChange={event => setNewName(event.target.value)} /></label><div className="category-dialog-actions"><button type="button" className="outline" onClick={() => setShowAdd(false)}>Hủy</button><button className="primary"><Plus size={16} />Thêm phân loại</button></div></form></div>}
    </>;
  }

  return <>
    <div className="welcome"><div><small>DANH MỤC</small><h1>Danh mục & phân loại</h1><p>Mở một danh mục để xem và quản lý các phân loại bên trong.</p></div></div>
    <div className="category-toolbar"><span>{(catalogs.categoryGroups || []).length} danh mục tài sản</span><button className="primary" onClick={() => setShowAdd(true)}><Plus size={16} />Thêm danh mục</button></div>
    <div className="managegrid">
      {(catalogs.categoryGroups || []).map(item => {
        const children = catalogs.categoryOptions?.[item] || [];
        const count = assets.filter(asset => children.includes(asset.category)).length;
        return <article className="card manage-entry category-entry" key={item}>
          {editing === item ? <form onSubmit={event => saveEdit(event, 'categoryGroups', item)}><input required value={editedName} onChange={event => setEditedName(event.target.value)} /><button className="primary">Lưu</button><button type="button" className="outline" onClick={() => setEditing('')}>Hủy</button></form> : <>
            <button className="catalog-toggle" onClick={() => navigate(`/categories/group/${encodeURIComponent(item)}`)}><span><b>{item}</b><small>{children.length} phân loại · {count} thiết bị</small></span><span className="catalog-open-arrow">›</span></button>
            <div className="manage-actions"><button className="plain" aria-label={`Sửa ${item}`} onClick={() => beginEdit(item)}><Edit2 size={15} /></button><button className="plain" aria-label={`Xóa ${item}`} onClick={() => { if (window.confirm(`Xóa danh mục “${item}”?`)) remove('categoryGroups', item); }}><Trash2 size={15} /></button></div>
          </>}
        </article>;
      })}
      {!(catalogs.categoryGroups || []).length && <div className="card">Chưa có danh mục. Thêm danh mục mới để bắt đầu.</div>}
    </div>
    {showAdd && <div className="overlay" onClick={event => event.target === event.currentTarget && setShowAdd(false)}><form className="modal category-dialog" onSubmit={event => submit(event, 'categoryGroups')}><button type="button" className="plain category-dialog-close" aria-label="Đóng" onClick={() => setShowAdd(false)}><X size={18} /></button><small>DANH MỤC MỚI</small><h2>Thêm danh mục</h2><p>Bạn có thể bổ sung các phân loại vào danh mục này sau.</p><label>Tên danh mục<input autoFocus required placeholder="Ví dụ: Thiết bị và dụng cụ bếp" value={newName} onChange={event => setNewName(event.target.value)} /></label><div className="category-dialog-actions"><button type="button" className="outline" onClick={() => setShowAdd(false)}>Hủy</button><button className="primary"><Plus size={16} />Thêm danh mục</button></div></form></div>}
  </>;
}
