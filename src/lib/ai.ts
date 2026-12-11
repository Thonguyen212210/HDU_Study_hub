import { GoogleGenAI, type Schema } from '@google/genai';
import { log, errorText } from './log';
import { sleep, isAbort } from './utils';

/** Tên model khai báo DUY NHẤT tại đây (dòng Flash để phản hồi nhanh). */
export const MODEL = 'gemini-2.5-flash';

export const AI_TIMEOUT_MS = 90_000;

export type Part =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { fileData: { fileUri: string; mimeType: string } };

export type AiErrorKind =
  | 'offline'
  | 'invalid_argument'
  | 'auth'
  | 'not_found'
  | 'rate_limit'
  | 'overloaded'
  | 'timeout'
  | 'bad_output'
  | 'truncated'
  | 'empty'
  | 'blocked'
  | 'aborted'
  | 'other';

export interface AiErrorInfo {
  kind: AiErrorKind;
  retryable: boolean;
  userMessage: string;
  raw: string;
  status?: number;
  retryAfterSec?: number;
}

export class AiError extends Error {
  info: AiErrorInfo;
  constructor(info: AiErrorInfo) {
    super(info.userMessage);
    this.name = 'AiError';
    this.info = info;
  }
}

const MSG = {
  offline: 'Máy đang không có kết nối mạng. Hãy kiểm tra mạng rồi bấm Thử lại.',
  invalid: 'Yêu cầu gửi tới AI chưa hợp lệ (có thể do tệp quá lớn hoặc cấu hình định dạng kết quả sai).',
  auth: 'Ứng dụng chưa có quyền dùng AI (khóa API thiếu hoặc không hợp lệ). Hãy mở ứng dụng từ AI Studio và chạy lại.',
  notFound: 'Tên model AI không còn tồn tại. Cần cập nhật model.',
  rate: (s: number) => `Đã chạm giới hạn số lượt gọi AI. Tự thử lại sau ${s} giây...`,
  overloaded: 'AI đang quá tải. Tự thử lại sau vài giây...',
  timeout: 'AI phản hồi quá lâu. Hãy bấm Thử lại hoặc chọn phạm vi ngắn hơn.',
  badOutput: 'AI trả kết quả chưa đúng định dạng. Hãy thử lại hoặc chọn phạm vi ngắn hơn.',
  blocked: 'Nội dung bị bộ lọc an toàn của AI chặn. Hãy thử chọn phần khác.',
  other: "Có lỗi khi gọi AI. Mở 'Chi tiết kỹ thuật' để xem nguyên nhân.",
  aborted: 'Đã hủy.',
};

