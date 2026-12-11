import { askAboutDocs } from './content';
import { classifyAiError, isShrinkable, AiError } from './ai';
import { mcqSchema, fillSchema, explainSchema } from './schemas';
import { mcqPrompt, fillPrompt, explainPrompt } from './prompts';
import { docSections, groupSections } from './sections';
import type { DocRecord, FillQuestion, Level, LevelChoice, McqQuestion, Question, Section } from './types';
import { normalize, shuffle, stripDiacritics, uid } from './utils';
import { log } from './log';

const MAX_PER_CALL = 10;
const LEVELS: Level[] = ['nhan_biet', 'thong_hieu', 'van_dung', 'van_dung_cao'];
const BANNED = /(tất cả (đều|các|những)?\s*(đáp án|phương án|ý)?\s*(trên)?\s*(đều)?\s*(đúng|sai))|(cả [a-d] và [a-d])|(all of the above|none of the above)/i;
export const BLANK = '_____';

type QType = 'mcq' | 'fill_blank';

// ---------- Kiểm tra từng câu bằng code ----------
function asLevel(l: unknown, fallback: LevelChoice): Level {
  if (LEVELS.includes(l as Level)) return l as Level;
  return fallback === 'tron' ? 'thong_hieu' : fallback;
}

export function validateMcq(raw: unknown, docId: string, validSections: Set<string>, level: LevelChoice): McqQuestion | null {
  const q = raw as Record<string, unknown>;
  if (!q || typeof q.question !== 'string' || !q.question.trim()) return null;
  if (!Array.isArray(q.options) || q.options.length !== 4) return null;
  const options = q.options.map((o) => String(o ?? '').replace(/^\s*[A-Da-d][.)]\s+/, '').trim());
  if (options.some((o) => !o)) return null;
  if (new Set(options.map(normalize)).size !== 4) return null;
  if (options.some((o) => BANNED.test(o))) return null;
  const ai = Number(q.answerIndex);
  if (!Number.isInteger(ai) || ai < 0 || ai > 3) return null;
  // Xáo trộn vị trí phương án bằng code, cập nhật answerIndex
  const order = shuffle([0, 1, 2, 3]);
  const sectionId = typeof q.sectionId === 'string' && validSections.has(q.sectionId) ? q.sectionId : [...validSections][0];
  return {
    id: uid('q'),
    type: 'mcq',
    docId,
    sectionId,
    question: q.question.trim(),
    options: order.map((i) => options[i]),
    answerIndex: order.indexOf(ai),
    explanation: String(q.explanation ?? '').trim() || 'Xem trích dẫn trong tài liệu.',
    sourceQuote: String(q.sourceQuote ?? '').trim(),
    location: String(q.location ?? '').trim() || 'Tài liệu',
    topic: String(q.topic ?? '').trim(),
    level: asLevel(q.level, level),
  };
}

export function validateFill(raw: unknown, docId: string, validSections: Set<string>, level: LevelChoice): FillQuestion | null {
  const q = raw as Record<string, unknown>;
  if (!q || typeof q.sentence !== 'string') return null;
  const sentence = q.sentence.replace(/_{3,}/g, BLANK).trim();
  if (sentence.split(BLANK).length !== 2) return null;
  const answers = Array.isArray(q.answers) ? q.answers.map((a) => String(a ?? '').trim()).filter(Boolean) : [];
  if (!answers.length) return null;
  const answerNorm = new Set(answers.map(normalize));
  const distractors = Array.isArray(q.distractors)
    ? [...new Set(q.distractors.map((a) => String(a ?? '').trim()).filter((d) => d && !answerNorm.has(normalize(d))))].slice(0, 4)
    : [];
  const sectionId = typeof q.sectionId === 'string' && validSections.has(q.sectionId) ? q.sectionId : [...validSections][0];
  return {
    id: uid('q'),
    type: 'fill_blank',
    docId,
    sectionId,
    sentence,
    answers,
    distractors,
    hint: String(q.hint ?? '').trim(),
    explanation: String(q.explanation ?? '').trim() || 'Xem trích dẫn trong tài liệu.',
    sourceQuote: String(q.sourceQuote ?? '').trim(),
    location: String(q.location ?? '').trim() || 'Tài liệu',
    topic: String(q.topic ?? '').trim(),
    level: asLevel(q.level, level),
  };
}

export function questionKey(q: Question) {
  return normalize(q.type === 'mcq' ? q.question : q.sentence).replace(/[^\p{L}\p{N} ]/gu, '');
}

export function questionText(q: Question) {
  return q.type === 'mcq' ? q.question : q.sentence;
}

// ---------- Chấm điền khuyết ----------
export function checkFill(q: FillQuestion, value: string) {
  const v = normalize(value);
  if (!v) return false;
  return q.answers.some((a) => {
    const n = normalize(a);
    if (n === v) return true;
    if (n.replace(/\s/g, '') === v.replace(/\s/g, '')) return true;
    // chấp nhận gõ thiếu dấu với từ đủ dài
    return n.length >= 4 && stripDiacritics(n) === stripDiacritics(v);
  });
}

