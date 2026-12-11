import { callGemini } from './ai';
import { planSchema } from './schemas';
import { systemInstruction } from './prompts';
import { docSections } from './sections';
import { answerFacts, mastery } from './stats';
import { getState, setPlan } from './store';
import type { Attempt, DocRecord, PlanDay, PlanItem, StudyPlan } from './types';
import { addDays, daysBetween, todayKey, uid } from './utils';

export interface PlanInput {
  goal: string;
  examDate?: string;
  minutesPerDay: number;
  docIds: string[];
}

function planDays(input: PlanInput) {
  const today = todayKey();
  if (input.examDate) return Math.max(1, Math.min(30, daysBetween(today, input.examDate)));
  return 7;
}

function sectionInfo(docs: DocRecord[]) {
  const facts = answerFacts(getState().attempts);
  return docs.flatMap((d) =>
    docSections(d).map((s) => ({ docId: d.id, docTitle: d.title, sectionId: s.id, sectionTitle: s.title, mastery: mastery(facts, d.id, s.id) })),
  );
}

/** Lộ trình nhanh tạo cục bộ (dự phòng khi AI lỗi): ưu tiên phần yếu + lặp lại ngắt quãng. */
export function buildLocalPlan(input: PlanInput): StudyPlan {
  const docs = getState().docs.filter((d) => input.docIds.includes(d.id));
  const n = planDays(input);
  const today = todayKey();
  const secs = sectionInfo(docs).sort((a, b) => (a.mastery ?? 60) - (b.mastery ?? 60));
  const days: PlanDay[] = Array.from({ length: n }, (_, i) => ({ date: addDays(today, i), items: [] }));
  const used = days.map(() => 0);
  const push = (dayIdx: number, item: Omit<PlanItem, 'id' | 'done'>) => {
    for (let d = dayIdx; d < n; d++) {
      if (used[d] + item.minutes <= input.minutesPerDay || days[d].items.length === 0) {
        days[d].items.push({ ...item, id: uid('pi'), done: false });
        used[d] += item.minutes;
        return true;
      }
    }
    return false;
  };
  let cursor = 0;
  for (const s of secs) {
    const base = { docId: s.docId, sectionId: s.sectionId, sectionTitle: `${s.docTitle} – ${s.sectionTitle}` };
    while (cursor < n - 1 && used[cursor] >= input.minutesPerDay) cursor++;
    push(cursor, { ...base, activity: 'summary', minutes: 5 });
    push(cursor, { ...base, activity: 'mcq', minutes: 10 });
    // Lặp lại ngắt quãng: +1, +3, +7 ngày
    push(Math.min(n - 1, cursor + 1), { ...base, activity: 'fill_blank', minutes: 10 });
    if (cursor + 3 < n) push(cursor + 3, { ...base, activity: 'mcq', minutes: 10 });
    if (cursor + 7 < n) push(cursor + 7, { ...base, activity: 'fill_blank', minutes: 10 });
  }
  return { ...input, days: days.filter((d) => d.items.length), createdAt: Date.now() };
}

