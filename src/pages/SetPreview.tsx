import { useRef, useState } from 'react';
import { Badge, Button, Card, Choice, EmptyState, ErrorBox, Modal, Notice, Spinner } from '../components/ui';
import { useStore, saveSet, removeSet, getDoc, rememberDefaults } from '../lib/store';
import { navigate } from '../lib/router';
import { generateQuestions, regenerateOne, BLANK } from '../lib/questions';
import { classifyAiError } from '../lib/ai';
import { LEVEL_LABEL, formatDate } from '../lib/utils';
import type { FillQuestion, McqQuestion, Question, QuizSet } from '../lib/types';

export function SetPage({ id }: { id?: string }) {
  const set = useStore((s) => s.sets.find((x) => x.id === id));
  const defaults = useStore((s) => s.settings.defaults);
  const [mode, setMode] = useState<'practice' | 'test'>(set?.kind === 'mixed' ? 'test' : 'practice');
  const [time, setTime] = useState(set?.timeLimitMin ?? defaults.timeLimit);
  const [editing, setEditing] = useState<Question | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const ctrl = useRef<AbortController | null>(null);

  if (!set) {
    return (
      <EmptyState
        icon="🔍"
        title="Không tìm thấy bộ câu hỏi"
        action={
          <Button variant="primary" onClick={() => navigate('/review')}>
            Về Ôn tập
          </Button>
        }
      />
    );
  }

  const update = (questions: Question[]) => saveSet({ ...set, questions });

  const regen = async (q: Question) => {
    const doc = getDoc(q.docId);
    if (!doc) return setError('Tài liệu gốc đã bị xóa nên không tạo lại được câu này.');
    setBusyId(q.id);
    setError('');
    try {
      const nq = await regenerateOne(doc, q, set.questions, set.level);
      await update(set.questions.map((x) => (x.id === q.id ? nq : x)));
    } catch (err) {
      setError(classifyAiError(err).userMessage);
    } finally {
      setBusyId(null);
    }
  };

  const addMore = async () => {
    setAdding(true);
    setError('');
    ctrl.current = new AbortController();
    try {
      const docs = set.docIds.map(getDoc).filter((d): d is NonNullable<typeof d> => !!d);
      if (!docs.length) throw new Error('Tài liệu gốc đã bị xóa.');
      const kinds: ('mcq' | 'fill_blank')[] = set.kind === 'mixed' ? ['mcq', 'fill_blank'] : [set.kind];
      let all = [...set.questions];
      for (const k of kinds) {
        const res = await generateQuestions({
          docs: docs.map((d) => ({ doc: d, sectionIds: 'all' as const, count: Math.max(1, Math.round(5 / docs.length)) })),
          type: k,
          level: set.level,
          existing: all,
          signal: ctrl.current.signal,
        });
        all = [...all, ...res.questions];
      }
      await update(all);
    } catch (err) {
      const info = classifyAiError(err);
      if (info.kind !== 'aborted') setError(info.kind === 'other' && err instanceof Error && !('status' in err) ? err.message : info.userMessage);
    } finally {
      setAdding(false);
    }
  };

  const start = () => {
    rememberDefaults({ timeLimit: time });
    navigate(`/play/${set.id}?mode=${mode}${mode === 'test' ? `&time=${time}` : ''}`);
  };

  return (
    <div className="space-y-6">
      <a href={set.docIds.length === 1 ? `#/doc/${set.docIds[0]}?tab=sets` : '#/review'} className="inline-flex min-h-[44px] items-center text-slate-500 hover:text-slate-950 dark:hover:text-white">
        ← Quay lại
      </a>
      <div>
        <div className="eyebrow mb-2">{set.kind === 'mixed' ? 'Đề kiểm tra' : 'Bộ câu hỏi'}</div>
        <h1 className="text-2xl font-semibold md:text-3xl">{set.title}</h1>
        <p className="mt-2 text-slate-500">
          {set.questions.length} câu · {LEVEL_LABEL[set.level]} · tạo ngày {formatDate(set.createdAt)}
        </p>
      </div>
      {set.notice && <Notice tone="warn">{set.notice}</Notice>}
      {error && <ErrorBox message={error} />}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Cột phải (lên đầu trên màn hẹp): chọn chế độ và bắt đầu */}
        <aside className="xl:sticky xl:top-8 xl:order-2">
          <Card className="space-y-5 p-5">
            <div className="eyebrow">Làm bài</div>
            <Choice
              label="Chế độ"
              options={[
                { value: 'practice', label: 'Luyện tập' },
                { value: 'test', label: 'Kiểm tra' },
              ]}
              value={mode}
              onChange={setMode}
            />
            <p className="-mt-2 text-sm text-slate-500">{mode === 'practice' ? 'Biết đúng/sai và xem giải thích ngay sau mỗi câu.' : 'Có đồng hồ đếm ngược, chấm điểm khi nộp bài.'}</p>
            {mode === 'test' && <Choice label="Thời gian" options={[15, 30, 45].map((m) => ({ value: m, label: `${m} phút` }))} value={time} onChange={setTime} />}
            <Button variant="primary" size="lg" onClick={start} disabled={!set.questions.length} className="w-full">
              Bắt đầu làm bài →
            </Button>
          </Card>
        </aside>

        <section className="min-w-0 xl:order-1">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">Xem trước ({set.questions.length} câu)</h2>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={addMore} loading={adding}>
                {adding ? 'Đang tạo câu hỏi…' : '+ Tạo thêm 5 câu'}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmDel(true)}>
                Xóa bộ
              </Button>
            </div>
          </div>

          <ol className="stagger space-y-3">
            {set.questions.map((q, i) => (
              <li key={q.id}>
                <Card className="p-4 md:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-mono text-sm font-semibold text-slate-950 dark:text-white">{String(i + 1).padStart(2, '0')}</span>
                      <Badge>{q.type === 'mcq' ? 'Trắc nghiệm' : 'Điền khuyết'}</Badge>
                      <Badge>{LEVEL_LABEL[q.level]}</Badge>
                    </div>
                    <div className="flex">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(q)}>
                        Sửa
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => regen(q)} disabled={busyId === q.id}>
                        {busyId === q.id ? <Spinner small /> : '↻'} Tạo lại
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => update(set.questions.filter((x) => x.id !== q.id))} aria-label="Xóa câu">
                        Xóa
                      </Button>
                    </div>
                  </div>
                  <QuestionPreview q={q} />
                </Card>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {editing && (
        <EditModal
          q={editing}
          onClose={() => setEditing(null)}
          onSave={async (nq) => {
            await update(set.questions.map((x) => (x.id === nq.id ? nq : x)));
            setEditing(null);
          }}
        />
      )}

      <Modal
        open={confirmDel}
        onClose={() => setConfirmDel(false)}
        title="Xóa bộ câu hỏi?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDel(false)}>
              Giữ lại
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await removeSet(set.id);
                navigate(set.docIds.length === 1 ? `/doc/${set.docIds[0]}?tab=sets` : '/review');
              }}
            >
              Xóa
            </Button>
          </>
        }
      >
        Lịch sử bài làm vẫn được giữ lại.
      </Modal>
    </div>
  );
}

