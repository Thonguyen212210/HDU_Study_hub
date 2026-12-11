import type { DocRecord, Section } from './types';
import { countWords } from './utils';

const TARGET_WORDS = 1200;
const MAX_SECTION_WORDS = 3000;

interface Block {
  start: number;
  end: number;
  title: string;
  locator: string;
  kind: 'heading' | 'slide' | 'sheet' | 'plain';
  slide?: number;
}

/** Chia một đoạn dài theo ranh giới đoạn văn, mỗi phần khoảng `size` từ. */
function splitByWords(text: string, start: number, end: number, size: number): [number, number][] {
  const out: [number, number][] = [];
  let cur = start;
  while (cur < end) {
    const slice = text.slice(cur, end);
    if (countWords(slice) <= size * 1.3) {
      out.push([cur, end]);
      break;
    }
    // tìm vị trí kết thúc sau khoảng `size` từ
    const re = /\S+/g;
    let m: RegExpExecArray | null;
    let n = 0;
    let cut = end;
    while ((m = re.exec(slice))) {
      n++;
      if (n >= size) {
        cut = cur + m.index + m[0].length;
        break;
      }
    }
    // ưu tiên cắt tại xuống dòng gần nhất phía sau
    const nl = text.indexOf('\n', cut);
    if (nl > 0 && nl < end && nl - cut < 1500) cut = nl + 1;
    out.push([cur, cut]);
    cur = cut;
  }
  return out;
}

/** Tạo danh sách phần cục bộ (dữ liệu dự phòng, không gọi AI). */
export function buildLocalSections(text: string): Section[] {
  const markerRe = /^(#{1,3}\s+.+|\[Slide (\d+)(?::[^\]]*)?\]|\[Sheet: ([^\]]+)\])\s*$/gm;
  const marks: Block[] = [];
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(text))) {
    const line = m[1];
    if (line.startsWith('#')) {
      marks.push({ start: m.index, end: 0, title: line.replace(/^#+\s*/, '').slice(0, 80), locator: `Mục: ${line.replace(/^#+\s*/, '').slice(0, 40)}`, kind: 'heading' });
    } else if (m[2]) {
      marks.push({ start: m.index, end: 0, title: `Slide ${m[2]}`, locator: `Slide ${m[2]}`, kind: 'slide', slide: Number(m[2]) });
    } else if (m[3]) {
      marks.push({ start: m.index, end: 0, title: `Sheet ${m[3]}`, locator: `Sheet ${m[3]}`, kind: 'sheet' });
    }
  }

  let blocks: Block[] = [];
  if (!marks.length) {
    blocks = splitByWords(text, 0, text.length, TARGET_WORDS).map(([s, e], i) => ({ start: s, end: e, title: `Phần ${i + 1}`, locator: `Phần ${i + 1}`, kind: 'plain' }));
  } else {
    if (marks[0].start > 0 && countWords(text.slice(0, marks[0].start)) > 30) {
      blocks.push({ start: 0, end: marks[0].start, title: 'Mở đầu', locator: 'Mở đầu', kind: 'plain' });
    } else {
      marks[0].start = 0;
    }
    marks.forEach((mk, i) => {
      blocks.push({ ...mk, end: i + 1 < marks.length ? marks[i + 1].start : text.length });
    });
  }

  // Gộp các khối nhỏ liền nhau (đặc biệt là slide) để mỗi phần khoảng 1.200 từ
  const merged: Block[] = [];
  for (const b of blocks) {
    const prev = merged[merged.length - 1];
    const words = countWords(text.slice(b.start, b.end));
    const prevWords = prev ? countWords(text.slice(prev.start, prev.end)) : 0;
    const canMerge =
      prev &&
      prev.kind === b.kind &&
      (b.kind === 'slide' ? prevWords + words <= TARGET_WORDS / 2 : prevWords < 80 || words < 40) &&
      prevWords + words <= TARGET_WORDS;
    if (canMerge) {
      prev.end = b.end;
      if (b.kind === 'slide') {
        const first = prev.locator.match(/Slide (\d+)/)?.[1];
        prev.locator = `Slide ${first}–${b.slide}`;
        prev.title = prev.locator;
      } else if (b.kind === 'heading') {
        prev.title = `${prev.title}; ${b.title}`.slice(0, 80);
      }
    } else merged.push({ ...b });
  }

  // Tách các phần quá dài
  const sections: Section[] = [];
  for (const b of merged) {
    const words = countWords(text.slice(b.start, b.end));
    if (words > MAX_SECTION_WORDS) {
      const parts = splitByWords(text, b.start, b.end, TARGET_WORDS);
      parts.forEach(([s, e], i) => sections.push({ id: '', title: `${b.title} (${i + 1})`, locator: b.locator, start: s, end: e, words: countWords(text.slice(s, e)) }));
    } else if (words > 0) {
      sections.push({ id: '', title: b.title, locator: b.locator, start: b.start, end: b.end, words });
    }
  }
  return sections.map((s, i) => ({ ...s, id: `s${i + 1}` }));
}

export function buildBinarySections(pageCount?: number): Section[] {
  if (!pageCount || pageCount <= 10) {
    return [{ id: 's1', title: 'Toàn bộ tài liệu', locator: pageCount ? `Trang 1–${pageCount}` : 'Toàn bộ tài liệu' }];
  }
  const out: Section[] = [];
  for (let p = 1, i = 1; p <= pageCount; p += 10, i++) {
    const end = Math.min(pageCount, p + 9);
    out.push({ id: `s${i}`, title: `Trang ${p}–${end}`, locator: `Trang ${p}–${end}` });
  }
  return out;
}

export function sectionText(text: string, s: Section) {
  return text.slice(s.start ?? 0, s.end ?? text.length);
}

/** Gom các phần thành nhóm ~2.500–3.500 từ để gửi cho AI. */
export function groupSections(sections: Section[], maxWords = 3000): Section[][] {
  const groups: Section[][] = [];
  let cur: Section[] = [];
  let words = 0;
  for (const s of sections) {
    const w = s.words ?? 0;
    if (cur.length && words + w > maxWords) {
      groups.push(cur);
      cur = [];
      words = 0;
    }
    cur.push(s);
    words += w;
  }
  if (cur.length) groups.push(cur);
  return groups;
}

export function docSections(doc: DocRecord) {
  return doc.sections.length ? doc.sections : doc.kind === 'binary' ? buildBinarySections(doc.pageCount) : [];
}

export function scopeLabel(doc: DocRecord, sectionIds: string[] | 'all') {
  if (sectionIds === 'all') return 'toàn bộ tài liệu';
  const titles = docSections(doc).filter((s) => sectionIds.includes(s.id)).map((s) => `"${s.title}" (${s.locator})`);
  return titles.length ? `các phần ${titles.join(', ')} của tài liệu` : 'toàn bộ tài liệu';
}
