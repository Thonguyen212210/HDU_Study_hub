import { log, errorText } from './log';

export const MAX_FILE_BYTES = 30 * 1024 * 1024;
export const MAX_FILES_PER_BATCH = 10;
export const ACCEPT = '.pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,.jpg,.jpeg,.png,.webp,.heic';

export const MSG = {
  legacy: 'Đây là định dạng Office cũ. Hãy mở tệp, chọn Lưu thành .docx/.pptx/.xlsx rồi tải lại.',
  tooBig: 'Tệp lớn hơn 30MB. Hãy nén hoặc tách thành nhiều tệp nhỏ hơn.',
  empty: 'Không tìm thấy nội dung đọc được. Nếu là ảnh chụp, hãy chụp rõ nét hơn.',
  pdf: 'Không đọc được PDF này (có thể đặt mật khẩu hoặc bị hỏng). Hãy mở khóa hoặc xuất lại PDF.',
  wrong: (ext: string) => `Tệp không đúng định dạng .${ext}. Hãy kiểm tra lại tệp.`,
  unsupported: 'Định dạng này chưa được hỗ trợ. Hãy dùng PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), ảnh (JPG, PNG) hoặc văn bản (.txt).',
  tooShort: 'Tệp có quá ít nội dung (dưới 50 từ). Hãy chọn tài liệu dài hơn.',
  lib: (ext: string) => `Không nạp được thư viện đọc .${ext}. Hãy tải lại trang rồi thử lại.`,
};

export class FileError extends Error {
  constructor(message: string, public raw?: string) {
    super(message);
    this.name = 'FileError';
  }
}

export type FileType = 'txt' | 'md' | 'csv' | 'docx' | 'pptx' | 'xlsx' | 'pdf' | 'jpg' | 'png' | 'webp' | 'heic';

const MIME: Record<FileType, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
};

export function getExt(name: string) {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

function normExt(ext: string): FileType | null {
  if (ext === 'jpeg') return 'jpg';
  return (Object.keys(MIME) as FileType[]).includes(ext as FileType) ? (ext as FileType) : null;
}

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);

/** Bước 1: kiểm tra tệp (đuôi + vài byte đầu). Không tin file.type. */
export async function checkFile(file: File): Promise<{ type: FileType; mime: string }> {
  const ext = getExt(file.name);
  if (['doc', 'ppt', 'xls'].includes(ext)) throw new FileError(MSG.legacy);
  const type = normExt(ext);
  if (!type) throw new FileError(MSG.unsupported, `Đuôi tệp: .${ext || '(không có)'}`);
  if (file.size === 0) throw new FileError(MSG.empty, 'Tệp 0 byte');
  if (file.size > MAX_FILE_BYTES) throw new FileError(MSG.tooBig, `Dung lượng ${file.size} byte`);

  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const isOle = startsWith(head, [0xd0, 0xcf, 0x11, 0xe0]);
  const isZip = startsWith(head, [0x50, 0x4b]);

  if (isOle && ['docx', 'pptx', 'xlsx'].includes(type)) throw new FileError(MSG.legacy, 'Tệp là định dạng OLE (Office cũ) dù đuôi mới');
  switch (type) {
    case 'pdf':
      // %PDF có thể không nằm ngay byte 0 với một số tệp; kiểm tra 1KB đầu
      if (!startsWith(head, [0x25, 0x50, 0x44, 0x46])) {
        const first = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer());
        if (!first.includes('%PDF')) throw new FileError(MSG.pdf, 'Không thấy chữ ký %PDF');
      }
      break;
    case 'docx':
    case 'pptx':
    case 'xlsx':
      if (!isZip) throw new FileError(MSG.wrong(type), 'Không có chữ ký ZIP (PK)');
      break;
    case 'jpg':
      if (!startsWith(head, [0xff, 0xd8, 0xff])) throw new FileError(MSG.wrong('jpg'), 'Không có chữ ký JPEG');
      break;
    case 'png':
      if (!startsWith(head, [0x89, 0x50, 0x4e, 0x47])) throw new FileError(MSG.wrong('png'), 'Không có chữ ký PNG');
      break;
    case 'webp':
      if (!startsWith(head, [0x52, 0x49, 0x46, 0x46]) || !startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)) throw new FileError(MSG.wrong('webp'), 'Không có chữ ký WEBP');
      break;
    case 'heic':
      if (!startsWith(head, [0x66, 0x74, 0x79, 0x70], 4)) throw new FileError(MSG.wrong('heic'), 'Không có chữ ký ftyp');
      break;
    default:
      if (isOle || isZip) throw new FileError(MSG.wrong(type), 'Tệp văn bản nhưng nội dung là nhị phân');
  }
  return { type, mime: MIME[type] };
}

