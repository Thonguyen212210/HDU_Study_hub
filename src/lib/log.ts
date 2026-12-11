// Nhật ký xử lý: ghi từng bước, không bao giờ ghi nội dung tài liệu.

export interface LogEntry {
  time: number;
  scope: string; // tên tệp hoặc tác vụ
  message: string;
  level: 'info' | 'warn' | 'error';
}

const entries: LogEntry[] = [];
const listeners = new Set<() => void>();
const MAX = 500;

export function log(scope: string, message: string, level: LogEntry['level'] = 'info') {
  entries.push({ time: Date.now(), scope, message, level });
  if (entries.length > MAX) entries.splice(0, entries.length - MAX);
  if (level === 'error') console.error(`[StudyMate] ${scope}: ${message}`);
  listeners.forEach((l) => l());
}

export function getLog() {
  return entries;
}

export function subscribeLog(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function clearLog() {
  entries.length = 0;
  listeners.forEach((l) => l());
}

export function formatLog() {
  return entries
    .map((e) => {
      const t = new Date(e.time).toLocaleTimeString('vi-VN', { hour12: false });
      return `[${t}] ${e.level.toUpperCase()} ${e.scope}: ${e.message}`;
    })
    .join('\n');
}

export function errorText(err: unknown): string {
  if (err instanceof Error) {
    const anyErr = err as Error & { status?: unknown; code?: unknown };
    const parts = [err.name, anyErr.status != null ? `status=${anyErr.status}` : '', anyErr.code != null ? `code=${anyErr.code}` : '', err.message];
    return parts.filter(Boolean).join(' | ');
  }
  try {
    return typeof err === 'string' ? err : JSON.stringify(err);
  } catch {
    return String(err);
  }
}
