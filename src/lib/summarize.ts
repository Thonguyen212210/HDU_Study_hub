import { askAboutDocs } from './content';
import { classifyAiError, isShrinkable } from './ai';
import { detailedSummarySchema, outlineSchema, shortSummarySchema } from './schemas';
import { detailedSummaryPrompt, outlinePrompt, shortSummaryPrompt, sectionListText } from './prompts';
import { docSections, scopeLabel } from './sections';
import { dbGet, dbSet, K } from './storage';
import type { DetailedSection, DetailedSummary, DocRecord, OutlineSummary, Section, ShortSummary, SummaryType } from './types';
import { log } from './log';

export type Scope = 'all' | string[];
export type SummaryResult = ShortSummary | DetailedSummary | OutlineSummary;

export function scopeKey(scope: Scope) {
  return scope === 'all' ? 'all' : [...scope].sort().join(',');
}

export async function loadSummary<T extends SummaryResult>(docId: string, type: SummaryType, scope: Scope) {
  return dbGet<T>(K.summary(docId, type, scopeKey(scope)));
}

async function saveSummary(docId: string, type: SummaryType, scope: Scope, value: SummaryResult) {
  try {
    await dbSet(K.summary(docId, type, scopeKey(scope)), value);
  } catch {
    /* không lưu được thì vẫn hiển thị */
  }
}

const strs = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean) : []);

function chosenSections(doc: DocRecord, scope: Scope): Section[] {
  const all = docSections(doc);
  if (scope === 'all') return all;
  const c = all.filter((s) => scope.includes(s.id));
  return c.length ? c : all;
}

interface SumOpts {
  doc: DocRecord;
  type: SummaryType;
  scope?: Scope;
  signal?: AbortSignal;
  onStatus?: (m: string) => void;
  /** Kết quả từng phần (chỉ kiểu "Chi tiết") */
  onPartial?: (r: DetailedSummary, done: number, total: number) => void;
}

/** Hàm tóm tắt duy nhất cho cả 3 kiểu. */
export async function summarize(opts: SumOpts): Promise<SummaryResult> {
  const scope: Scope = opts.scope && (opts.scope === 'all' || opts.scope.length) ? opts.scope : 'all';
  const { doc, type } = opts;
  let result: SummaryResult;
  if (type === 'short') result = await summarizeShort(doc, scope, opts);
  else if (type === 'detailed') result = await summarizeDetailed(doc, scope, opts);
  else result = await summarizeOutline(doc, scope, opts);
  await saveSummary(doc.id, type, scope, result);
  return result;
}

async function summarizeShort(doc: DocRecord, scope: Scope, opts: SumOpts): Promise<ShortSummary> {
  const res = await askAboutDocs<{ points: unknown[] }>({
    task: `Tóm tắt ngắn gọn: ${doc.name}`,
    scopes: [{ doc, sectionIds: scope }],
    instruction: shortSummaryPrompt(scopeLabel(doc, scope)),
    schema: shortSummarySchema,
    schemaName: 'summary_short',
    signal: opts.signal,
    onStatus: opts.onStatus,
  });
  const points = (Array.isArray(res?.points) ? res.points : [])
    .map((p) => p as Record<string, unknown>)
    .filter((p) => p && typeof p.text === 'string' && p.text.trim())
    .slice(0, 7)
    .map((p) => ({ text: String(p.text).trim(), keywords: strs(p.keywords).slice(0, 3), locator: String(p.locator ?? '').trim() }));
  if (!points.length) throw new Error('Không có ý tóm tắt hợp lệ');
  return { points };
}

async function detailedCall(doc: DocRecord, group: Section[], opts: SumOpts): Promise<DetailedSection[]> {
  const res = await askAboutDocs<{ sections: unknown[] }>({
    task: `Tóm tắt chi tiết: ${doc.name} (${group.map((s) => s.id).join(',')})`,
    scopes: [{ doc, sectionIds: group.map((s) => s.id) }],
    instruction: detailedSummaryPrompt('\n' + sectionListText(group)),
    schema: detailedSummarySchema,
    schemaName: 'summary_detailed',
    signal: opts.signal,
    onStatus: opts.onStatus,
  });
  const list = (Array.isArray(res?.sections) ? res.sections : []).map((s) => s as Record<string, unknown>);
  return group.map((sec, i) => {
    const r = list.find((x) => x?.id === sec.id) ?? (list.length === group.length ? list[i] : undefined);
    const bullets = r ? strs(r.bullets).slice(0, 6) : [];
    if (!r || !bullets.length) {
      return { id: sec.id, title: sec.title, bullets: [], keywords: [], locator: sec.locator, failed: true, error: 'Phần này chưa tóm tắt được – Thử lại' };
    }
    return { id: sec.id, title: String(r.title || sec.title), bullets, keywords: strs(r.keywords).slice(0, 5), locator: String(r.locator || sec.locator) };
  });
}

