import type { AppState } from './store';
import type { Attempt, DocRecord, StudyLog } from './types';
import { addDays, todayKey } from './utils';
import { docSections } from './sections';

export interface AnswerFact {
  docId: string;
  sectionId?: string;
  correct: boolean;
  time: number;
}

export function answerFacts(attempts: Attempt[]): AnswerFact[] {
  const out: AnswerFact[] = [];
  for (const a of attempts) {
    for (const q of a.questions) {
      const ans = a.answers[q.id];
      out.push({ docId: q.docId, sectionId: q.sectionId, correct: !!ans?.correct, time: a.finishedAt });
    }
  }
  return out.sort((x, y) => y.time - x.time);
}

/** % thành thạo từ tỷ lệ đúng của 20 câu gần nhất. */
export function mastery(facts: AnswerFact[], docId?: string, sectionId?: string): number | null {
  const f = facts.filter((x) => (!docId || x.docId === docId) && (!sectionId || x.sectionId === sectionId)).slice(0, 20);
  if (!f.length) return null;
  return Math.round((f.filter((x) => x.correct).length / f.length) * 100);
}

export function questionCount(state: AppState, docId: string) {
  return state.sets.reduce((a, s) => a + s.questions.filter((q) => q.docId === docId).length, 0);
}

export function streak(log: StudyLog, attempts: Attempt[]) {
  const days = new Set(Object.keys(log).filter((k) => log[k] > 0));
  attempts.forEach((a) => days.add(todayKey(new Date(a.finishedAt))));
  let d = todayKey();
  if (!days.has(d)) d = addDays(d, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function totalStudySec(log: StudyLog) {
  return Object.values(log).reduce((a, b) => a + b, 0);
}

export function avgScore(attempts: Attempt[]) {
  if (!attempts.length) return null;
  return Math.round((attempts.reduce((a, b) => a + b.score10, 0) / attempts.length) * 10) / 10;
}

export interface WeakSpot {
  doc: DocRecord;
  sectionId: string;
  sectionTitle: string;
  pct: number;
}

export function weakSpots(state: AppState, limit = 8): WeakSpot[] {
  const facts = answerFacts(state.attempts);
  const out: WeakSpot[] = [];
  for (const doc of state.docs) {
    for (const s of docSections(doc)) {
      const pct = mastery(facts, doc.id, s.id);
      if (pct != null && pct < 80) out.push({ doc, sectionId: s.id, sectionTitle: s.title, pct });
    }
  }
  return out.sort((a, b) => a.pct - b.pct).slice(0, limit);
}

export function subjectMastery(state: AppState) {
  const facts = answerFacts(state.attempts);
  const bySubject = new Map<string, string[]>();
  state.docs.forEach((d) => bySubject.set(d.subject, [...(bySubject.get(d.subject) ?? []), d.id]));
  return [...bySubject.entries()]
    .map(([subject, ids]) => {
      const f = facts.filter((x) => ids.includes(x.docId)).slice(0, 30);
      return { subject, pct: f.length ? Math.round((f.filter((x) => x.correct).length / f.length) * 100) : null, docs: ids.length };
    })
    .sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
}

/** Gợi ý độ khó dựa trên kết quả gần đây. */
export function suggestedLevel(state: AppState, docId: string) {
  const pct = mastery(answerFacts(state.attempts), docId);
  if (pct == null) return null;
  if (pct >= 90) return 'van_dung_cao' as const;
  if (pct >= 80) return 'van_dung' as const;
  if (pct < 50) return 'nhan_biet' as const;
  return 'thong_hieu' as const;
}