export async function generatePlan(input: PlanInput, signal?: AbortSignal): Promise<StudyPlan> {
  const state = getState();
  const docs = state.docs.filter((d) => input.docIds.includes(d.id));
  const n = planDays(input);
  const today = todayKey();
  const info = sectionInfo(docs);
  const payload = {
    homNay: today,
    soNgay: n,
    ngayThi: input.examDate ?? null,
    mucTieu: input.goal || 'Ôn tập đều đặn',
    phutMoiNgay: input.minutesPerDay,
    cacPhan: info.map((s) => ({ docId: s.docId, taiLieu: s.docTitle, sectionId: s.sectionId, tenPhan: s.sectionTitle, thanhThao: s.mastery == null ? 'chưa làm' : `${s.mastery}%` })),
  };
  const res = await callGemini<{ days: unknown[] }>({
    task: 'Lập lộ trình ôn tập',
    parts: [
      { text: `DỮ LIỆU:\n${JSON.stringify(payload)}` },
      {
        text: `NHIỆM VỤ: Lập lộ trình ôn tập theo ngày từ ${today}, trong ${n} ngày. Mỗi ngày gồm các phần cần ôn với hoạt động theo thứ tự đọc tóm tắt (summary) → làm trắc nghiệm (mcq) → điền khuyết (fill_blank) và thời lượng dự kiến (phút). Tổng thời lượng mỗi ngày không vượt ${input.minutesPerDay} phút. Ưu tiên phần có độ thành thạo thấp hoặc chưa làm; áp dụng ôn tập lặp lại ngắt quãng (ôn lại sau 1, 3, 7 ngày). Chỉ dùng docId và sectionId có trong dữ liệu. sectionTitle ghi dạng "Tên tài liệu – Tên phần".`,
      },
    ],
    schema: planSchema,
    schemaName: 'plan',
    system: systemInstruction(state.profile),
    signal,
  });
  const valid = new Set(info.map((s) => `${s.docId}|${s.sectionId}`));
  const end = addDays(today, n - 1);
  const days: PlanDay[] = (Array.isArray(res?.days) ? res.days : [])
    .map((d) => d as { date?: string; items?: unknown[] })
    .filter((d) => typeof d?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.date >= today && d.date <= end)
    .map((d) => ({
      date: d.date!,
      items: (Array.isArray(d.items) ? d.items : [])
        .map((x) => x as Record<string, unknown>)
        .filter((x) => valid.has(`${x.docId}|${x.sectionId}`) && ['summary', 'mcq', 'fill_blank'].includes(String(x.activity)))
        .map((x) => ({
          id: uid('pi'),
          docId: String(x.docId),
          sectionId: String(x.sectionId),
          sectionTitle: String(x.sectionTitle || ''),
          activity: x.activity as PlanItem['activity'],
          minutes: Math.min(60, Math.max(3, Math.round(Number(x.minutes) || 10))),
          done: false,
        })),
    }))
    .filter((d) => d.items.length)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!days.length) throw new Error('Lộ trình AI trả về không hợp lệ');
  return { ...input, days, createdAt: Date.now() };
}

/** Tự đánh dấu hoàn thành + tự điều chỉnh theo kết quả bài làm. */
export async function applyAttemptToPlan(a: Attempt) {
  const plan = getState().plan;
  if (!plan) return;
  const today = todayKey();
  const kinds = new Set(a.questions.map((q) => q.type));
  const touched = new Set(a.questions.map((q) => `${q.docId}|${q.sectionId}`));
  const docsTouched = new Set(a.questions.map((q) => q.docId));
  const days = plan.days.map((d) => ({ ...d, items: d.items.map((i) => ({ ...i })) }));
  for (const d of days) {
    if (d.date > today) continue;
    for (const it of d.items) {
      if (it.done || it.activity === 'summary') continue;
      if (!kinds.has(it.activity)) continue;
      if (touched.has(`${it.docId}|${it.sectionId}`) || (docsTouched.has(it.docId) && !it.sectionId)) it.done = true;
    }
  }
  // Phần làm sai nhiều -> thêm buổi ôn lại vào ngày mai
  const bySection = new Map<string, { ok: number; total: number; title: string; docId: string; sectionId?: string }>();
  for (const q of a.questions) {
    const k = `${q.docId}|${q.sectionId}`;
    const e = bySection.get(k) ?? { ok: 0, total: 0, title: q.topic, docId: q.docId, sectionId: q.sectionId };
    e.total++;
    if (a.answers[q.id]?.correct) e.ok++;
    bySection.set(k, e);
  }
  const tomorrow = addDays(today, 1);
  for (const e of bySection.values()) {
    if (e.total >= 2 && e.ok / e.total < 0.5) {
      let day = days.find((d) => d.date === tomorrow);
      if (!day) {
        day = { date: tomorrow, items: [] };
        days.push(day);
      }
      const exists = day.items.some((i) => i.docId === e.docId && i.sectionId === e.sectionId && i.activity === 'mcq' && !i.done);
      if (!exists) day.items.push({ id: uid('pi'), docId: e.docId, sectionId: e.sectionId, sectionTitle: `Ôn lại: ${e.title || 'phần làm sai'}`, activity: 'mcq', minutes: 10, done: false });
    }
  }
  days.sort((x, y) => x.date.localeCompare(y.date));
  await setPlan({ ...plan, days });
}

export async function markPlanItem(dayDate: string, itemId: string, done: boolean) {
  const plan = getState().plan;
  if (!plan) return;
  await setPlan({ ...plan, days: plan.days.map((d) => (d.date !== dayDate ? d : { ...d, items: d.items.map((i) => (i.id === itemId ? { ...i, done } : i)) })) });
}
