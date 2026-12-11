import { useSyncExternalStore } from 'react';
import { dbGet, dbSet, dbDel, dbKeys, K } from './storage';
import type { Attempt, DocRecord, Profile, QuizSet, Settings, StudyLog, StudyPlan } from './types';
import { setAiProfile, forgetDocText } from './content';
import { log, errorText } from './log';
import { todayKey } from './utils';

export interface AppState {
  loaded: boolean;
  docs: DocRecord[];
  sets: QuizSet[];
  attempts: Attempt[];
  plan: StudyPlan | null;
  profile: Profile;
  settings: Settings;
  studyLog: StudyLog;
}

export const DEFAULT_PROFILE: Profile = { name: '', grade: '', goal: '', minutesPerDay: 30, onboarded: false };
export const DEFAULT_SETTINGS: Settings = {
  theme: 'light',
  defaults: { count: 10, level: 'tron', summaryType: 'short', fillMode: 'type', timeLimit: 15 },
};

let state: AppState = {
  loaded: false,
  docs: [],
  sets: [],
  attempts: [],
  plan: null,
  profile: DEFAULT_PROFILE,
  settings: DEFAULT_SETTINGS,
  studyLog: {},
};

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}
function patch(p: Partial<AppState>) {
  state = { ...state, ...p };
  emit();
}

export function getState() {
  return state;
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => selector(state),
  );
}

async function persist(key: string, value: unknown) {
  try {
    await dbSet(key, value);
  } catch (err) {
    log('Lưu trữ', `Không ghi được ${key}: ${errorText(err)}`, 'error');
    throw err;
  }
}

export async function initStore() {
  const [docs, sets, attempts, plan, profile, settings, studyLog] = await Promise.all([
    dbGet<DocRecord[]>(K.docs),
    dbGet<QuizSet[]>(K.sets),
    dbGet<Attempt[]>(K.attempts),
    dbGet<StudyPlan>(K.plan),
    dbGet<Profile>(K.profile),
    dbGet<Settings>(K.settings),
    dbGet<StudyLog>(K.studyLog),
  ]);
  // Tài liệu đang xử lý dở trước khi tải lại -> "Cần thử lại"
  let changed = false;
  const fixed = (docs ?? []).map((d) => {
    if (d.status === 'reading' || d.status === 'analyzing') {
      changed = true;
      return { ...d, status: 'needs_retry' as const };
    }
    return d;
  });
  const prof = { ...DEFAULT_PROFILE, ...(profile ?? {}) };
  setAiProfile(prof);
  patch({
    loaded: true,
    docs: fixed,
    sets: sets ?? [],
    attempts: attempts ?? [],
    plan: plan ?? null,
    profile: prof,
    settings: { ...DEFAULT_SETTINGS, ...(settings ?? {}), theme: settings?.theme === 'dark' ? 'dark' : 'light', defaults: { ...DEFAULT_SETTINGS.defaults, ...(settings?.defaults ?? {}) } },
    studyLog: studyLog ?? {},
  });
  if (changed) await persist(K.docs, fixed).catch(() => {});
}

// ---------- Tài liệu ----------
export async function upsertDoc(doc: DocRecord) {
  const exists = state.docs.some((d) => d.id === doc.id);
  const docs = exists ? state.docs.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...state.docs];
  patch({ docs });
  await persist(K.docs, docs);
}

export async function updateDoc(id: string, p: Partial<DocRecord>) {
  const cur = state.docs.find((d) => d.id === id);
  if (!cur) return;
  await upsertDoc({ ...cur, ...p });
}

export function getDoc(id: string) {
  return state.docs.find((d) => d.id === id);
}

export async function removeDoc(id: string) {
  const docs = state.docs.filter((d) => d.id !== id);
  const sets = state.sets.filter((s) => !(s.docIds.length === 1 && s.docIds[0] === id));
  patch({ docs, sets });
  forgetDocText(id);
  await persist(K.docs, docs);
  await persist(K.sets, sets);
  await dbDel(K.text(id));
  await dbDel(K.blob(id));
  for (const k of await dbKeys()) if (k.startsWith(`sum:${id}:`)) await dbDel(k);
}

// ---------- Bộ câu hỏi ----------
export async function saveSet(set: QuizSet) {
  const exists = state.sets.some((s) => s.id === set.id);
  const sets = exists ? state.sets.map((s) => (s.id === set.id ? set : s)) : [set, ...state.sets];
  patch({ sets });
  await persist(K.sets, sets);
}

export async function removeSet(id: string) {
  const sets = state.sets.filter((s) => s.id !== id);
  patch({ sets });
  await persist(K.sets, sets);
}

// ---------- Bài làm ----------
export async function addAttempt(a: Attempt) {
  const attempts = [a, ...state.attempts].slice(0, 500);
  patch({ attempts });
  await persist(K.attempts, attempts);
  await addStudyTime(a.durationSec);
}

export async function addStudyTime(sec: number) {
  const key = todayKey();
  const studyLog = { ...state.studyLog, [key]: (state.studyLog[key] ?? 0) + Math.max(0, Math.round(sec)) };
  patch({ studyLog });
  await persist(K.studyLog, studyLog);
}

// ---------- Lộ trình / hồ sơ / cài đặt ----------
export async function setPlan(plan: StudyPlan | null) {
  patch({ plan });
  if (plan) await persist(K.plan, plan);
  else await dbDel(K.plan);
}

export async function setProfile(p: Partial<Profile>) {
  const profile = { ...state.profile, ...p };
  setAiProfile(profile);
  patch({ profile });
  await persist(K.profile, profile);
}

export async function setSettings(p: Partial<Settings>) {
  const settings = { ...state.settings, ...p, defaults: { ...state.settings.defaults, ...(p.defaults ?? {}) } };
  patch({ settings });
  await persist(K.settings, settings);
}

export async function rememberDefaults(p: Partial<Settings['defaults']>) {
  await setSettings({ defaults: { ...state.settings.defaults, ...p } });
}

export function isDocUsable(d: DocRecord) {
  return d.status !== 'error' && d.status !== 'reading' && (d.hasText || !!d.blobKey);
}