async function summarizeDetailed(doc: DocRecord, scope: Scope, opts: SumOpts): Promise<DetailedSummary> {
  const sections = chosenSections(doc, scope);
  const out: DetailedSection[] = sections.map((s) => ({ id: s.id, title: s.title, bullets: [], keywords: [], locator: s.locator }));
  let perCall = 4;
  let i = 0;
  let firstError: unknown;
  // Chạy LẦN LƯỢT, mỗi lúc 1 lời gọi, hiện kết quả từng phần ngay khi xong
  while (i < sections.length) {
    const group = sections.slice(i, i + perCall);
    opts.onStatus?.(`Đang tóm tắt phần ${Math.min(i + group.length, sections.length)}/${sections.length}`);
    try {
      const res = await detailedCall(doc, group, opts);
      res.forEach((r) => (out[sections.findIndex((s) => s.id === r.id)] = r));
      i += group.length;
    } catch (err) {
      const info = classifyAiError(err);
      if (info.kind === 'aborted') throw err;
      if (isShrinkable(err) && perCall > 1) {
        perCall = Math.max(1, Math.floor(perCall / 2));
        log(doc.name, `Tóm tắt chi tiết bị cắt, giảm còn ${perCall} phần mỗi lượt`, 'warn');
        continue;
      }
      firstError ??= err;
      group.forEach((g) => {
        const k = sections.findIndex((s) => s.id === g.id);
        out[k] = { ...out[k], failed: true, error: info.userMessage };
      });
      i += group.length;
      if (['auth', 'not_found', 'offline'].includes(info.kind)) {
        // Lỗi chung: đánh dấu các phần còn lại và dừng
        for (let k = i; k < sections.length; k++) out[k] = { ...out[k], failed: true, error: info.userMessage };
        break;
      }
    }
    opts.onPartial?.({ sections: [...out] }, Math.min(i, sections.length), sections.length);
  }
  if (out.every((s) => s.failed) && firstError) throw firstError;
  return { sections: out };
}

/** Tóm tắt lại một phần bị lỗi trong kiểu "Chi tiết". */
export async function retryDetailedSection(doc: DocRecord, scope: Scope, current: DetailedSummary, sectionId: string, signal?: AbortSignal) {
  const sec = docSections(doc).find((s) => s.id === sectionId);
  if (!sec) return current;
  const [r] = await detailedCall(doc, [sec], { doc, type: 'detailed', signal });
  const next = { sections: current.sections.map((s) => (s.id === sectionId ? r : s)) };
  await saveSummary(doc.id, 'detailed', scope, next);
  return next;
}

async function outlineCall(doc: DocRecord, sections: Section[] | 'all', label: string, maxLines: number, opts: SumOpts) {
  const res = await askAboutDocs<{ items: unknown[] }>({
    task: `Dàn ý: ${doc.name}`,
    scopes: [{ doc, sectionIds: sections === 'all' ? 'all' : sections.map((s) => s.id) }],
    instruction: outlinePrompt(label, maxLines),
    schema: outlineSchema,
    schemaName: 'summary_outline',
    signal: opts.signal,
    onStatus: opts.onStatus,
  });
  return (Array.isArray(res?.items) ? res.items : [])
    .map((x) => x as Record<string, unknown>)
    .filter((x) => x && typeof x.text === 'string' && x.text.trim())
    .map((x) => {
      // Ép level về 1–3 bằng code
      let level = Math.round(Number(x.level));
      if (!Number.isFinite(level)) level = 2;
      level = Math.min(3, Math.max(1, level));
      return { level, text: String(x.text).trim(), locator: String(x.locator ?? '').trim() };
    })
    .slice(0, maxLines);
}

async function summarizeOutline(doc: DocRecord, scope: Scope, opts: SumOpts): Promise<OutlineSummary> {
  const sections = chosenSections(doc, scope);
  if (sections.length <= 4) {
    const items = await outlineCall(doc, scope === 'all' ? 'all' : sections, scopeLabel(doc, scope), 40, opts);
    if (!items.length) throw new Error('Dàn ý rỗng');
    return { items };
  }
  // Tài liệu dài: dàn ý theo từng phần rồi ghép; cấp 1 là tiêu đề các phần
  const items: OutlineSummary['items'] = [];
  const perSection = Math.max(4, Math.floor(40 / sections.length));
  let firstError: unknown;
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    opts.onStatus?.(`Đang lập dàn ý phần ${i + 1}/${sections.length}`);
    items.push({ level: 1, text: s.title, locator: s.locator });
    try {
      const sub = await outlineCall(doc, [s], `phần "${s.title}" (${s.locator}). Không lặp lại tiêu đề phần; chỉ dùng level 2 và 3`, perSection, opts);
      items.push(...sub.filter((x) => x.level > 1 || x.text !== s.title).map((x) => ({ ...x, level: Math.max(2, x.level) })));
    } catch (err) {
      if (classifyAiError(err).kind === 'aborted') throw err;
      firstError ??= err;
      items.push({ level: 2, text: '(Phần này chưa lập dàn ý được – bấm Tạo lại)', locator: '' });
    }
  }
  if (items.every((x) => x.level === 1 || x.text.startsWith('(Phần này')) && firstError) throw firstError;
  return { items };
}