/** Phân loại mọi lỗi liên quan đến AI. Mọi khối catch liên quan đến AI phải đi qua hàm này. */
export function classifyAiError(err: unknown): AiErrorInfo {
  if (err instanceof AiError) return err.info;
  const raw = errorText(err);
  if (isAbort(err)) return { kind: 'aborted', retryable: false, userMessage: MSG.aborted, raw };
  if ((err as { name?: string })?.name === 'TimeoutError') {
    return { kind: 'timeout', retryable: false, userMessage: MSG.timeout, raw };
  }

  const e = err as { status?: unknown; code?: unknown; message?: unknown };
  let status: number | undefined = typeof e?.status === 'number' ? e.status : typeof e?.code === 'number' ? e.code : undefined;
  let statusText = typeof e?.status === 'string' ? e.status : '';
  const message = typeof e?.message === 'string' ? e.message : raw;

  // message có thể chứa JSON dạng {"error":{"code":...,"status":"..."}}
  const jsonStart = message.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(message.slice(jsonStart));
      const inner = parsed?.error ?? parsed;
      if (typeof inner?.code === 'number') status = status ?? inner.code;
      if (typeof inner?.status === 'string') statusText = inner.status;
    } catch {
      /* không phải JSON hợp lệ */
    }
  }
  if (status == null) {
    const m = message.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
    if (m) status = Number(m[1]);
  }

  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline || /failed to fetch|networkerror|network request failed|load failed/i.test(message)) {
    if (status == null) return { kind: 'offline', retryable: true, userMessage: MSG.offline, raw };
  }

  if (status === 400 || statusText === 'INVALID_ARGUMENT' || statusText === 'FAILED_PRECONDITION') {
    if (/api key not valid|api_key_invalid/i.test(message)) {
      return { kind: 'auth', retryable: false, userMessage: MSG.auth, raw, status };
    }
    return { kind: 'invalid_argument', retryable: false, userMessage: MSG.invalid, raw, status };
  }
  if (status === 401 || status === 403 || statusText === 'PERMISSION_DENIED' || statusText === 'UNAUTHENTICATED') {
    return { kind: 'auth', retryable: false, userMessage: MSG.auth, raw, status };
  }
  if (status === 404 || statusText === 'NOT_FOUND') {
    return { kind: 'not_found', retryable: false, userMessage: MSG.notFound, raw, status };
  }
  if (status === 429 || statusText === 'RESOURCE_EXHAUSTED') {
    const m = message.match(/retryDelay"?\s*:\s*"?(\d+(?:\.\d+)?)s/i) || message.match(/retry in (\d+(?:\.\d+)?)\s*s/i);
    const sec = m ? Math.min(60, Math.ceil(Number(m[1]))) : 10;
    return { kind: 'rate_limit', retryable: true, userMessage: MSG.rate(sec), raw, status, retryAfterSec: sec };
  }
  if (status === 500 || status === 502 || status === 503 || status === 504 || statusText === 'UNAVAILABLE' || statusText === 'INTERNAL') {
    return { kind: 'overloaded', retryable: true, userMessage: MSG.overloaded, raw, status };
  }
  if (/api key/i.test(message)) return { kind: 'auth', retryable: false, userMessage: MSG.auth, raw, status };
  return { kind: 'other', retryable: false, userMessage: MSG.other, raw, status };
}

export function hasAiConfig() {
  return Boolean(process.env.API_KEY);
}

let client: GoogleGenAI | null = null;
export function getAi(): GoogleGenAI {
  if (!client) client = new GoogleGenAI({ apiKey: process.env.API_KEY });
  return client;
}

function describeParts(parts: Part[]) {
  return parts
    .map((p) => {
      if ('text' in p) return `text(${p.text.length} ký tự)`;
      if ('inlineData' in p) return `inline ${p.inlineData.mimeType} (${Math.round((p.inlineData.data.length * 3) / 4 / 1024)} KB)`;
      return `file ${p.fileData.mimeType}`;
    })
    .join(' + ');
}

/** Bỏ dấu rào markdown rồi JSON.parse an toàn. */
export function safeJsonParse(text: string): unknown {
  let t = text.trim();
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) t = fence[1].trim();
  return JSON.parse(t);
}

export interface CallOptions {
  task: string;
  parts: Part[];
  schema?: Schema;
  schemaName?: string;
  system?: string;
  signal?: AbortSignal;
  onStatus?: (msg: string) => void;
  timeoutMs?: number;
}

const RETRY_DELAYS = [2, 5, 10];

/**
 * HÀM GỌI AI DUY NHẤT. Không nơi nào khác được gọi SDK trực tiếp.
 * Trả về JSON đã phân tích (khi có schema) hoặc chuỗi văn bản.
 */
