import { checkFile, readFileContent, FileError, MSG as FMSG, MAX_FILES_PER_BATCH, getExt } from './fileReaders';
import { buildBinarySections, buildLocalSections } from './sections';
import { dbSet, K, StorageFullError, QUOTA_MSG } from './storage';
import { askAboutDocs, cacheDocText } from './content';
import { analysisSchema } from './schemas';
import { analysisPrompt } from './prompts';
import { classifyAiError } from './ai';
import { getDoc, getState, updateDoc, upsertDoc } from './store';
import { log, errorText } from './log';
import { countWords, isAbort, uid, withTimeout } from './utils';
import type { DocAnalysis, DocRecord, Section } from './types';

export type JobStage = 'queued' | 'checking' | 'reading' | 'saved' | 'analyzing' | 'done' | 'analysis_failed' | 'error' | 'canceled';

export interface Job {
  id: string;
  name: string;
  size: number;
  docId: string;
  stage: JobStage;
  progress: number;
  error?: string;
  file?: File;
  ctrl?: AbortController;
}

const READ_TIMEOUT = 60_000;
const CONCURRENCY = 2;

let jobs: Job[] = [];
const listeners = new Set<() => void>();
const toastListeners = new Set<(msg: string, tone?: 'ok' | 'bad' | 'info') => void>();

