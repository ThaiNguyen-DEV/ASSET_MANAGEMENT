import * as XLSX from 'xlsx';
import CFB from 'cfb';
import type { Asset } from '../types';

const columns = [
  'STT', 'TÊN THIẾT BỊ', 'BỘ PHẬN', 'VỊ TRÍ',
  'DANH MỤC', 'PHÂN LOẠI', 'MODEL', 'SỐ LƯỢNG', 'CẦN DÁN NHÃN', 'GHI CHÚ', 'NHÀ CUNG CẤP/ĐƠN VỊ BẢO HÀNH, SỬA CHỮA', 'NGÀY ĐƯA VÀO SỬ DỤNG',
  'NGÀY XUẤT HÓA ĐƠN', 'GIÁ TRỊ THIẾT BỊ', 'THỜI HẠN BẢO HÀNH', 'MÃ THIẾT BỊ / DÁN NHÃN',
];

const columnWidths = [8, 36, 22, 26, 28, 22, 20, 12, 16, 40, 34, 20, 20, 20, 20, 52];

function formatDate(value: string): string {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value || '');
}

function addCellStyle(xml: string, address: string, styleId: number): string {
  const escaped = address.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cellStart = new RegExp(`(<c r="${escaped}")(?=[\\s>])`);
  return xml.replace(cellStart, `$1 s="${styleId}"`);
}

function excelColumn(index: number): string {
  let value = index + 1;
  let result = '';
  while (value) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function styleWorkbook(bytes: ArrayBuffer, columnCount: number): ArrayBuffer {
  const archive = CFB.read(new Uint8Array(bytes), { type: 'array' });
  const entry = (path: string) => CFB.find(archive, `Root Entry/${path}`);
  const stylesEntry = entry('xl/styles.xml');
  const sheetEntry = entry('xl/worksheets/sheet1.xml');
  if (!stylesEntry || !sheetEntry) throw new Error('Không thể định dạng workbook Excel');

  let styles = new TextDecoder().decode(new Uint8Array(stylesEntry.content));
  styles = styles.replace(/<fonts\b[^>]*>[\s\S]*?<\/fonts>/, '<fonts count="6"><font><sz val="11"/><name val="Aptos"/><family val="2"/></font><font><b/><sz val="18"/><color rgb="FFFFFFFF"/><name val="Aptos Display"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FF812431"/><name val="Aptos"/><family val="2"/></font><font><sz val="10"/><color rgb="FF776B6D"/><name val="Aptos"/><family val="2"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Aptos"/><family val="2"/></font><font><sz val="9"/><color rgb="FF812431"/><name val="Aptos"/><family val="2"/></font></fonts>');
  styles = styles.replace(/<fills\b[^>]*>[\s\S]*?<\/fills>/, '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF812431"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF6F7"/><bgColor indexed="64"/></patternFill></fill></fills>');
  styles = styles.replace(/<borders\b[^>]*>[\s\S]*?<\/borders>/, '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFE9DADD"/></bottom><diagonal/></border><border><left/><right/><top/><bottom style="medium"><color rgb="FF9F2D3B"/></bottom><diagonal/></border></borders>');
  styles = styles.replace(/<cellXfs\b[^>]*>[\s\S]*?<\/cellXfs>/, '<cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="4" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>');
  stylesEntry.content = new TextEncoder().encode(styles);

  let sheet = new TextDecoder().decode(new Uint8Array(sheetEntry.content));
  sheet = sheet.replace(/<sheetView([^>]*)\/>/, '<sheetView$1><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A6" sqref="A6"/></sheetView>');
  sheet = addCellStyle(sheet, 'A1', 1);
  sheet = addCellStyle(sheet, 'A2', 2);
  sheet = addCellStyle(sheet, 'A3', 3);
  const rangeMatch = sheet.match(/<autoFilter ref="A5:[A-Z]+(\d+)"/);
  const lastRow = rangeMatch ? Number(rangeMatch[1]) : 5;
  for (let column = 0; column < columnCount; column += 1) {
    const letter = excelColumn(column);
    sheet = addCellStyle(sheet, `${letter}5`, 4);
    for (let row = 6; row <= lastRow; row += 1) {
      const styleId = row % 2 === 0 ? 5 : 6;
      sheet = addCellStyle(sheet, `${letter}${row}`, styleId);
    }
  }
  sheetEntry.content = new TextEncoder().encode(sheet);
  return CFB.write(archive, { fileType: 'zip', type: 'array', compression: true }) as ArrayBuffer;
}

export type StyledExcelReport = {
  fileName: string;
  sheetName: string;
  title: string;
  subtitle: string;
  columns: string[];
  widths: number[];
  rows: unknown[][];
  imageColumnIndex?: number;
  images?: Array<{ rowIndex: number; data: string }>;
};

export async function normalizeExcelImage(data: string): Promise<string> {
  if (!data || /^data:image\/(png|jpeg|jpg|gif|bmp);base64,/i.test(data)) return data;
  const image = new Image();
  image.src = data;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('Không thể đọc hình ảnh trong workbook Excel'));
  });
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Không thể chuyển đổi định dạng hình ảnh');
  context.drawImage(image, 0, 0);
  return canvas.toDataURL('image/png');
}