export interface ReadResult {
  kind: 'text' | 'binary';
  text?: string;
  blob?: Blob;
  mime: string;
  pageCount?: number;
  warnings: string[];
}

// ---------- TXT / MD / CSV ----------
async function readPlain(file: File): Promise<ReadResult> {
  let text = await file.text();
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const warnings: string[] = [];
  const bad = (text.match(/�/g) || []).length;
  if (text.length && bad / text.length > 0.02) warnings.push('Tệp có vẻ không phải mã hóa UTF-8, một số chữ có thể bị lỗi. Hãy lưu lại tệp dạng UTF-8.');
  return { kind: 'text', text, mime: 'text/plain', warnings };
}

// ---------- DOCX ----------
function htmlToStructuredText(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('img').forEach((n) => n.remove());
  const lines: string[] = [];
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  const walk = (el: Element) => {
    for (const node of Array.from(el.children)) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'h1') lines.push(`# ${clean(node.textContent || '')}`);
      else if (tag === 'h2') lines.push(`## ${clean(node.textContent || '')}`);
      else if (/^h[3-6]$/.test(tag)) lines.push(`### ${clean(node.textContent || '')}`);
      else if (tag === 'ul' || tag === 'ol') {
        node.querySelectorAll(':scope > li').forEach((li) => lines.push(`- ${clean(li.textContent || '')}`));
      } else if (tag === 'table') {
        node.querySelectorAll('tr').forEach((tr) => {
          const cells = Array.from(tr.querySelectorAll('td,th')).map((c) => clean(c.textContent || ''));
          if (cells.some(Boolean)) lines.push(cells.join(' | '));
        });
        lines.push('');
      } else if (tag === 'p') {
        const t = clean(node.textContent || '');
        if (t) lines.push(t);
      } else walk(node);
    }
  };
  walk(doc.body);
  return lines.filter((l, i) => l || lines[i - 1]).join('\n').trim();
}

async function readDocx(file: File): Promise<ReadResult> {
  let mammoth;
  try {
    mammoth = (await import('mammoth/mammoth.browser')).default;
  } catch (err) {
    log(file.name, `Không nạp được thư viện đọc .docx: ${errorText(err)}`, 'error');
    throw new FileError(MSG.lib('docx'), errorText(err));
  }
  const arrayBuffer = await file.arrayBuffer();
  let text = '';
  try {
    const res = await mammoth.convertToHtml({ arrayBuffer });
    text = htmlToStructuredText(res.value);
  } catch (err) {
    log(file.name, `convertToHtml lỗi, thử extractRawText: ${errorText(err)}`, 'warn');
    try {
      text = (await mammoth.extractRawText({ arrayBuffer })).value;
    } catch (err2) {
      throw new FileError(MSG.wrong('docx'), errorText(err2));
    }
  }
  return { kind: 'text', text, mime: MIME.docx, warnings: [] };
}

// ---------- PPTX ----------
const slideNum = (path: string) => Number(path.match(/(\d+)\.xml$/)?.[1] ?? 0);