export async function callGemini<T = unknown>(opts: CallOptions): Promise<T> {
  const { task, parts, schema, schemaName, system, signal, onStatus } = opts;
  const timeoutMs = opts.timeoutMs ?? AI_TIMEOUT_MS;

  if (!hasAiConfig()) {
    const info: AiErrorInfo = { kind: 'auth', retryable: false, userMessage: MSG.auth, raw: 'Thiếu GEMINI_API_KEY / API_KEY' };
    log(task, `Lỗi cấu hình: ${info.raw}`, 'error');
    throw new AiError(info);
  }

  let attempt = 0;
  for (;;) {
    if (signal?.aborted) throw new DOMException('Đã hủy', 'AbortError');
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);
    const started = performance.now();
    log(task, `Gọi AI: model=${MODEL}, nội dung=${describeParts(parts)}, schema=${schemaName ?? 'không'}${attempt ? `, lần thử ${attempt + 1}` : ''}`);

    try {
      const res = await getAi().models.generateContent({
        model: MODEL,
        contents: [{ role: 'user', parts }],
        config: {
          ...(system ? { systemInstruction: system } : {}),
          ...(schema ? { responseMimeType: 'application/json', responseSchema: schema } : {}),
          abortSignal: ctrl.signal,
        },
      });
      const ms = Math.round(performance.now() - started);
      const cand = res.candidates?.[0];
      const finish = cand?.finishReason ?? 'không rõ';
      const tokens = res.usageMetadata?.totalTokenCount ?? '?';
      log(task, `Phản hồi sau ${ms} ms, finishReason=${finish}, token=${tokens}`);

      const blockReason = res.promptFeedback?.blockReason;
      if (blockReason || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(String(finish))) {
        throw new AiError({ kind: 'blocked', retryable: false, userMessage: MSG.blocked, raw: `Bị chặn: ${blockReason ?? finish}` });
      }
      if (finish === 'MAX_TOKENS') {
        throw new AiError({ kind: 'truncated', retryable: false, userMessage: MSG.badOutput, raw: 'finishReason=MAX_TOKENS (kết quả bị cắt)' });
      }
      const text = res.text ?? '';
      if (!text.trim()) {
        throw new AiError({ kind: 'empty', retryable: false, userMessage: MSG.badOutput, raw: `Phản hồi rỗng (finishReason=${finish})` });
      }
      if (!schema) return text as T;
      try {
        return safeJsonParse(text) as T;
      } catch (err) {
        throw new AiError({ kind: 'bad_output', retryable: false, userMessage: MSG.badOutput, raw: `JSON không phân tích được: ${errorText(err)}` });
      }
    } catch (err) {
      if (signal?.aborted) throw new DOMException('Đã hủy', 'AbortError');
      let info = classifyAiError(err);
      if (timedOut) info = { kind: 'timeout', retryable: false, userMessage: MSG.timeout, raw: `Quá ${timeoutMs / 1000} giây không phản hồi` };
      log(task, `Lỗi AI [${info.kind}]: ${info.raw}`, 'error');
      if (info.retryable && attempt < 3) {
        const wait = info.kind === 'rate_limit' ? info.retryAfterSec ?? 10 : RETRY_DELAYS[attempt];
        onStatus?.(info.kind === 'rate_limit' ? MSG.rate(wait) : `AI đang quá tải. Tự thử lại sau ${wait} giây...`);
        attempt++;
        await sleep(wait * 1000, signal);
        continue;
      }
      throw new AiError(info);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }
}

/** Thử lại tối đa 2 lần với yêu cầu nhỏ hơn khi kết quả bị cắt / JSON hỏng. */
export function isShrinkable(err: unknown) {
  const k = classifyAiError(err).kind;
  return k === 'truncated' || k === 'bad_output' || k === 'empty';
}

// ---- Files API (cho PDF/ảnh 10–30MB) ----
const fileCache = new Map<string, { uri: string; mimeType: string; expires: number }>();

export function forgetUploadedFile(key: string) {
  fileCache.delete(key);
}

export async function uploadToFilesApi(key: string, blob: Blob, mimeType: string, name: string, signal?: AbortSignal) {
  const cached = fileCache.get(key);
  if (cached && cached.expires > Date.now()) return cached;
  log(name, `Tải tệp lên Files API (${Math.round(blob.size / 1024)} KB)`);
  try {
    const ai = getAi();
    let f = await ai.files.upload({ file: blob, config: { mimeType, displayName: name, abortSignal: signal } });
    const started = Date.now();
    while (f.state === 'PROCESSING' && Date.now() - started < 60_000) {
      await sleep(2000, signal);
      f = await ai.files.get({ name: f.name! });
    }
    if (f.state === 'FAILED' || !f.uri) throw new Error(`Files API trạng thái ${f.state}`);
    const entry = { uri: f.uri, mimeType: f.mimeType || mimeType, expires: Date.now() + 46 * 3600_000 };
    fileCache.set(key, entry);
    log(name, 'Files API: tải lên xong');
    return entry;
  } catch (err) {
    if (isAbort(err)) throw err;
    const info = classifyAiError(err);
    log(name, `Lỗi Files API [${info.kind}]: ${info.raw}`, 'error');
    throw new AiError(info);
  }
}
