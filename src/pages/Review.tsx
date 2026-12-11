import { useRef, useState } from 'react';
import { Button, Card, Choice, EmptyState, ErrorBox, Notice, PageHeader, ProgressBar, Select, Spinner } from '../components/ui';
import { startSample } from '../components/docs';
import { UploadButton } from './Upload';
import { SetList, LEVEL_OPTIONS } from './Doc';
import { useStore, saveSet, isDocUsable, rememberDefaults } from '../lib/store';
import { navigate } from '../lib/router';
import { generateQuestions } from '../lib/questions';
import { classifyAiError } from '../lib/ai';
import { uid } from '../lib/utils';
import type { LevelChoice, Question } from '../lib/types';

export function ReviewPage() {
  const state = useStore((s) => s);
  const docs = state.docs.filter(isDocUsable);
  const [quickDoc, setQuickDoc] = useState(docs[0]?.id ?? '');
  const [quickType, setQuickType] = useState<'summary' | 'mcq' | 'fill'>('mcq');

  const [picked, setPicked] = useState<string[]>(docs.slice(0, 1).map((d) => d.id));
  const [mcqCount, setMcqCount] = useState(10);
  const [fillCount, setFillCount] = useState(5);
  const [level, setLevel] = useState<LevelChoice>(state.settings.defaults.level);
  const [time, setTime] = useState(state.settings.defaults.timeLimit);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ v: 0, msg: '' });
  const [error, setError] = useState('');
  const ctrl = useRef<AbortController | null>(null);

  if (!docs.length) {
    return (
      <div>
        <PageHeader title="Ôn tập" />
        <EmptyState
          icon="🎯"
          title="Chưa có tài liệu để ôn"
          text="Tải tài liệu lên trước, sau đó chọn kiểu ôn hoặc tạo đề kiểm tra từ nhiều tài liệu."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <UploadButton size="md" />
              <Button variant="secondary" onClick={startSample}>
                Dùng thử tài liệu mẫu
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  const split = (total: number) => {
    const n = picked.length;
    return picked.map((_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
  };

  const createTest = async () => {
    if (!picked.length || mcqCount + fillCount === 0) return;
    setBusy(true);
    setError('');
    rememberDefaults({ level, timeLimit: time });
    ctrl.current = new AbortController();
    const chosen = docs.filter((d) => picked.includes(d.id));
    const total = mcqCount + fillCount;
    let all: Question[] = [];
    const notices: string[] = [];
    try {
      if (mcqCount) {
        const counts = split(mcqCount);
        const res = await generateQuestions({
          docs: chosen.map((doc, i) => ({ doc, sectionIds: 'all' as const, count: counts[i] })).filter((d) => d.count > 0),
          type: 'mcq',
          level,
          signal: ctrl.current.signal,
          onProgress: (done, _t, msg) => setProgress({ v: (done / total) * 100, msg: msg ?? '' }),
        });
        all = res.questions;
        if (res.notice) notices.push(res.notice);
      }
      if (fillCount) {
        const counts = split(fillCount);
        const res = await generateQuestions({
          docs: chosen.map((doc, i) => ({ doc, sectionIds: 'all' as const, count: counts[i] })).filter((d) => d.count > 0),
          type: 'fill_blank',
          level,
          existing: all,
          signal: ctrl.current.signal,
          onProgress: (done, _t, msg) => setProgress({ v: ((mcqCount + done) / total) * 100, msg: msg ?? '' }),
        });
        all = [...all, ...res.questions];
        if (res.notice) notices.push(res.notice);
      }
      const set = {
        id: uid('set'),
        title: `Đề kiểm tra · ${chosen.map((d) => d.title).join(', ').slice(0, 80)}`,
        kind: 'mixed' as const,
        docIds: chosen.map((d) => d.id),
        questions: all,
        createdAt: Date.now(),
        level,
        timeLimitMin: time,
        notice: notices.join(' '),
      };
      await saveSet(set);
      navigate(`/set/${set.id}`);
    } catch (err) {
      const info = classifyAiError(err);
      if (info.kind !== 'aborted') setError(info.userMessage);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-10">
      <PageHeader title="Ôn tập" subtitle="Chọn tài liệu và kiểu ôn, hoặc tạo đề kiểm tra từ nhiều tài liệu." />

      <div className="stagger grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0">
          <Card className="overflow-hidden">
            <div className="p-5 md:p-6">
              <div className="eyebrow mb-1">Kết hợp trắc nghiệm và điền khuyết</div>
              <h2 className="text-xl font-semibold">Tạo đề kiểm tra</h2>
            </div>
            <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              <div className="p-5 md:p-6">
                <div className="mb-2 font-medium">Lấy câu hỏi từ tài liệu ({picked.length} đã chọn)</div>
                <div className="grid max-h-64 gap-1 overflow-auto sm:grid-cols-2">
                  {docs.map((d) => (
                    <label
                      key={d.id}
                      className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-3 transition-colors ${picked.includes(d.id) ? 'border-slate-950 dark:border-white' : 'border-slate-300 hover:border-slate-400 dark:border-slate-700'}`}
                    >
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-primary"
                        checked={picked.includes(d.id)}
                        onChange={() => setPicked((p) => (p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id]))}
                      />
                      <span className="min-w-0 flex-1 truncate text-slate-950 dark:text-white">{d.title}</span>
                      <span className="text-sm text-slate-500">{d.subject}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="grid gap-6 p-5 md:p-6 2xl:grid-cols-2">
                <Choice label="Số câu trắc nghiệm" options={[0, 5, 10, 15, 20, 30].map((v) => ({ value: v, label: String(v) }))} value={mcqCount} onChange={setMcqCount} />
                <Choice label="Số câu điền khuyết" options={[0, 5, 10, 15, 20].map((v) => ({ value: v, label: String(v) }))} value={fillCount} onChange={setFillCount} />
                <Choice label="Mức độ" options={LEVEL_OPTIONS} value={level} onChange={setLevel} />
                <Choice label="Thời gian làm bài" options={[15, 30, 45].map((m) => ({ value: m, label: `${m} phút` }))} value={time} onChange={setTime} />
              </div>
              {(error || !picked.length) && (
                <div className="space-y-3 p-5 md:p-6">
                  {error && <ErrorBox message={error} onRetry={createTest} />}
                  {!picked.length && <Notice tone="warn">Hãy chọn ít nhất một tài liệu.</Notice>}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 p-5 md:px-6 dark:bg-slate-950/40">
                {busy ? (
                  <div className="w-full space-y-3">
                    <div className="flex items-center gap-2 text-slate-950 dark:text-white">
                      <Spinner small /> {progress.msg || 'Đang tạo câu hỏi…'}
                    </div>
                    <ProgressBar value={Math.max(5, progress.v)} />
                    <Button variant="ghost" onClick={() => ctrl.current?.abort()}>
                      Hủy
                    </Button>
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-slate-500">
                      {mcqCount + fillCount} câu · {time} phút · {picked.length} tài liệu
                    </p>
                    <Button variant="primary" size="lg" onClick={createTest} disabled={!picked.length || mcqCount + fillCount === 0} className="w-full sm:w-auto">
                      Tạo đề kiểm tra
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Card>
        </section>

        <aside>
          <Card className="space-y-4 p-5">
            <div>
              <div className="eyebrow mb-1">Một tài liệu</div>
              <h2 className="text-xl font-semibold">Ôn nhanh</h2>
            </div>
            <Select label="Tài liệu" value={quickDoc} onChange={setQuickDoc}>
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.subject})
                </option>
              ))}
            </Select>
            <Choice
              label="Kiểu ôn"
              options={[
                { value: 'summary', label: 'Tóm tắt' },
                { value: 'mcq', label: 'Trắc nghiệm' },
                { value: 'fill', label: 'Điền khuyết' },
              ]}
              value={quickType}
              onChange={setQuickType}
            />
            <Button variant="secondary" className="w-full" onClick={() => navigate(`/doc/${quickDoc}?tab=${quickType}`)} disabled={!quickDoc}>
              Bắt đầu →
            </Button>
          </Card>
        </aside>
      </div>

      <section>
        <h2 className="mb-3 text-xl font-semibold">Bộ câu hỏi đã tạo</h2>
        {state.sets.length ? <SetList sets={state.sets} attempts={state.attempts} /> : <Card className="p-6 text-center text-slate-500">Chưa có bộ câu hỏi nào.</Card>}
      </section>
    </div>
  );
}