function emit() {
  jobs = [...jobs];
  listeners.forEach((l) => l());
}
export function subscribeJobs(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function getJobs() {
  return jobs;
}
export function onIngestToast(fn: (msg: string, tone?: 'ok' | 'bad' | 'info') => void) {
  toastListeners.add(fn);
  return () => toastListeners.delete(fn);
}
const toast = (m: string, tone?: 'ok' | 'bad' | 'info') => toastListeners.forEach((l) => l(m, tone));

function setJob(id: string, p: Partial<Job>) {
  const j = jobs.find((x) => x.id === id);
  if (!j) return;
  Object.assign(j, p);
  emit();
}

export function clearFinishedJobs() {
  jobs = jobs.filter((j) => ['queued', 'checking', 'reading', 'analyzing'].includes(j.stage));
  emit();
}

export function batchSummary() {
  const total = jobs.length;
  const ok = jobs.filter((j) => ['saved', 'analyzing', 'done', 'analysis_failed'].includes(j.stage)).length;
  const running = jobs.some((j) => ['queued', 'checking', 'reading'].includes(j.stage));
  return { total, ok, running };
}

// ---------- Chuẩn bị danh sách tệp ----------
export interface Prepared {
  accepted: File[];
  duplicatesInLibrary: File[];
  skipped: string[];
}

export function prepareFiles(files: File[]): Prepared {
  const skipped: string[] = [];
  const seen = new Set<string>();
  const accepted: File[] = [];
  const duplicatesInLibrary: File[] = [];
  let list = files;
  if (list.length > MAX_FILES_PER_BATCH) {
    skipped.push(`Chỉ nhận tối đa ${MAX_FILES_PER_BATCH} tệp mỗi lượt; đã bỏ qua ${list.length - MAX_FILES_PER_BATCH} tệp.`);
    list = list.slice(0, MAX_FILES_PER_BATCH);
  }
  for (const f of list) {
    const key = `${f.name}|${f.size}`;
    if (seen.has(key)) {
      skipped.push(`Bỏ qua tệp trùng trong lượt này: ${f.name}`);
      continue;
    }
    seen.add(key);
    const existing = getState().docs.find((d) => d.name === f.name && d.size === f.size && d.status !== 'error' && d.status !== 'needs_retry');
    if (existing) duplicatesInLibrary.push(f);
    else accepted.push(f);
  }
  return { accepted, duplicatesInLibrary, skipped };
}

/** Bắt đầu xử lý. Trả về các job đã tạo. */
export function startFiles(files: File[]): Job[] {
  const created: Job[] = files.map((file) => {
    // Bản ghi lỗi/dở dang cùng tên + dung lượng: dùng lại bản ghi đó
    const broken = getState().docs.find((d) => d.name === file.name && d.size === file.size && (d.status === 'error' || d.status === 'needs_retry'));
    return { id: uid('job'), name: file.name, size: file.size, docId: broken?.id ?? uid('doc'), stage: 'queued', progress: 0, file };
  });
  jobs.push(...created);
  emit();
  pump();
  return created;
}

let running = 0;
function pump() {
  while (running < CONCURRENCY) {
    const next = jobs.find((j) => j.stage === 'queued');
    if (!next) break;
    running++;
    next.stage = 'checking';
    processJob(next).finally(() => {
      running--;
      pump();
    });
  }
}

export function cancelJob(id: string) {
  const j = jobs.find((x) => x.id === id);
  if (!j) return;
  j.ctrl?.abort();
  log(j.name, 'Người dùng đã hủy');
  setJob(id, { stage: 'canceled', progress: 0 });
  const d = getDoc(j.docId);
  if (d && (d.status === 'reading')) updateDoc(d.id, { status: 'needs_retry' }).catch(() => {});
  if (d && d.status === 'analyzing') updateDoc(d.id, { status: 'analysis_failed', analysisError: 'Đã hủy phân tích.' }).catch(() => {});
}

export function retryJob(id: string) {
  const j = jobs.find((x) => x.id === id);
  if (!j) return;
  if (!j.file) return;
  const d = getDoc(j.docId);
  if (d && (d.status === 'analysis_failed' || d.status === 'needs_retry') && (d.hasText || d.blobKey)) {
    analyzeDoc(d.id, j.id);
    return;
  }
  setJob(id, { stage: 'queued', progress: 0, error: undefined });
  pump();
}

async function processJob(job: Job) {
  const ctrl = new AbortController();
  job.ctrl = ctrl;
  const file = job.file!;
  const canceled = () => ctrl.signal.aborted || job.stage === 'canceled';
  const name = file.name;
  try {
    // Bước 1: kiểm tra
    setJob(job.id, { stage: 'checking', progress: 10 });
    log(name, `Bắt đầu kiểm tra (${file.size} byte)`);
    const { type, mime } = await checkFile(file);
    if (canceled()) return;

    // Bước 2: đọc nội dung
    setJob(job.id, { stage: 'reading', progress: 30 });
    const existing = getDoc(job.docId);
    const base: DocRecord = {
      id: job.docId,
      name,
      ext: getExt(name),
      size: file.size,
      mime,
      kind: 'text',
      warnings: [],
      status: 'reading',
      createdAt: existing?.createdAt ?? Date.now(),
      title: existing?.title ?? name.replace(/\.[^.]+$/, ''),
      subject: existing?.subject ?? 'Chưa phân loại',
      sections: [],
    };
    try {
      await upsertDoc(base);
    } catch (err) {
      if (err instanceof StorageFullError) throw err;
    }
    log(name, `Đang đọc nội dung (.${type})`);
    const res = await withTimeout(readFileContent(file, type, mime), READ_TIMEOUT, 'Đọc tệp quá 60 giây');
    if (canceled()) return;

    let sections: Section[];
    if (res.kind === 'text') {
      const text = (res.text ?? '').trim();
      const words = countWords(text);
      if (!words) throw new FileError(FMSG.empty, 'Không trích được chữ nào');
      if (words < 50) throw new FileError(FMSG.tooShort, `Chỉ có ${words} từ`);
      sections = buildLocalSections(text);
      await dbSet(K.text(job.docId), text);
      cacheDocText(job.docId, text);
      log(name, `Đọc xong: ${words} từ, ${sections.length} phần`);
    } else {
      sections = buildBinarySections(res.pageCount);
      await dbSet(K.blob(job.docId), res.blob);
      log(name, `Đã lưu tệp gốc (${res.mime}${res.pageCount ? `, ${res.pageCount} trang` : ''})`);
    }
    res.warnings.forEach((w) => log(name, `Cảnh báo: ${w}`, 'warn'));

    // Bước 3: lưu vào Thư viện
    const doc: DocRecord = {
      ...base,
      kind: res.kind,
      mime: res.mime,
      hasText: res.kind === 'text',
      blobKey: res.kind === 'binary' ? K.blob(job.docId) : undefined,
      pageCount: res.pageCount,
      warnings: res.warnings,
      status: 'saved',
      errorMessage: undefined,
      analysisError: undefined,
      sections,
      analysis: undefined,
    };
    await upsertDoc(doc);
    setJob(job.id, { stage: 'saved', progress: 70 });
    log(name, 'Đã lưu vào Thư viện');
    toast('Đã thêm tài liệu. AI đang phân tích...', 'ok');

    // Bước 4: AI phân tích chạy nền, không chặn tải lên
    analyzeDoc(job.docId, job.id);
  } catch (err) {
    if (canceled() || isAbort(err)) return;
    let msg: string;
    if (err instanceof FileError) msg = err.message;
    else if (err instanceof StorageFullError) msg = QUOTA_MSG;
    else if ((err as { name?: string })?.name === 'TimeoutError') msg = 'Đọc tệp quá lâu (hơn 60 giây). Hãy thử lại hoặc tách tệp nhỏ hơn.';
    else msg = 'Không đọc được tệp này. Hãy kiểm tra lại tệp hoặc bấm Thử lại.';
    const raw = err instanceof FileError ? `${err.message}${err.raw ? ` (${err.raw})` : ''}` : errorText(err);
    log(name, `Lỗi: ${raw}`, 'error');
    setJob(job.id, { stage: 'error', progress: 100, error: msg });
    if (getDoc(job.docId)) await updateDoc(job.docId, { status: 'error', errorMessage: msg }).catch(() => {});
  }
}

const analysisQueue: (() => Promise<void>)[] = [];
let analyzing = false;
async function runAnalysisQueue() {
  if (analyzing) return;
  analyzing = true;
  while (analysisQueue.length) {
    const task = analysisQueue.shift()!;
    await task().catch(() => {});
  }
  analyzing = false;
}

/** Phân tích bằng AI (nền). Lỗi không làm hỏng tài liệu. */
export function analyzeDoc(docId: string, jobId?: string) {
  const job = jobId ? jobs.find((j) => j.id === jobId) : undefined;
  const ctrl = new AbortController();
  if (job) {
    job.ctrl = ctrl;
    setJob(job.id, { stage: 'analyzing', progress: 80, error: undefined });
  }
  updateDoc(docId, { status: 'analyzing', analysisError: undefined }).catch(() => {});
  analysisQueue.push(async () => {
    const doc = getDoc(docId);
    if (!doc || ctrl.signal.aborted) return;
    const task = `Phân tích: ${doc.name}`;
    try {
      const isText = doc.kind === 'text';
      const res = await askAboutDocs<DocAnalysis & { sections: { id: string; title: string; locator: string }[] }>({
        task,
        scopes: [{ doc, sectionIds: 'all' }],
        instruction: analysisPrompt(isText ? doc.sections.map((s) => ({ id: s.id, title: s.title, locator: s.locator })) : null),
        schema: analysisSchema,
        schemaName: 'analysis',
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      const cur = getDoc(docId)!;
      let sections = cur.sections;
      const aiSecs = Array.isArray(res.sections) ? res.sections.filter((s) => s && typeof s.title === 'string') : [];
      if (isText) {
        const byId = new Map(aiSecs.map((s) => [s.id, s]));
        sections = cur.sections.map((s) => {
          const t = byId.get(s.id)?.title?.trim();
          return t ? { ...s, title: t.slice(0, 90) } : s;
        });
      } else if (aiSecs.length) {
        sections = aiSecs.slice(0, 15).map((s, i) => ({ id: `s${i + 1}`, title: s.title.slice(0, 90), locator: s.locator || s.title }));
      }
      const analysis: DocAnalysis = {
        title: String(res.title || cur.title).slice(0, 120),
        subject: String(res.subject || 'Chưa phân loại').slice(0, 60),
        summary: String(res.summary || ''),
        keywords: Array.isArray(res.keywords) ? res.keywords.filter((k) => typeof k === 'string').slice(0, 12) : [],
      };
      await updateDoc(docId, {
        status: 'analyzed',
        analysis,
        title: analysis.title,
        subject: cur.subject === 'Chưa phân loại' ? analysis.subject : cur.subject,
        sections,
        analysisError: undefined,
      });
      log(doc.name, 'Phân tích xong');
      if (job) setJob(job.id, { stage: 'done', progress: 100 });
      toast(`Phân tích xong: ${analysis.title}`, 'ok');
    } catch (err) {
      if (ctrl.signal.aborted || isAbort(err)) return;
      const info = classifyAiError(err);
      await updateDoc(docId, { status: 'analysis_failed', analysisError: info.userMessage }).catch(() => {});
      if (job) setJob(job.id, { stage: 'analysis_failed', progress: 100, error: info.userMessage });
      toast('Chưa phân tích AI – thử lại', 'info');
    }
  });
  runAnalysisQueue();
}
