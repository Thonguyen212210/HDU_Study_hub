import { callGemini, classifyAiError, hasAiConfig, MODEL } from './ai';
import { okSchema, shortSummarySchema, detailedSummarySchema, outlineSchema } from './schemas';
import { shortSummaryPrompt, detailedSummaryPrompt, outlinePrompt, systemInstruction } from './prompts';
import { dbGet, dbSet, dbDel, storageMode, blobToDataUrl } from './storage';
import { errorText } from './log';

export interface DiagStep {
  name: string;
  status: 'pending' | 'running' | 'ok' | 'fail';
  ms?: number;
  detail?: string;
}

const SAMPLE = `<<PHẦN id="s1": Khái niệm (Mục 1)>>
Quang hợp là quá trình thực vật sử dụng năng lượng ánh sáng để tổng hợp glucôzơ từ CO2 và nước, đồng thời giải phóng khí ôxi.
<<PHẦN id="s2": Lục lạp (Mục 2)>>
Lục lạp là bào quan quang hợp, gồm strôma và tilacôit. Diệp lục a trực tiếp chuyển hóa năng lượng ánh sáng thành năng lượng hóa học.`;

function makeAbcImage(): Promise<string> {
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 120;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 72px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('ABC', 40, 62);
  return new Promise((resolve, reject) =>
    c.toBlob(async (b) => {
      if (!b) return reject(new Error('Không tạo được ảnh'));
      const url = await blobToDataUrl(b);
      resolve(url.slice(url.indexOf(',') + 1));
    }, 'image/png'),
  );
}

export function diagnosticSteps(): DiagStep[] {
  return [
    'Cấu hình AI',
    'Gọi AI dạng văn bản',
    'Gọi AI dạng JSON (schema nhỏ)',
    'Tóm tắt: Ngắn gọn',
    'Tóm tắt: Chi tiết theo phần',
    'Tóm tắt: Dàn ý',
    'Đọc chữ trong ảnh',
    'Ghi/đọc IndexedDB',
  ].map((name) => ({ name, status: 'pending' }));
}

export async function runDiagnostics(update: (steps: DiagStep[]) => void) {
  const steps = diagnosticSteps();
  const sys = systemInstruction(null);
  const run = async (i: number, fn: () => Promise<string>) => {
    steps[i] = { ...steps[i], status: 'running' };
    update([...steps]);
    const t = performance.now();
    try {
      const detail = await fn();
      steps[i] = { ...steps[i], status: 'ok', ms: Math.round(performance.now() - t), detail };
    } catch (err) {
      const local = i === 0 || i === 7;
      const info = classifyAiError(err);
      const detail = local ? errorText(err) : `${info.userMessage} — Lỗi gốc: ${info.raw || errorText(err)}`;
      steps[i] = { ...steps[i], status: 'fail', ms: Math.round(performance.now() - t), detail };
    }
    update([...steps]);
  };

  await run(0, async () => {
    if (!hasAiConfig()) throw new Error('Khóa API: thiếu');
    return `Khóa API: có · model: ${MODEL}`;
  });
  await run(1, async () => {
    const t = await callGemini<string>({ task: 'Chẩn đoán: văn bản', parts: [{ text: 'Trả lời đúng một từ: OK' }] });
    return `Phản hồi: "${String(t).trim().slice(0, 30)}"`;
  });
  await run(2, async () => {
    const r = await callGemini<{ ok: boolean }>({ task: 'Chẩn đoán: JSON', parts: [{ text: 'Trả về {"ok": true}' }], schema: okSchema, schemaName: 'ok' });
    if (typeof r?.ok !== 'boolean') throw new Error('Thiếu trường ok');
    return `ok = ${r.ok}`;
  });
  await run(3, async () => {
    const r = await callGemini<{ points: unknown[] }>({ task: 'Chẩn đoán: tóm tắt ngắn', parts: [{ text: SAMPLE }, { text: shortSummaryPrompt('toàn bộ tài liệu') }], schema: shortSummarySchema, schemaName: 'summary_short', system: sys });
    return `${r.points?.length ?? 0} ý`;
  });
  await run(4, async () => {
    const r = await callGemini<{ sections: unknown[] }>({
      task: 'Chẩn đoán: tóm tắt chi tiết',
      parts: [{ text: SAMPLE }, { text: detailedSummaryPrompt('\n- id="s1": Khái niệm (Mục 1)\n- id="s2": Lục lạp (Mục 2)') }],
      schema: detailedSummarySchema,
      schemaName: 'summary_detailed',
      system: sys,
    });
    return `${r.sections?.length ?? 0} phần`;
  });
  await run(5, async () => {
    const r = await callGemini<{ items: unknown[] }>({ task: 'Chẩn đoán: dàn ý', parts: [{ text: SAMPLE }, { text: outlinePrompt('toàn bộ tài liệu') }], schema: outlineSchema, schemaName: 'summary_outline', system: sys });
    return `${r.items?.length ?? 0} dòng`;
  });
  await run(6, async () => {
    const data = await makeAbcImage();
    const t = await callGemini<string>({ task: 'Chẩn đoán: ảnh', parts: [{ inlineData: { mimeType: 'image/png', data } }, { text: 'Ảnh này có chữ gì? Chỉ trả lời đúng các chữ cái.' }] });
    const ans = String(t).trim();
    if (!/abc/i.test(ans)) throw new Error(`AI đọc được: "${ans.slice(0, 40)}"`);
    return `Đọc được: "${ans.slice(0, 20)}"`;
  });
  await run(7, async () => {
    const key = `diag:${Date.now()}`;
    await dbSet(key, { v: 42 });
    const v = await dbGet<{ v: number }>(key);
    await dbDel(key);
    if (v?.v !== 42) throw new Error('Đọc lại không khớp');
    if (storageMode() === 'memory') throw new Error('IndexedDB bị chặn — đang dùng bộ nhớ tạm');
    return 'Ghi và đọc thành công';
  });
  return steps;
}

export function formatDiagnostics(steps: DiagStep[]) {
  return [
    `StudyMate AI – kết quả chẩn đoán (${new Date().toLocaleString('vi-VN')})`,
    `Trình duyệt: ${navigator.userAgent}`,
    ...steps.map((s) => `${s.status === 'ok' ? '✓' : s.status === 'fail' ? '✗' : '·'} ${s.name}${s.ms != null ? ` (${s.ms} ms)` : ''}${s.detail ? `: ${s.detail}` : ''}`),
  ].join('\n');
}