function xmlText(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const paras = Array.from(doc.getElementsByTagNameNS(A, 'p'));
  return paras
    .map((p) => Array.from(p.getElementsByTagNameNS(A, 't')).map((t) => t.textContent || '').join(''))
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n');
}

async function readPptx(file: File): Promise<ReadResult> {
  let JSZip;
  try {
    JSZip = (await import('jszip')).default;
  } catch (err) {
    log(file.name, `Không nạp được thư viện đọc .pptx: ${errorText(err)}`, 'error');
    throw new FileError(MSG.lib('pptx'), errorText(err));
  }
  let zip;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer());
  } catch (err) {
    throw new FileError(MSG.wrong('pptx'), errorText(err));
  }
  const slidePaths = Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p));
  if (!slidePaths.length) throw new FileError(MSG.wrong('pptx'), 'Không tìm thấy ppt/slides/slideN.xml');

  // Thứ tự slide từ presentation.xml + rels; lỗi thì sắp theo số
  let ordered: string[] = [];
  try {
    const pres = await zip.file('ppt/presentation.xml')?.async('string');
    const rels = await zip.file('ppt/_rels/presentation.xml.rels')?.async('string');
    if (pres && rels) {
      const relDoc = new DOMParser().parseFromString(rels, 'application/xml');
      const map = new Map<string, string>();
      Array.from(relDoc.getElementsByTagName('Relationship')).forEach((r) => {
        const target = r.getAttribute('Target') || '';
        map.set(r.getAttribute('Id') || '', 'ppt/' + target.replace(/^\/?ppt\//, '').replace(/^\.\.\//, ''));
      });
      const presDoc = new DOMParser().parseFromString(pres, 'application/xml');
      const ids = Array.from(presDoc.getElementsByTagNameNS('*', 'sldId'));
      ordered = ids
        .map((n) => n.getAttribute('r:id') || n.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || '')
        .map((id) => map.get(id) || '')
        .filter((p) => slidePaths.includes(p));
    }
  } catch (err) {
    log(file.name, `Không đọc được thứ tự slide, sắp theo số: ${errorText(err)}`, 'warn');
  }
  if (ordered.length !== slidePaths.length) ordered = [...slidePaths].sort((a, b) => slideNum(a) - slideNum(b));

  const blocks: string[] = [];
  let imageOnly = 0;
  for (let i = 0; i < ordered.length; i++) {
    const n = i + 1;
    const xml = await zip.file(ordered[i])!.async('string');
    const body = xmlText(xml);
    // Ghi chú diễn giả: đọc từ rels của slide, dự phòng theo số
    let notes = '';
    try {
      const relPath = ordered[i].replace('slides/', 'slides/_rels/') + '.rels';
      const relXml = await zip.file(relPath)?.async('string');
      const m = relXml?.match(/Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/);
      const notesPath = m ? `ppt/notesSlides/${m[1]}` : `ppt/notesSlides/notesSlide${slideNum(ordered[i])}.xml`;
      const notesXml = await zip.file(notesPath)?.async('string');
      if (notesXml) notes = xmlText(notesXml).replace(/^\d+$/gm, '').trim();
    } catch {
      /* bỏ qua ghi chú */
    }
    if (!body && !notes) {
      imageOnly++;
      blocks.push(`[Slide ${n}: chỉ có hình ảnh]`);
    } else {
      blocks.push(`[Slide ${n}]\n${body}${notes ? `\nGhi chú: ${notes}` : ''}`);
    }
  }
  const warnings: string[] = [];
  if (imageOnly / ordered.length > 0.5) warnings.push('Nhiều slide chỉ chứa hình. Hãy xuất PowerPoint sang PDF rồi tải lại để AI đọc được cả hình.');
  return { kind: 'text', text: blocks.join('\n\n'), mime: MIME.pptx, warnings };
}

// ---------- XLSX ----------
async function readXlsx(file: File): Promise<ReadResult> {
  let XLSX;
  try {
    XLSX = await import('xlsx');
  } catch (err) {
    log(file.name, `Không nạp được thư viện đọc .xlsx: ${errorText(err)}`, 'error');
    throw new FileError(MSG.lib('xlsx'), errorText(err));
  }
  let wb;
  try {
    wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  } catch (err) {
    throw new FileError(MSG.wrong('xlsx'), errorText(err));
  }
  const warnings: string[] = [];
  const parts: string[] = [];
  let total = 0;
  const LIMIT = 80_000;
  const sheetsMeta = wb.Workbook?.Sheets ?? [];
  for (const name of wb.SheetNames) {
    const meta = sheetsMeta.find((s) => s.name === name);
    if (meta && meta.Hidden) continue;
    const ws = wb.Sheets[name];
    let csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false });
    const lines = csv.split('\n').filter((l) => l.replace(/,/g, '').trim());
    if (lines.length > 300) warnings.push(`Đã đọc 300 dòng đầu của sheet ${name}`);
    csv = lines.slice(0, 300).join('\n');
    if (!csv.trim()) continue;
    let block = `[Sheet: ${name}]\n${csv}`;
    if (total + block.length > LIMIT) {
      block = block.slice(0, Math.max(0, LIMIT - total));
      warnings.push(`Bảng tính quá dài, chỉ đọc khoảng 80.000 ký tự đầu (dừng ở sheet ${name}).`);
      parts.push(block);
      break;
    }
    total += block.length;
    parts.push(block);
  }
  return { kind: 'text', text: parts.join('\n\n'), mime: MIME.xlsx, warnings };
}

