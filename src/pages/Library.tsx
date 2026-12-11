import { useMemo, useState } from 'react';
import { Badge, Button, Card, EmptyState, MasteryBadge, Modal, PageHeader } from '../components/ui';
import { DocStatus, EXT_ICON, startSample } from '../components/docs';
import { UploadButton } from './Upload';
import { useStore, updateDoc, removeDoc } from '../lib/store';
import { answerFacts, mastery, questionCount } from '../lib/stats';
import { formatDate, formatSize } from '../lib/utils';
import type { DocRecord } from '../lib/types';

export function LibraryPage() {
  const state = useStore((s) => s);
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState('all');
  const [renaming, setRenaming] = useState<DocRecord | null>(null);
  const [newName, setNewName] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [deleting, setDeleting] = useState<DocRecord | null>(null);
  const facts = useMemo(() => answerFacts(state.attempts), [state.attempts]);

  const subjects = [...new Set(state.docs.map((d) => d.subject))].sort();
  const list = state.docs.filter((d) => {
    if (subject !== 'all' && d.subject !== subject) return false;
    if (!q.trim()) return true;
    const needle = q.trim().toLowerCase();
    return [d.title, d.name, d.subject, ...(d.analysis?.keywords ?? [])].some((x) => x.toLowerCase().includes(needle));
  });

  return (
    <div>
      <PageHeader title="Thư viện" subtitle="Mọi tài liệu bạn tải lên đều được lưu tự động ở đây." action={<UploadButton size="md" />} />

      {state.docs.length === 0 ? (
        <EmptyState
          icon="📚"
          title="Thư viện đang trống"
          text="Tải bài giảng, giáo trình hoặc tài liệu giáo viên gửi. AI sẽ tự gợi ý môn học và chia tài liệu thành từng phần."
          action={
            <Button variant="secondary" onClick={startSample}>
              ✨ Dùng thử với tài liệu mẫu
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-3 sm:flex-row">
            <input className="input sm:max-w-sm" placeholder="🔍 Tìm theo tên, môn, từ khóa…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm kiếm tài liệu" />
            <div className="flex flex-wrap gap-2">
              {['all', ...subjects].map((s) => (
                <button
                  key={s}
                  onClick={() => setSubject(s)}
                  className={`min-h-[44px] rounded-xl border px-4 ${subject === s ? 'border-primary bg-primary text-on-primary' : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-800'}`}
                >
                  {s === 'all' ? 'Tất cả' : s}
                </button>
              ))}
            </div>
          </div>
          {list.length === 0 ? (
            <Card className="p-8 text-center text-slate-500">Không tìm thấy tài liệu phù hợp.</Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {list.map((d) => (
                <Card key={d.id} className="flex flex-col p-4">
                  <a href={`#/doc/${d.id}`} className="flex flex-1 gap-3">
                    <span className="text-4xl">{EXT_ICON[d.ext] ?? '📄'}</span>
                    <div className="min-w-0 flex-1">
                      <h3 className="line-clamp-2 font-semibold">{d.title}</h3>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <Badge tone="blue">{d.subject}</Badge>
                        <DocStatus doc={d} />
                      </div>
                      <div className="mt-2 text-sm text-slate-500">
                        {formatDate(d.createdAt)} · {formatSize(d.size)} · {questionCount(state, d.id)} câu đã tạo
                      </div>
                      {d.status === 'error' && d.errorMessage && <p className="mt-2 text-sm text-bad">{d.errorMessage}</p>}
                    </div>
                  </a>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <MasteryBadge pct={mastery(facts, d.id)} />
                    <div className="flex">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setRenaming(d);
                          setNewName(d.title);
                          setNewSubject(d.subject);
                        }}
                        aria-label="Đổi tên"
                      >
                        ✏️ Đổi tên
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDeleting(d)} aria-label="Xóa">
                        🗑️
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      <Modal
        open={!!renaming}
        onClose={() => setRenaming(null)}
        title="Đổi tên tài liệu"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(null)}>
              Hủy
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (renaming) await updateDoc(renaming.id, { title: newName.trim() || renaming.title, subject: newSubject.trim() || 'Chưa phân loại' });
                setRenaming(null);
              }}
            >
              Lưu
            </Button>
          </>
        }
      >
        <label className="mb-1 block font-medium">Tên tài liệu</label>
        <input className="input mb-4" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <label className="mb-1 block font-medium">Môn học</label>
        <input className="input" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} list="subjects" />
        <datalist id="subjects">
          {subjects.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </Modal>

      <Modal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Xóa tài liệu?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Giữ lại
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (deleting) await removeDoc(deleting.id);
                setDeleting(null);
              }}
            >
              Xóa
            </Button>
          </>
        }
      >
        <p>
          “{deleting?.title}” và các bộ câu hỏi chỉ thuộc tài liệu này sẽ bị xóa. Lịch sử bài làm vẫn được giữ.
        </p>
      </Modal>
    </div>
  );
}
