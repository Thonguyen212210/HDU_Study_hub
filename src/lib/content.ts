import type { Schema } from '@google/genai';
import { callGemini, classifyAiError, forgetUploadedFile, uploadToFilesApi, type Part } from './ai';
import { dbGet, K, blobToDataUrl } from './storage';
import { systemInstruction } from './prompts';
import { docSections, sectionText } from './sections';
import type { DocRecord, Profile } from './types';
import { log } from './log';

const INLINE_LIMIT = 10 * 1024 * 1024;

let profile: Profile | null = null;
export function setAiProfile(p: Profile | null) {
  profile = p;
}

const textCache = new Map<string, string>();
export async function loadDocText(doc: DocRecord): Promise<string> {
  if (textCache.has(doc.id)) return textCache.get(doc.id)!;
  const t = (await dbGet<string>(K.text(doc.id))) ?? '';
  textCache.set(doc.id, t);
  return t;
}
export function cacheDocText(id: string, text: string) {
  textCache.set(id, text);
}
export function forgetDocText(id: string) {
  textCache.delete(id);
}

export interface DocScope {
  doc: DocRecord;
  sectionIds: string[] | 'all';
}

async function partsForDoc(scope: DocScope, signal?: AbortSignal): Promise<{ parts: Part[]; fileKey?: string }> {
  const { doc } = scope;
  const sections = docSections(doc);
  const chosen = scope.sectionIds === 'all' ? sections : sections.filter((s) => (scope.sectionIds as string[]).includes(s.id));
  if (doc.kind === 'text') {
    const text = await loadDocText(doc);
    const use = chosen.length ? chosen : sections;
    const body = use.length
      ? use.map((s) => `<<PHẦN id="${s.id}": ${s.title} (${s.locator})>>\n${sectionText(text, s).trim()}`).join('\n\n')
      : text;
    return { parts: [{ text: `TÀI LIỆU "${doc.title}":\n${body}` }] };
  }
  const blob = await dbGet<Blob>(K.blob(doc.id));
  if (!blob) throw new Error('Không tìm thấy tệp gốc trong bộ nhớ trình duyệt. Hãy tải lại tệp.');
  const header: Part = { text: `TÀI LIỆU "${doc.title}" (tệp ${doc.ext.toUpperCase()}${doc.pageCount ? `, ${doc.pageCount} trang` : ''}):` };
  if (blob.size <= INLINE_LIMIT) {
    const dataUrl = await blobToDataUrl(blob);
    return { parts: [header, { inlineData: { mimeType: doc.mime, data: dataUrl.slice(dataUrl.indexOf(',') + 1) } }] };
  }
  const key = doc.id;
  const f = await uploadToFilesApi(key, blob, doc.mime, doc.name, signal);
  return { parts: [header, { fileData: { fileUri: f.uri, mimeType: f.mimeType } }], fileKey: key };
}

export interface AskOptions {
  task: string;
  scopes: DocScope[];
  instruction: string;
  schema?: Schema;
  schemaName?: string;
  signal?: AbortSignal;
  onStatus?: (m: string) => void;
}

/** Gửi nội dung tài liệu (đứng trước) + nhiệm vụ (đứng sau) qua callGemini. */
export async function askAboutDocs<T>(opts: AskOptions): Promise<T> {
  const build = async () => {
    const parts: Part[] = [];
    const fileKeys: string[] = [];
    for (const s of opts.scopes) {
      const r = await partsForDoc(s, opts.signal);
      parts.push(...r.parts);
      if (r.fileKey) fileKeys.push(r.fileKey);
    }
    parts.push({ text: opts.instruction });
    return { parts, fileKeys };
  };
  const { parts, fileKeys } = await build();
  const call = (p: Part[]) =>
    callGemini<T>({ task: opts.task, parts: p, schema: opts.schema, schemaName: opts.schemaName, system: systemInstruction(profile), signal: opts.signal, onStatus: opts.onStatus });
  try {
    return await call(parts);
  } catch (err) {
    const info = classifyAiError(err);
    // URI tệp hết hạn/mất: tải lên lại âm thầm rồi gọi lại 1 lần
    if (fileKeys.length && ['invalid_argument', 'auth', 'not_found'].includes(info.kind)) {
      log(opts.task, 'URI tệp có thể đã hết hạn, tải lên lại', 'warn');
      fileKeys.forEach(forgetUploadedFile);
      const rebuilt = await build();
      return await call(rebuilt.parts);
    }
    throw err;
  }
}