// ---------- PDF ----------
async function readPdf(file: File): Promise<ReadResult> {
  const warnings: string[] = [];
  let pageCount: number | undefined;
  try {
    const { PDFDocument } = await import('pdf-lib');
    const pdf = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false });
    pageCount = pdf.getPageCount();
    if (pdf.isEncrypted) warnings.push('PDF này có đặt bảo vệ. Nếu AI không đọc được, hãy mở khóa hoặc xuất lại PDF.');
  } catch (err) {
    // Không lấy được số trang thì bỏ qua, không báo lỗi
    log(file.name, `Không lấy được số trang (bỏ qua): ${errorText(err)}`, 'warn');
  }
  return { kind: 'binary', blob: file, mime: MIME.pdf, pageCount, warnings };
}

// ---------- ẢNH ----------
async function readImage(file: File, mime: string): Promise<ReadResult> {
  try {
    const bmp = await createImageBitmap(file);
    const long = Math.max(bmp.width, bmp.height);
    if (long <= 2000) {
      bmp.close?.();
      return { kind: 'binary', blob: file, mime, warnings: [] };
    }
    const scale = 2000 / long;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) throw new Error('toBlob trả về null');
    log(file.name, `Đã thu nhỏ ảnh về ${canvas.width}×${canvas.height}`);
    return { kind: 'binary', blob, mime: 'image/jpeg', warnings: [] };
  } catch (err) {
    // Không giải mã được (ví dụ HEIC) thì gửi nguyên bản
    log(file.name, `Không giải mã được ảnh, gửi nguyên bản: ${errorText(err)}`, 'warn');
    return { kind: 'binary', blob: file, mime, warnings: [] };
  }
}

/** Bước 2: đọc nội dung theo từng loại. */
export async function readFileContent(file: File, type: FileType, mime: string): Promise<ReadResult> {
  switch (type) {
    case 'txt':
    case 'md':
    case 'csv':
      return readPlain(file);
    case 'docx':
      return readDocx(file);
    case 'pptx':
      return readPptx(file);
    case 'xlsx':
      return readXlsx(file);
    case 'pdf':
      return readPdf(file);
    default:
      return readImage(file, mime);
  }
}