// ---------- Gọi AI có thu nhỏ yêu cầu ----------
interface CallCtx {
  doc: DocRecord;
  sections: Section[];
  type: QType;
  level: LevelChoice;
  focus?: string;
  signal?: AbortSignal;
  onStatus?: (m: string) => void;
}

async function callBatch(ctx: CallCtx, count: number, avoid: string[]): Promise<{ questions: Question[]; note: string }> {
  let n = Math.min(count, MAX_PER_CALL);
  let lastErr: unknown;
  // JSON hỏng / bị cắt: thử lại tối đa 2 lần, mỗi lần giảm một nửa số câu
  for (let tryNo = 0; tryNo < 3; tryNo++) {
    try {
      const promptArgs = { count: n, level: ctx.level, sections: ctx.sections.map((s) => ({ id: s.id, title: s.title, locator: s.locator })), avoid, focus: ctx.focus };
      const res = await askAboutDocs<{ questions: unknown[]; note?: string }>({
        task: `${ctx.type === 'mcq' ? 'Trắc nghiệm' : 'Điền khuyết'}: ${ctx.doc.name} (${n} câu)`,
        scopes: [{ doc: ctx.doc, sectionIds: ctx.sections.map((s) => s.id) }],
        instruction: ctx.type === 'mcq' ? mcqPrompt(promptArgs) : fillPrompt(promptArgs),
        schema: ctx.type === 'mcq' ? mcqSchema : fillSchema,
        schemaName: ctx.type === 'mcq' ? 'mcq' : 'fill_blank',
        signal: ctx.signal,
        onStatus: ctx.onStatus,
      });
      const valid = new Set(ctx.sections.map((s) => s.id));
      const list = Array.isArray(res?.questions) ? res.questions : [];
      const out: Question[] = [];
      let dropped = 0;
      for (const r of list) {
        const q = ctx.type === 'mcq' ? validateMcq(r, ctx.doc.id, valid, ctx.level) : validateFill(r, ctx.doc.id, valid, ctx.level);
        if (q) out.push(q);
        else dropped++;
      }
      if (dropped) log(ctx.doc.name, `Đã loại ${dropped} câu sai cấu trúc`, 'warn');
      return { questions: out, note: typeof res?.note === 'string' ? res.note : '' };
    } catch (err) {
      lastErr = err;
      if (isShrinkable(err) && tryNo < 2 && n > 1) {
        n = Math.max(1, Math.floor(n / 2));
        log(ctx.doc.name, `Kết quả lỗi định dạng, thử lại với ${n} câu`, 'warn');
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export interface GenerateOptions {
  docs: { doc: DocRecord; sectionIds: string[] | 'all'; count: number }[];
  type: QType;
  level: LevelChoice;
  focus?: string;
  existing?: Question[];
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, msg?: string) => void;
}

export interface GenerateResult {
  questions: Question[];
  notice?: string;
  partialError?: string;
}

/** Chia số câu theo độ dài mỗi nhóm phần, mỗi nhóm ít nhất 1 câu. */
function allocate(groups: Section[][], total: number): number[] {
  const weights = groups.map((g) => Math.max(1, g.reduce((a, s) => a + (s.words ?? 500), 0)));
  if (groups.length >= total) {
    // nhiều nhóm hơn số câu: chọn các nhóm dài nhất
    const idx = weights.map((w, i) => [w, i]).sort((a, b) => b[0] - a[0]).slice(0, total).map((x) => x[1]);
    return groups.map((_, i) => (idx.includes(i) ? 1 : 0));
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  const alloc = weights.map((w) => Math.max(1, Math.floor((w / sum) * total)));
  let diff = total - alloc.reduce((a, b) => a + b, 0);
  const order = weights.map((w, i) => [w, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  let k = 0;
  while (diff !== 0 && k < 1000) {
    const i = order[k % order.length];
    if (diff > 0) {
      alloc[i]++;
      diff--;
    } else if (alloc[i] > 1) {
      alloc[i]--;
      diff++;
    }
    k++;
  }
  return alloc;
}

export async function generateQuestions(opts: GenerateOptions): Promise<GenerateResult> {
  const seen = new Set((opts.existing ?? []).map(questionKey));
  const avoid = (opts.existing ?? []).map(questionText);
  const all: Question[] = [];
  const notes: string[] = [];
  let partialError: string | undefined;
  const totalWanted = opts.docs.reduce((a, d) => a + d.count, 0);

  // Lập danh sách lời gọi
  const plan: { doc: DocRecord; sections: Section[]; count: number }[] = [];
  for (const d of opts.docs) {
    const sections = docSections(d.doc);
    const chosen = d.sectionIds === 'all' ? sections : sections.filter((s) => (d.sectionIds as string[]).includes(s.id));
    const use = chosen.length ? chosen : sections;
    if (d.doc.kind === 'text') {
      const groups = groupSections(use);
      const alloc = allocate(groups, d.count);
      groups.forEach((g, i) => {
        let left = alloc[i];
        while (left > 0) {
          const n = Math.min(MAX_PER_CALL, left);
          plan.push({ doc: d.doc, sections: g, count: n });
          left -= n;
        }
      });
    } else {
      let left = d.count;
      while (left > 0) {
        const n = Math.min(MAX_PER_CALL, left);
        plan.push({ doc: d.doc, sections: use, count: n });
        left -= n;
      }
    }
  }

  const addUnique = (qs: Question[]) => {
    let added = 0;
    for (const q of qs) {
      const k = questionKey(q);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      all.push(q);
      avoid.push(questionText(q));
      added++;
    }
    return added;
  };

  for (let i = 0; i < plan.length; i++) {
    const p = plan[i];
    opts.onProgress?.(all.length, totalWanted, `Đang tạo câu hỏi… (${Math.min(all.length, totalWanted)}/${totalWanted})`);
    try {
      const r = await callBatch(
        { doc: p.doc, sections: p.sections, type: opts.type, level: opts.level, focus: opts.focus, signal: opts.signal, onStatus: (m) => opts.onProgress?.(all.length, totalWanted, m) },
        p.count,
        avoid,
      );
      addUnique(r.questions.slice(0, p.count));
      if (r.note?.trim()) notes.push(r.note.trim());
    } catch (err) {
      const info = classifyAiError(err);
      if (info.kind === 'aborted') throw err;
      // Một lượt lỗi: nếu đã có câu thì giữ lại, báo lỗi một phần
      if (!all.length && i === plan.length - 1) throw err;
      partialError = info.userMessage;
      if (['auth', 'not_found', 'offline', 'invalid_argument'].includes(info.kind)) {
        if (!all.length) throw err;
        break;
      }
    }
  }

  // Thiếu thì gọi bổ sung một lần
  const missingByDoc = opts.docs.map((d) => ({ d, missing: d.count - all.filter((q) => q.docId === d.doc.id).length })).filter((x) => x.missing > 0);
  for (const { d, missing } of missingByDoc) {
    if (partialError) break;
    try {
      const sections = docSections(d.doc);
      const chosen = d.sectionIds === 'all' ? sections : sections.filter((s) => (d.sectionIds as string[]).includes(s.id));
      const r = await callBatch({ doc: d.doc, sections: chosen.length ? chosen : sections, type: opts.type, level: opts.level, focus: opts.focus, signal: opts.signal }, missing, avoid);
      addUnique(r.questions.slice(0, missing));
    } catch (err) {
      if (classifyAiError(err).kind === 'aborted') throw err;
    }
  }

  // Cắt đúng số lượng theo từng tài liệu
  const final: Question[] = [];
  for (const d of opts.docs) final.push(...all.filter((q) => q.docId === d.doc.id).slice(0, d.count));
  opts.onProgress?.(final.length, totalWanted);

  if (!final.length) {
    throw new AiError({ kind: 'bad_output', retryable: false, userMessage: 'AI chưa tạo được câu hỏi hợp lệ cho phần này. Hãy giảm số câu hoặc chọn phần ngắn hơn.', raw: 'Không có câu hợp lệ sau khi kiểm tra' });
  }
  let notice: string | undefined;
  if (final.length < totalWanted) {
    notice = `Tài liệu chỉ đủ nội dung cho ${final.length}/${totalWanted} câu.${notes[0] ? ` ${notes[0]}` : ''}`;
  }
  return { questions: final, notice, partialError };
}

/** Tạo lại một câu cụ thể. */
export async function regenerateOne(doc: DocRecord, q: Question, existing: Question[], level: LevelChoice, signal?: AbortSignal): Promise<Question> {
  const sections = docSections(doc);
  const sec = sections.find((s) => s.id === q.sectionId);
  const r = await generateQuestions({
    docs: [{ doc, sectionIds: sec ? [sec.id] : 'all', count: 1 }],
    type: q.type,
    level: level === 'tron' ? q.level : level,
    existing,
    signal,
  });
  return r.questions[0];
}

export function correctAnswerText(q: Question) {
  return q.type === 'mcq' ? `${'ABCD'[q.answerIndex]}. ${q.options[q.answerIndex]}` : q.answers[0];
}

export async function explainMore(doc: DocRecord, q: Question, userAnswer: string, signal?: AbortSignal) {
  const text = q.type === 'mcq' ? `${q.question}\n${q.options.map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n')}` : q.sentence;
  return askAboutDocs<{ explanation: string; sourceQuote: string; location: string }>({
    task: `Giải thích thêm: ${doc.name}`,
    scopes: [{ doc, sectionIds: q.sectionId ? [q.sectionId] : 'all' }],
    instruction: explainPrompt(text, correctAnswerText(q), userAnswer),
    schema: explainSchema,
    schemaName: 'explain',
    signal,
  });
}
