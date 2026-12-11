import type { DocRecord } from '../lib/types';
import { Badge, Spinner } from './ui';
import { prepareFiles, startFiles } from '../lib/ingest';
import { sampleFile, SAMPLE_NAME } from '../lib/sample';
import { getState } from '../lib/store';
import { navigate } from '../lib/router';

const EXT_LABEL: Record<string, string> = { jpeg: 'JPG', markdown: 'MD' };

/** Nhãn loại tệp đơn sắc (thay cho emoji nhiều màu). */
export function FileBadge({ ext, size = 'md' }: { ext: string; size?: 'sm' | 'md' | 'lg' }) {
  const label = (EXT_LABEL[ext] ?? ext ?? '').toUpperCase().slice(0, 4) || 'TXT';
  const box = { sm: 'h-10 w-10 text-[0.65rem]', md: 'h-12 w-12 text-xs', lg: 'h-14 w-14 text-sm' }[size];
  return (
    <span className={`relative grid shrink-0 place-items-center rounded-lg border border-slate-300 bg-slate-50 font-mono font-semibold tracking-wide text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-white ${box}`} aria-hidden="true">
      <span className="absolute top-0 right-0 h-2.5 w-2.5 rounded-bl-[3px] border-b border-l border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950" />
      {label}
    </span>
  );
}

export function DocStatus({ doc }: { doc: DocRecord }) {
  switch (doc.status) {
    case 'reading':
      return (
        <Badge tone="blue">
          <Spinner small /> <span className="ml-1">Đang đọc tài liệu…</span>
        </Badge>
      );
    case 'saved':
      return <Badge tone="blue">Đã lưu</Badge>;
    case 'analyzing':
      return (
        <Badge tone="blue">
          <Spinner small /> <span className="ml-1">AI đang phân tích…</span>
        </Badge>
      );
    case 'analyzed':
      return null;
    case 'analysis_failed':
      return <Badge tone="warn">Chưa phân tích AI</Badge>;
    case 'needs_retry':
      return <Badge tone="warn">Cần thử lại</Badge>;
    case 'error':
      return <Badge tone="bad">Lỗi</Badge>;
  }
}

/** Dùng thử tài liệu mẫu: đi qua ĐÚNG luồng như tệp người dùng tải lên. */
export function startSample() {
  const existing = getState().docs.find((d) => d.name === SAMPLE_NAME && d.status !== 'error' && d.status !== 'needs_retry');
  if (existing) {
    navigate(`/doc/${existing.id}?tab=mcq`);
    return;
  }
  const file = sampleFile();
  const prep = prepareFiles([file]);
  const [job] = startFiles(prep.accepted.length ? prep.accepted : [file]);
  navigate(`/doc/${job.docId}?tab=mcq`);
}
