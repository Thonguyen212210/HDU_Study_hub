import { useRef, useState, useSyncExternalStore } from 'react';
import { Button, Card, Modal, Notice, PageHeader, ProgressBar, copyText } from '../components/ui';
import { EXT_ICON, startSample } from '../components/docs';
import { ACCEPT, getExt } from '../lib/fileReaders';
import { batchSummary, cancelJob, clearFinishedJobs, getJobs, prepareFiles, retryJob, startFiles, subscribeJobs, type Job } from '../lib/ingest';
import { formatLog, getLog, subscribeLog, clearLog } from '../lib/log';
import { formatSize } from '../lib/utils';
import { navigate } from '../lib/router';

const STAGE_LABEL: Record<Job['stage'], string> = {
  queued: 'Đang chờ',
  checking: 'Đang kiểm tra',
  reading: 'Đang đọc nội dung',
  saved: 'Đã lưu',
  analyzing: 'AI đang phân tích',
  done: 'Hoàn tất',
  analysis_failed: 'Chưa phân tích AI',
  error: 'Lỗi',
  canceled: 'Đã hủy',
};

export function useJobs() {
  return useSyncExternalStore(subscribeJobs, getJobs);
}

export function UploadPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [notes, setNotes] = useState<string[]>([]);
  const [dupes, setDupes] = useState<File[]>([]);
  const [showLog, setShowLog] = useState(false);
  const jobs = useJobs();
  const logEntries = useSyncExternalStore(subscribeLog, () => getLog().length);
  const summary = batchSummary();

  const handleFiles = (files: File[]) => {
    if (!files.length) return;
    const prep = prepareFiles(files);
    setNotes(prep.skipped);
    if (prep.accepted.length) startFiles(prep.accepted);
    if (prep.duplicatesInLibrary.length) setDupes(prep.duplicatesInLibrary);
  };

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Sao chép danh sách TRƯỚC rồi mới xóa value để chọn lại cùng tệp vẫn kích hoạt sự kiện
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    handleFiles(files);
  };

  const submitPaste = () => {
    const text = pasteText.trim();
    if (!text) return;
    const title = (pasteTitle.trim() || `Văn bản dán ${new Date().toLocaleString('vi-VN')}`).replace(/[\\/:*?"<>|]/g, '-');
    handleFiles([new File([text], `${title}.txt`, { type: 'text/plain' })]);
    setPasteOpen(false);
    setPasteText('');
    setPasteTitle('');
  };

  const finished = jobs.length > 0 && !summary.running;

  return (
    <div>
      <PageHeader title="Tải tài liệu" subtitle="Tài liệu tự động lưu vào Thư viện. AI sẽ đọc và chia thành từng phần để bạn ôn." />

      <div
        className={`flex flex-col items-center rounded-3xl border-2 border-dashed px-6 py-10 text-center transition ${
          drag ? 'border-primary bg-primary/5' : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
        }`}
        onDragEnter={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setDrag(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          if (e.currentTarget === e.target) setDrag(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          handleFiles(Array.from(e.dataTransfer.files ?? []));
        }}
      >
        <div className="text-5xl">📤</div>
        <p className="mt-3 text-lg font-semibold">Kéo thả tệp vào đây</p>
        <p className="mt-1 text-slate-500">PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), ảnh (JPG, PNG), văn bản (.txt) · tối đa 30MB/tệp, 10 tệp/lượt</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button variant="primary" size="lg" onClick={() => inputRef.current?.click()}>
            Chọn tệp từ máy
          </Button>
          <Button variant="secondary" size="lg" onClick={() => cameraRef.current?.click()}>
            📷 Chụp ảnh tài liệu
          </Button>
          <Button variant="secondary" size="lg" onClick={() => setPasteOpen(true)}>
            📋 Dán văn bản
          </Button>
        </div>
        <button className="mt-4 min-h-[44px] px-2 text-primary underline-offset-4 hover:underline" onClick={startSample}>
          Dùng thử với tài liệu mẫu (Quang hợp)
        </button>
        <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={onInputChange} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onInputChange} />
      </div>

      {notes.length > 0 && (
        <div className="mt-4">
          <Notice tone="warn">
            {notes.map((n, i) => (
              <div key={i}>{n}</div>
            ))}
          </Notice>
        </div>
      )}

      {jobs.length > 0 && (
        <Card className="mt-6 p-4 md:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{finished ? `Đã xử lý ${summary.ok}/${summary.total} tệp` : `Đang xử lý ${summary.total} tệp…`}</h2>
            <div className="flex gap-2">
              {finished && (
                <Button variant="ghost" size="sm" onClick={clearFinishedJobs}>
                  Xóa danh sách
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => navigate('/library')}>
                Mở Thư viện
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {jobs.map((j) => (
              <JobRow key={j.id} job={j} />
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-10 text-center">
        <button className="min-h-[44px] px-2 text-sm text-slate-500 underline-offset-4 hover:underline" onClick={() => setShowLog(!showLog)}>
          {showLog ? 'Ẩn chi tiết kỹ thuật' : 'Chi tiết kỹ thuật'}
        </button>
      </div>
      {showLog && <LogPanel key={logEntries} />}

      <Modal
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        title="Dán văn bản"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPasteOpen(false)}>
              Hủy
            </Button>
            <Button variant="primary" onClick={submitPaste} disabled={!pasteText.trim()}>
              Lưu vào Thư viện
            </Button>
          </>
        }
      >
        <input className="input mb-3" placeholder="Tên tài liệu (không bắt buộc)" value={pasteTitle} onChange={(e) => setPasteTitle(e.target.value)} />
        <textarea className="input min-h-[220px]" placeholder="Dán nội dung bài học vào đây…" value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
      </Modal>

      <Modal
        open={dupes.length > 0}
        onClose={() => setDupes([])}
        title="Tài liệu này đã có. Thêm bản mới?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDupes([])}>
              Bỏ qua
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                startFiles(dupes);
                setDupes([]);
              }}
            >
              Thêm bản mới
            </Button>
          </>
        }
      >
        <ul className="list-disc pl-5">
          {dupes.map((f) => (
            <li key={f.name + f.size}>
              {f.name} ({formatSize(f.size)})
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

function JobRow({ job }: { job: Job }) {
  const active = ['queued', 'checking', 'reading', 'analyzing'].includes(job.stage);
  const tone = job.stage === 'error' ? 'bad' : job.stage === 'analysis_failed' ? 'warn' : job.stage === 'done' || job.stage === 'saved' ? 'ok' : 'primary';
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-2xl">{EXT_ICON[getExt(job.name)] ?? '📄'}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{job.name}</div>
          <div className="text-sm text-slate-500">
            {formatSize(job.size)} · <span className={job.stage === 'error' ? 'text-bad' : job.stage === 'analysis_failed' ? 'text-amber-600' : ''}>{STAGE_LABEL[job.stage]}</span>
          </div>
        </div>
        <div className="flex gap-2">
          {['saved', 'analyzing', 'done', 'analysis_failed'].includes(job.stage) && (
            <Button size="sm" variant="secondary" onClick={() => navigate(`/doc/${job.docId}`)}>
              Mở
            </Button>
          )}
          {active && (
            <Button size="sm" variant="ghost" onClick={() => cancelJob(job.id)}>
              Hủy
            </Button>
          )}
          {(job.stage === 'error' || job.stage === 'analysis_failed' || job.stage === 'canceled') && job.file && (
            <Button size="sm" variant="secondary" onClick={() => retryJob(job.id)}>
              {job.stage === 'analysis_failed' ? 'Phân tích lại' : 'Thử lại'}
            </Button>
          )}
        </div>
      </div>
      <div className="mt-2">
        <ProgressBar value={job.progress} tone={tone} />
      </div>
      {job.error && <p className={`mt-2 text-sm ${job.stage === 'error' ? 'text-bad' : 'text-amber-700 dark:text-amber-300'}`}>{job.error}</p>}
    </li>
  );
}

export function LogPanel() {
  const [copied, setCopied] = useState(false);
  const entries = getLog();
  return (
    <Card className="mt-3 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Nhật ký xử lý</h3>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              copyText(formatLog());
              setCopied(true);
            }}
          >
            {copied ? '✓ Đã sao chép' : 'Sao chép nhật ký'}
          </Button>
          <Button size="sm" variant="ghost" onClick={clearLog}>
            Xóa
          </Button>
        </div>
      </div>
      <pre className="max-h-80 overflow-auto rounded-xl bg-slate-950 p-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-200">
        {entries.length ? formatLog() : 'Chưa có mục nào.'}
      </pre>
    </Card>
  );
}

/** Nút "Tải tài liệu": mở hộp chọn tệp trực tiếp trong sự kiện bấm. */
export function UploadButton({ size = 'lg', variant = 'primary', label = '⬆ Tải tài liệu' }: { size?: 'md' | 'lg'; variant?: 'primary' | 'secondary'; label?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dupes, setDupes] = useState<File[]>([]);
  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    const prep = prepareFiles(files);
    if (prep.accepted.length) startFiles(prep.accepted);
    if (prep.duplicatesInLibrary.length) setDupes(prep.duplicatesInLibrary);
    else navigate('/upload');
  };
  return (
    <>
      <Button variant={variant} size={size} onClick={() => inputRef.current?.click()}>
        {label}
      </Button>
      <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={onChange} />
      <Modal
        open={dupes.length > 0}
        onClose={() => setDupes([])}
        title="Tài liệu này đã có. Thêm bản mới?"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setDupes([]);
                navigate('/upload');
              }}
            >
              Bỏ qua
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                startFiles(dupes);
                setDupes([]);
                navigate('/upload');
              }}
            >
              Thêm bản mới
            </Button>
          </>
        }
      >
        <ul className="list-disc pl-5">
          {dupes.map((f) => (
            <li key={f.name + f.size}>{f.name}</li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
