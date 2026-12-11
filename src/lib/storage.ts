import { get, set, del, keys, clear } from 'idb-keyval';
import { log, errorText } from './log';

// Lưu trữ IndexedDB với phương án dự phòng bằng bộ nhớ (Map) khi trình duyệt chặn IndexedDB.

const memory = new Map<string, unknown>();
let idbOk = true;
let warned = false;
const warnListeners = new Set<(msg: string) => void>();

export const QUOTA_MSG = 'Bộ nhớ trình duyệt đã đầy. Hãy xóa bớt tài liệu cũ.';
export const FALLBACK_MSG = 'Không lưu được vào trình duyệt; dữ liệu sẽ mất khi tải lại trang.';

export class StorageFullError extends Error {
  constructor() {
    super(QUOTA_MSG);
    this.name = 'StorageFullError';
  }
}

export function onStorageWarning(fn: (msg: string) => void) {
  warnListeners.add(fn);
  return () => warnListeners.delete(fn);
}

function isQuota(err: unknown) {
  const name = (err as { name?: string })?.name;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function switchToMemory(err: unknown) {
  idbOk = false;
  log('Lưu trữ', `IndexedDB không dùng được, chuyển sang bộ nhớ tạm: ${errorText(err)}`, 'warn');
  if (!warned) {
    warned = true;
    warnListeners.forEach((l) => l(FALLBACK_MSG));
  }
}

export function storageMode() {
  return idbOk ? 'indexeddb' : 'memory';
}

export async function dbGet<T>(key: string): Promise<T | undefined> {
  if (idbOk) {
    try {
      return await get<T>(key);
    } catch (err) {
      switchToMemory(err);
    }
  }
  return memory.get(key) as T | undefined;
}

export async function dbSet(key: string, value: unknown): Promise<void> {
  if (idbOk) {
    try {
      await set(key, value);
      return;
    } catch (err) {
      if (isQuota(err)) {
        log('Lưu trữ', `Đầy bộ nhớ khi ghi ${key}: ${errorText(err)}`, 'error');
        warnListeners.forEach((l) => l(QUOTA_MSG));
        throw new StorageFullError();
      }
      switchToMemory(err);
    }
  }
  memory.set(key, value);
}

export async function dbDel(key: string): Promise<void> {
  memory.delete(key);
  if (idbOk) {
    try {
      await del(key);
    } catch (err) {
      switchToMemory(err);
    }
  }
}

export async function dbKeys(): Promise<string[]> {
  if (idbOk) {
    try {
      return (await keys()).map(String);
    } catch (err) {
      switchToMemory(err);
    }
  }
  return [...memory.keys()];
}

export async function dbClear(): Promise<void> {
  memory.clear();
  if (idbOk) {
    try {
      await clear();
    } catch (err) {
      switchToMemory(err);
    }
  }
}

// Khóa dữ liệu
export const K = {
  docs: 'docs',
  sets: 'sets',
  attempts: 'attempts',
  plan: 'plan',
  profile: 'profile',
  settings: 'settings',
  studyLog: 'studyLog',
  text: (id: string) => `text:${id}`,
  blob: (id: string) => `blob:${id}`,
  summary: (docId: string, type: string, scope: string) => `sum:${docId}:${type}:${scope}`,
};

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Xuất toàn bộ dữ liệu thành JSON (Blob được chuyển thành data URL). */
export async function exportAll(): Promise<string> {
  const all: Record<string, unknown> = {};
  for (const k of await dbKeys()) {
    const v = await dbGet<unknown>(k);
    if (v instanceof Blob) all[k] = { __blob: await blobToDataUrl(v), type: v.type };
    else all[k] = v;
  }
  return JSON.stringify({ app: 'StudyMate AI', version: 1, exportedAt: new Date().toISOString(), data: all });
}

export async function importAll(json: string): Promise<number> {
  const parsed = JSON.parse(json);
  if (!parsed || parsed.app !== 'StudyMate AI' || typeof parsed.data !== 'object') {
    throw new Error('Tệp không phải bản sao lưu của StudyMate AI.');
  }
  await dbClear();
  let n = 0;
  for (const [k, v] of Object.entries(parsed.data as Record<string, unknown>)) {
    const blobInfo = v as { __blob?: string; type?: string };
    if (blobInfo && typeof blobInfo === 'object' && typeof blobInfo.__blob === 'string') {
      const res = await fetch(blobInfo.__blob);
      await dbSet(k, await res.blob());
    } else {
      await dbSet(k, v);
    }
    n++;
  }
  return n;
}
