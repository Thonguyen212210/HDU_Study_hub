import type { DocRecord } from '../lib/types';
import { Badge, Spinner } from './ui';
import { prepareFiles, startFiles } from '../lib/ingest';
import { sampleFile, SAMPLE_NAME } from '../lib/sample';
import { getState } from '../lib/store';
import { navigate } from '../lib/router';

export const EXT_ICON: Record<string, string> = {
  pdf: '📕',
  docx: '📘',
  pptx: '📙',
  xlsx: '📗',
  csv: '📗',
  txt: '📄',
  md: '📄',
  jpg: '🖼️',
  jpeg: '🖼️',
  png: '🖼️',
  webp: '🖼️',
  heic: '🖼️',
};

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