function addZipEntry(archive: CFB.CFB$Container, path: string, content: string | Uint8Array): void {
  const existing = CFB.find(archive, `Root Entry/${path}`);
  if (existing) existing.content = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  else CFB.utils.cfb_add(archive, path, typeof content === 'string' ? new TextEncoder().encode(content) : content);
}

function dataUriToBytes(data: string): { extension: string; bytes: Uint8Array } | null {
  const match = data.match(/^data:image\/(png|jpeg|jpg|gif|bmp);base64,([\s\S]+)$/i);
  if (!match) return null;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return { extension: match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase(), bytes };
}

function embedReportImages(bytes: ArrayBuffer, report: StyledExcelReport): ArrayBuffer {
  const validImages = (report.images || []).map(image => ({ ...image, decoded: dataUriToBytes(image.data) })).filter(image => image.decoded);
  if (!validImages.length || report.imageColumnIndex === undefined) return bytes;
  const archive = CFB.read(new Uint8Array(bytes), { type: 'array' });
  const contentTypesEntry = CFB.find(archive, 'Root Entry/[Content_Types].xml');
  const sheetEntry = CFB.find(archive, 'Root Entry/xl/worksheets/sheet1.xml');
  if (!contentTypesEntry || !sheetEntry) throw new Error('Không thể nhúng hình ảnh vào workbook Excel');
  const contentTypes = new TextDecoder().decode(new Uint8Array(contentTypesEntry.content));
  const sheetRelsPath = 'xl/worksheets/_rels/sheet1.xml.rels';
  const drawingPath = 'xl/drawings/drawing1.xml';
  const drawingRelsPath = 'xl/drawings/_rels/drawing1.xml.rels';
  const existingRels = CFB.find(archive, `Root Entry/${sheetRelsPath}`);
  const rels = existingRels ? new TextDecoder().decode(new Uint8Array(existingRels.content)) : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
  const ids = [...rels.matchAll(/Id="rId(\d+)"/g)].map(match => Number(match[1]));
  const drawingId = `rId${Math.max(0, ...ids) + 1}`;
  const drawingRel = `<Relationship Id="${drawingId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>`;
  addZipEntry(archive, sheetRelsPath, rels.replace('</Relationships>', `${drawingRel}</Relationships>`));
  let sheetXml = new TextDecoder().decode(new Uint8Array(sheetEntry.content));
  sheetXml = sheetXml.replace('</worksheet>', `<drawing r:id="${drawingId}"/></worksheet>`);
  sheetEntry.content = new TextEncoder().encode(sheetXml);

  let imageRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
  let drawing = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
  validImages.forEach((image, index) => {
    const decoded = image.decoded!;
    const relationshipId = `rId${index + 1}`;
    const mediaName = `image${index + 1}.${decoded.extension}`;
    const row = image.rowIndex + 5;
    const column = report.imageColumnIndex!;
    imageRels += `<Relationship Id="${relationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`;
    drawing += `<xdr:oneCellAnchor><xdr:from><xdr:col>${column}</xdr:col><xdr:colOff>40000</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>25000</xdr:rowOff></xdr:from><xdr:ext cx="914400" cy="685800"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${index + 1}" name="${mediaName}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="685800"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
    addZipEntry(archive, `xl/media/${mediaName}`, decoded.bytes);
  });
  imageRels += '</Relationships>';
  drawing += '</xdr:wsDr>';
  addZipEntry(archive, drawingPath, drawing);
  addZipEntry(archive, drawingRelsPath, imageRels);
  let updatedContentTypes = contentTypes;
  if (!/Extension="png"/i.test(updatedContentTypes)) updatedContentTypes = updatedContentTypes.replace('</Types>', '<Default Extension="png" ContentType="image/png"/></Types>');
  if (!/Extension="jpg"/i.test(updatedContentTypes)) updatedContentTypes = updatedContentTypes.replace('</Types>', '<Default Extension="jpg" ContentType="image/jpeg"/></Types>');
  if (!/Extension="gif"/i.test(updatedContentTypes)) updatedContentTypes = updatedContentTypes.replace('</Types>', '<Default Extension="gif" ContentType="image/gif"/></Types>');
  if (!/Extension="bmp"/i.test(updatedContentTypes)) updatedContentTypes = updatedContentTypes.replace('</Types>', '<Default Extension="bmp" ContentType="image/bmp"/></Types>');
  updatedContentTypes = updatedContentTypes.replace('</Types>', '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>');
  addZipEntry(archive, '[Content_Types].xml', updatedContentTypes);
  return CFB.write(archive, { fileType: 'zip', type: 'array', compression: true }) as ArrayBuffer;
}

export function exportStyledReport(report: StyledExcelReport): void {
  const matrix: unknown[][] = [
    ['CARO PREMIUM DANANG HOTEL'], [report.title],
    [`Ngày xuất: ${new Intl.DateTimeFormat('vi-VN').format(new Date())}     •     ${report.subtitle}`],
    [], report.columns, ...report.rows,
  ];
  const sheet = XLSX.utils.aoa_to_sheet(matrix);
  sheet['!cols'] = report.widths.map(wch => ({ wch }));
  sheet['!rows'] = [
    { hpt: 34 }, { hpt: 24 }, { hpt: 20 }, { hpt: 9 }, { hpt: 34 },
    ...report.rows.map((_, index) => ({ hpt: report.images?.some(image => image.rowIndex === index) ? 60 : 30 })),
  ];
  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: report.columns.length - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: report.columns.length - 1 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: report.columns.length - 1 } },
  ];
  sheet['!autofilter'] = { ref: `A5:${excelColumn(report.columns.length - 1)}${Math.max(5, report.rows.length + 5)}` };
  sheet['!margins'] = { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 };
  const workbook = XLSX.utils.book_new();
  workbook.Props = { Title: report.title, Subject: 'CARO PREMIUM DANANG HOTEL', Author: 'CARO ASSET MANAGEMENT', CreatedDate: new Date() };
  XLSX.utils.book_append_sheet(workbook, sheet, report.sheetName);
  const styled = styleWorkbook(XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer, report.columns.length);
  const formatted = embedReportImages(styled, report);
  const blob = new Blob([formatted], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = report.fileName; link.click();
  URL.revokeObjectURL(url);
}

function resolvePath(base: string, target: string): string {
  const parts = [...base.split('/').slice(0, -1)];
  for (const part of target.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop(); else parts.push(part);
  }
  return parts.join('/');
}

function xmlAttribute(element: Element, name: string): string {
  return element.getAttribute(name) || element.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', name.replace(/^r:/, '')) || '';
}

function toDataUri(bytes: Uint8Array, extension: string): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  const normalizedExtension = extension.toLowerCase();
  const mime = normalizedExtension === 'jpg' || normalizedExtension === 'jpeg' ? 'image/jpeg' : normalizedExtension === 'gif' ? 'image/gif' : normalizedExtension === 'bmp' ? 'image/bmp' : normalizedExtension === 'webp' ? 'image/webp' : normalizedExtension === 'tif' || normalizedExtension === 'tiff' ? 'image/tiff' : normalizedExtension === 'ico' ? 'image/x-icon' : 'image/png';
  return `data:${mime};base64,${btoa(binary)}`;
}

export function extractEmbeddedImages(bytes: ArrayBuffer): Map<string, string> {
  let archive: CFB.CFB$Container;
  try { archive = CFB.read(new Uint8Array(bytes), { type: 'array' }); }
  catch { return new Map(); }
  const getXml = (path: string) => {
    const entry = CFB.find(archive, `Root Entry/${path}`);
    return entry ? new TextDecoder().decode(new Uint8Array(entry.content)) : '';
  };
  const sheet = getXml('xl/worksheets/sheet1.xml');
  const sheetRels = getXml('xl/worksheets/_rels/sheet1.xml.rels');
  const result = new Map<string, string>();
  if (sheet && sheetRels) {
    const sheetDoc = new DOMParser().parseFromString(sheet, 'application/xml');
    const drawingRef = sheetDoc.getElementsByTagNameNS('*', 'drawing').item(0);
    const drawingId = drawingRef ? xmlAttribute(drawingRef, 'r:id') : '';
    const relDoc = new DOMParser().parseFromString(sheetRels, 'application/xml');
    const drawingRel = [...relDoc.getElementsByTagNameNS('*', 'Relationship')].find(rel => rel.getAttribute('Id') === drawingId);
    if (drawingRel) {
      const drawingPath = resolvePath('xl/worksheets/sheet1.xml', drawingRel.getAttribute('Target') || '');
      const drawingDoc = new DOMParser().parseFromString(getXml(drawingPath), 'application/xml');
      const drawingRelsPath = resolvePath(drawingPath, `_rels/${drawingPath.split('/').pop()}.rels`);
      const drawingRelsDoc = new DOMParser().parseFromString(getXml(drawingRelsPath), 'application/xml');
      const drawingRelations = [...drawingRelsDoc.getElementsByTagNameNS('*', 'Relationship')];
      for (const anchor of [...drawingDoc.getElementsByTagNameNS('*', 'oneCellAnchor'), ...drawingDoc.getElementsByTagNameNS('*', 'twoCellAnchor'), ...drawingDoc.getElementsByTagNameNS('*', 'absoluteAnchor')]) {
        const from = anchor.getElementsByTagNameNS('*', 'from').item(0);
        const row = Number(from?.getElementsByTagNameNS('*', 'row').item(0)?.textContent || -1);
        const column = Number(from?.getElementsByTagNameNS('*', 'col').item(0)?.textContent || -1);
        const blip = anchor.getElementsByTagNameNS('*', 'blip').item(0);
        const imageId = blip ? xmlAttribute(blip, 'r:embed') : '';
        const relation = drawingRelations.find(rel => rel.getAttribute('Id') === imageId);
        if (row < 0 || column < 0 || !relation) continue;
        const imagePath = resolvePath(drawingPath, relation.getAttribute('Target') || '');
        const entry = CFB.find(archive, `Root Entry/${imagePath}`);
        if (!entry) continue;
        const extension = imagePath.split('.').pop() || 'png';
        result.set(`${row}:${column}`, toDataUri(new Uint8Array(entry.content), extension));
      }
    }
  }

  // Excel and WPS may store "picture in cell" images as named cell images
  // referenced by a DISPIMG formula instead of a worksheet drawing anchor.
  const cellImagesEntry = archive.FileIndex.find(file => /(?:^|\/)cellimages\.xml$/i.test(file.name));
  if (cellImagesEntry) {
    const cellImagesPath = cellImagesEntry.name.replace(/^Root Entry\//i, '');
    const cellImagesXml = new TextDecoder().decode(new Uint8Array(cellImagesEntry.content));
    const cellImagesDoc = new DOMParser().parseFromString(cellImagesXml, 'application/xml');
    const cellImagesRelsPath = resolvePath(cellImagesPath, `_rels/${cellImagesPath.split('/').pop()}.rels`);
    const cellImagesRelsDoc = new DOMParser().parseFromString(getXml(cellImagesRelsPath), 'application/xml');
    const cellImageByName = new Map<string, string>();
    for (const image of [...cellImagesDoc.getElementsByTagNameNS('*', 'cellImage')]) {
      const properties = image.getElementsByTagNameNS('*', 'cNvPr').item(0);
      const blip = image.getElementsByTagNameNS('*', 'blip').item(0);
      const imageId = blip ? xmlAttribute(blip, 'r:embed') : '';
      const relation = [...cellImagesRelsDoc.getElementsByTagNameNS('*', 'Relationship')].find(rel => rel.getAttribute('Id') === imageId);
      const names = [properties?.getAttribute('name') || '', properties?.getAttribute('descr') || ''].filter(Boolean);
      if (!names.length || !relation) continue;
      const imagePath = resolvePath(cellImagesPath, relation.getAttribute('Target') || '');
      const entry = CFB.find(archive, `Root Entry/${imagePath}`);
      if (entry) {
        const data = toDataUri(new Uint8Array(entry.content), imagePath.split('.').pop() || 'png');
        names.forEach(name => cellImageByName.set(name, data));
      }
    }
    if (cellImageByName.size) {
      for (const file of archive.FileIndex.filter(candidate => /(?:^|\/)worksheets\/sheet\d+\.xml$/i.test(candidate.name))) {
        const sheetPath = file.name.replace(/^Root Entry\//i, '');
        const document = new DOMParser().parseFromString(new TextDecoder().decode(new Uint8Array(file.content)), 'application/xml');
        for (const cell of [...document.getElementsByTagNameNS('*', 'c')]) {
          const formula = cell.getElementsByTagNameNS('*', 'f').item(0)?.textContent || '';
          const value = cell.getElementsByTagNameNS('*', 'v').item(0)?.textContent || '';
          const ids = `${formula} ${value}`.match(/(?:DISPIMG\s*\(\s*)?["']?(ID_[A-Za-z0-9_-]+)["']?/ig) || [];
          const id = ids.map(match => match.match(/ID_[A-Za-z0-9_-]+/i)?.[0] || '').find(candidate => cellImageByName.has(candidate));
          const address = cell.getAttribute('r') || '';
          const coordinate = address.match(/^([A-Z]+)(\d+)$/i);
          if (!id || !coordinate) continue;
          let column = 0;
          for (const letter of coordinate[1].toUpperCase()) column = column * 26 + letter.charCodeAt(0) - 64;
          result.set(`${Number(coordinate[2]) - 1}:${column - 1}`, cellImageByName.get(id)!);
        }
      }
    }
  }

  // Microsoft 365's native "Place in Cell" feature uses value metadata and
  // richData relationships instead of drawing anchors or DISPIMG formulas.
  const paths = archive.FileIndex.map(file => file.name.replace(/^Root Entry\//i, ''));
  const findPath = (pattern: RegExp) => paths.find(path => pattern.test(path));
  const parsePath = (path: string | undefined) => path ? new DOMParser().parseFromString(getXml(path), 'application/xml') : null;
  const metadataPath = findPath(/^xl\/metadata\.xml$/i);
  const richDataPath = findPath(/^xl\/richData\/(?:rd)?richvalue(?:s)?\d*\.xml$/i);
  const richRelPath = findPath(/^xl\/richData\/richvaluerel\d*\.xml$/i);
  const metadataDoc = parsePath(metadataPath);
  const richValueDoc = parsePath(richDataPath);
  const richRelDoc = parsePath(richRelPath);
  if (metadataDoc && richValueDoc && richRelDoc) {
    const metadataTypes = [...metadataDoc.getElementsByTagNameNS('*', 'metadataType')];
    const richTypeIndex = metadataTypes.findIndex(type => /richvalue/i.test(type.getAttribute('name') || '')) + 1;
    const futureMetadata = [...metadataDoc.getElementsByTagNameNS('*', 'futureMetadata')].find(node => /richvalue/i.test(node.getAttribute('name') || ''));
    const futureRecords = futureMetadata ? [...futureMetadata.getElementsByTagNameNS('*', 'bk')] : [];
    const valueRecords = [...metadataDoc.getElementsByTagNameNS('*', 'valueMetadata')][0]?.getElementsByTagNameNS('*', 'bk');
    const richValueRecords = [...richValueDoc.getElementsByTagNameNS('*', 'rv')];
    const relationshipSlots = [...richRelDoc.getElementsByTagNameNS('*', 'rel')];
    const relationshipParts = paths.filter(path => /^xl\/richData\/_rels\/richvaluerel\d*\.xml\.rels$/i.test(path));
    const slotImages = relationshipSlots.map(slot => {
      const id = xmlAttribute(slot, 'r:id');
      for (const relPath of relationshipParts) {
        const relDoc = parsePath(relPath);
        const relation = relDoc && [...relDoc.getElementsByTagNameNS('*', 'Relationship')].find(node => node.getAttribute('Id') === id);
        if (!relation) continue;
        const imagePath = resolvePath('xl/richData/richValueRel.xml', relation.getAttribute('Target') || '');
        const entry = CFB.find(archive, `Root Entry/${imagePath}`);
        if (entry && /\.(?:png|jpe?g|gif|bmp|webp|tiff?)$/i.test(imagePath)) return toDataUri(new Uint8Array(entry.content), imagePath.split('.').pop() || 'png');
      }
      return '';
    });
    const sheetPath = findPath(/^xl\/worksheets\/sheet1\.xml$/i);
    const sheetDoc = parsePath(sheetPath);
    if (sheetDoc && valueRecords) {
      for (const cell of [...sheetDoc.getElementsByTagNameNS('*', 'c')]) {
        const vm = Number(cell.getAttribute('vm'));
        const address = (cell.getAttribute('r') || '').match(/^([A-Z]+)(\d+)$/i);
        if (!Number.isFinite(vm) || !address) continue;
        let valueRecord: Element | undefined;
        // Both zero-based and one-based vm indices exist in Excel workbooks.
        for (const vmIndex of [vm - 1, vm]) {
          const candidate = [...valueRecords][vmIndex];
          if (candidate) { valueRecord = candidate; break; }
        }
        if (!valueRecord) continue;
        const metadataRefs = [...valueRecord.getElementsByTagNameNS('*', 'rc')];
        let richValueIndex = -1;
        for (const ref of metadataRefs) {
          if (richTypeIndex > 0 && Number(ref.getAttribute('t')) !== richTypeIndex) continue;
          const futureIndex = Number(ref.getAttribute('v'));
          const futureRecord = Number.isFinite(futureIndex) ? futureRecords[futureIndex] : null;
          const richIndexText = futureRecord?.getElementsByTagNameNS('*', 'rvb').item(0)?.getAttribute('i') || ref.getAttribute('v');
          const parsedIndex = Number(richIndexText);
          if (Number.isFinite(parsedIndex)) { richValueIndex = parsedIndex; break; }
        }
        const richValue = richValueRecords[richValueIndex];
        if (!richValue) continue;
        const imageSlot = [...richValue.getElementsByTagNameNS('*', 'v')].map(value => Number(value.textContent)).find(index => Number.isInteger(index) && slotImages[index]);
        if (imageSlot === undefined) continue;
        let column = 0;
        for (const letter of address[1].toUpperCase()) column = column * 26 + letter.charCodeAt(0) - 64;
        result.set(`${Number(address[2]) - 1}:${column - 1}`, slotImages[imageSlot]);
      }
    }
  }
  return result;
}

export function exportAssetsToExcel(assets: Asset[]): void {
  exportStyledReport({
    fileName: 'caro-thiet-bi.xlsx', sheetName: 'Danh sách thiết bị', title: 'DANH SÁCH QUẢN LÝ THIẾT BỊ',
    subtitle: `Tổng số thiết bị: ${assets.reduce((sum, asset) => sum + Number(asset.quantity || 1), 0)}`, columns, widths: columnWidths,
    rows: assets.map((asset, index) => [
      asset.stt || String(index + 1), asset.name, asset.department, asset.location,
      asset.categoryGroup || String(asset.sourceData?.categoryGroup || ''), asset.category, asset.model,
      asset.quantity || 1, asset.labelRequired === false ? 'Không' : 'Có', asset.notes || '', asset.supplier, formatDate(asset.inUseDate),
      formatDate(asset.invoiceDate), asset.value, asset.warranty, asset.assetCode || asset.labelCode,
    ]),
  });
}
