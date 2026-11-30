import { FileSpreadsheet, X } from 'lucide-react';

type Props = { onClose: () => void };

const templates = [
  {
    file: 'Mau_nhap_du_lieu_tai_san_CARO.xlsx',
    title: 'Mẫu nhập dữ liệu tài sản',
    description: 'Dùng để nhập danh sách thiết bị, tài sản vào hệ thống CARO.',
  },
  {
    file: 'Mau_nhap_kho_CARO.xlsx',
    title: 'Mẫu nhập kho',
    description: 'Dùng để nhập danh sách vật tư, thiết bị đang lưu trong kho.',
  },
];

export default function TemplateDownloadModal({ onClose }: Props) {
  return <div className="overlay" onClick={event => event.target === event.currentTarget && onClose()}>
    <section className="dialog template-dialog" role="dialog" aria-modal="true" aria-labelledby="template-dialog-title">
      <button type="button" className="plain template-dialog-close" aria-label="Đóng" onClick={onClose}><X /></button>
      <h2 id="template-dialog-title">Tải mẫu Excel</h2>
      <p>Chọn mẫu phù hợp với dữ liệu bạn muốn nhập.</p>
      <div className="template-download-list">
        {templates.map(template => <a className="template-download-option" href={`/templates/${template.file}`} download={template.file} key={template.file} onClick={onClose}>
          <FileSpreadsheet aria-hidden="true" />
          <span><b>{template.title}</b><small>{template.description}</small></span>
          <strong>Tải xuống</strong>
        </a>)}
      </div>
      <div className="buttons"><button type="button" className="outline" onClick={onClose}>Đóng</button></div>
    </section>
  </div>;
}