export function QuestionPreview({ q }: { q: Question }) {
  return (
    <div className="mt-3">
      {q.type === 'mcq' ? (
        <>
          <p className="font-medium leading-relaxed">{q.question}</p>
          <ul className="mt-2 space-y-1">
            {q.options.map((o, i) => (
              <li key={i} className={i === q.answerIndex ? 'font-medium text-ok' : ''}>
                {'ABCD'[i]}. {o} {i === q.answerIndex && '✓'}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="font-medium leading-relaxed">{q.sentence}</p>
          <p className="mt-1 text-ok">
            Đáp án: <b>{q.answers.join(' / ')}</b>
          </p>
        </>
      )}
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">💡 {q.explanation}</p>
      {q.sourceQuote && (
        <p className="mt-1 text-sm text-slate-500 italic">
          “{q.sourceQuote}” — {q.location}
        </p>
      )}
    </div>
  );
}

function EditModal({ q, onClose, onSave }: { q: Question; onClose: () => void; onSave: (q: Question) => void }) {
  const [draft, setDraft] = useState<Question>(q);
  const [err, setErr] = useState('');
  const save = () => {
    if (draft.type === 'mcq') {
      if (!draft.question.trim() || draft.options.some((o) => !o.trim())) return setErr('Hãy nhập đủ câu hỏi và 4 phương án.');
      if (new Set(draft.options.map((o) => o.trim().toLowerCase())).size !== 4) return setErr('4 phương án phải khác nhau.');
    } else {
      if (draft.sentence.split(BLANK).length !== 2) return setErr(`Câu phải chứa đúng một chỗ trống "${BLANK}".`);
      if (!draft.answers.length) return setErr('Cần ít nhất 1 đáp án.');
    }
    onSave(draft);
  };
  const m = draft as McqQuestion;
  const f = draft as FillQuestion;
  return (
    <Modal
      open
      onClose={onClose}
      title="Sửa câu hỏi"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Hủy
          </Button>
          <Button variant="primary" onClick={save}>
            Lưu
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {draft.type === 'mcq' ? (
          <>
            <label className="block font-medium">Câu hỏi</label>
            <textarea className="input" value={m.question} onChange={(e) => setDraft({ ...m, question: e.target.value })} />
            {m.options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <input type="radio" name="correct" className="h-5 w-5 accent-ok" checked={m.answerIndex === i} onChange={() => setDraft({ ...m, answerIndex: i })} aria-label={`Đáp án đúng là ${'ABCD'[i]}`} />
                <span className="w-5 font-semibold">{'ABCD'[i]}</span>
                <input className="input" value={o} onChange={(e) => setDraft({ ...m, options: m.options.map((x, k) => (k === i ? e.target.value : x)) })} />
              </div>
            ))}
            <p className="text-sm text-slate-500">Chọn nút tròn ở phương án đúng.</p>
          </>
        ) : (
          <>
            <label className="block font-medium">Câu (chứa {BLANK})</label>
            <textarea className="input" value={f.sentence} onChange={(e) => setDraft({ ...f, sentence: e.target.value })} />
            <label className="block font-medium">Đáp án (cách nhau bởi dấu ;)</label>
            <input className="input" value={f.answers.join('; ')} onChange={(e) => setDraft({ ...f, answers: e.target.value.split(';').map((x) => x.trim()).filter(Boolean) })} />
            <label className="block font-medium">Từ gây nhiễu (cách nhau bởi dấu ;)</label>
            <input className="input" value={f.distractors.join('; ')} onChange={(e) => setDraft({ ...f, distractors: e.target.value.split(';').map((x) => x.trim()).filter(Boolean) })} />
          </>
        )}
        <label className="block font-medium">Giải thích</label>
        <textarea className="input" value={draft.explanation} onChange={(e) => setDraft({ ...draft, explanation: e.target.value } as Question)} />
        {err && <p className="text-bad">{err}</p>}
      </div>
    </Modal>
  );
}

export type { QuizSet };
