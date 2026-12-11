import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, EmptyState, Modal, ProgressBar, Badge } from '../components/ui';
import { useStore, addAttempt, rememberDefaults } from '../lib/store';
import { navigate, useRoute } from '../lib/router';
import { checkFill, BLANK } from '../lib/questions';
import { applyAttemptToPlan } from '../lib/plan';
import { shuffle, uid } from '../lib/utils';
import type { AnswerRecord, Attempt, FillQuestion, McqQuestion, Question } from '../lib/types';

interface Ans {
  value: string | number | null;
  revealed?: boolean;
  flagged?: boolean;
}

function isCorrect(q: Question, a?: Ans) {
  if (!a || a.value == null || a.value === '') return false;
  return q.type === 'mcq' ? a.value === q.answerIndex : checkFill(q, String(a.value));
}

export function PlayPage({ id }: { id?: string }) {
  const set = useStore((s) => s.sets.find((x) => x.id === id));
  const fillDefault = useStore((s) => s.settings.defaults.fillMode);
  const route = useRoute();
  const mode = route.query.get('mode') === 'test' ? 'test' : 'practice';
  const timeMin = Number(route.query.get('time')) || 15;

  const [questions] = useState<Question[]>(() => set?.questions ?? []);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, Ans>>({});
  const [fillMode, setFillMode] = useState<'type' | 'bank'>(fillDefault);
  const [hintShown, setHintShown] = useState<Record<string, boolean>>({});
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const startedAt = useRef(Date.now());
  const [remaining, setRemaining] = useState(timeMin * 60);
  const submitted = useRef(false);

  const q = questions[idx];
  const a = q ? answers[q.id] : undefined;

  const setAns = (qid: string, p: Partial<Ans>) => setAnswers((prev) => ({ ...prev, [qid]: { ...(prev[qid] ?? { value: null }), ...p } }));

  const submit = useCallback(async () => {
    if (submitted.current || !set) return;
    submitted.current = true;
    const finishedAt = Date.now();
    const recs: Record<string, AnswerRecord> = {};
    let correct = 0;
    for (const qq of questions) {
      const an = answers[qq.id];
      const ok = isCorrect(qq, an);
      if (ok) correct++;
      recs[qq.id] = { value: an?.value ?? null, correct: ok, flagged: an?.flagged };
    }
    const attempt: Attempt = {
      id: uid('att'),
      setId: set.id,
      setTitle: set.title,
      mode,
      docIds: set.docIds,
      questions,
      answers: recs,
      correct,
      total: questions.length,
      score10: Math.round((correct / Math.max(1, questions.length)) * 100) / 10,
      startedAt: startedAt.current,
      finishedAt,
      durationSec: Math.round((finishedAt - startedAt.current) / 1000),
    };
    await addAttempt(attempt);
    await applyAttemptToPlan(attempt).catch(() => {});
    navigate(`/result/${attempt.id}`);
  }, [answers, questions, set, mode]);

  // Đồng hồ đếm ngược (chế độ Kiểm tra)
  useEffect(() => {
    if (mode !== 'test') return;
    const t = setInterval(() => {
      const left = timeMin * 60 - Math.floor((Date.now() - startedAt.current) / 1000);
      setRemaining(left);
      if (left <= 0) {
        clearInterval(t);
        submit();
      }
    }, 500);
    return () => clearInterval(t);
  }, [mode, timeMin, submit]);

  const revealed = mode === 'practice' && !!a?.revealed;
  const isLast = idx === questions.length - 1;

  const next = useCallback(() => {
    if (!q) return;
    if (mode === 'practice' && !answers[q.id]?.revealed) {
      if (answers[q.id]?.value != null && answers[q.id]?.value !== '') setAns(q.id, { revealed: true });
      return;
    }
    if (isLast) {
      if (mode === 'test') setConfirmSubmit(true);
      else submit();
    } else setIdx((i) => i + 1);
  }, [q, mode, answers, isLast, submit]);

  const chooseMcq = useCallback(
    (i: number) => {
      if (!q || q.type !== 'mcq' || (mode === 'practice' && answers[q.id]?.revealed)) return;
      // Luyện tập: biết đúng/sai ngay sau khi chọn
      setAns(q.id, { value: i, revealed: mode === 'practice' });
    },
    [q, mode, answers],
  );

  // Phím tắt: A–D hoặc 1–4 để chọn, Enter để tiếp
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirmSubmit) return;
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
      if (e.key === 'Enter') {
        if (target.tagName === 'BUTTON' && target.getAttribute('role') !== 'radio') return; // để nút tự xử lý
        e.preventDefault();
        next();
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (q?.type === 'mcq') {
        const k = e.key.toLowerCase();
        const map: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
        if (k in map) {
          e.preventDefault();
          chooseMcq(map[k]);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q, next, chooseMcq, confirmSubmit]);

  if (!set || !questions.length) {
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

  const answeredCount = questions.filter((qq) => answers[qq.id]?.value != null && answers[qq.id]?.value !== '').length;
  const mm = Math.max(0, Math.floor(remaining / 60));
  const ss = Math.max(0, remaining % 60);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm text-slate-500">{mode === 'test' ? '⏱️ Chế độ Kiểm tra' : '🎯 Chế độ Luyện tập'}</div>
          <h1 className="text-lg font-semibold">{set.title}</h1>
        </div>
        {mode === 'test' && (
          <div className={`rounded-xl px-4 py-2 text-xl font-bold tabular-nums ${remaining < 60 ? 'bg-red-100 text-bad dark:bg-red-950' : 'bg-slate-100 dark:bg-slate-800'}`} aria-live="polite">
            {String(mm).padStart(2, '0')}:{String(ss).padStart(2, '0')}
          </div>
        )}
      </div>

      <div>
        <div className="mb-1 flex justify-between text-sm text-slate-500">
          <span>
            Câu {idx + 1}/{questions.length}
          </span>
          <span>Đã trả lời {answeredCount}</span>
        </div>
        <ProgressBar value={((idx + 1) / questions.length) * 100} />
      </div>

      <Card className="p-5 md:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Badge tone="blue">{q.type === 'mcq' ? 'Trắc nghiệm' : 'Điền khuyết'}</Badge>
          <Button size="sm" variant={a?.flagged ? 'secondary' : 'ghost'} onClick={() => setAns(q.id, { flagged: !a?.flagged })} aria-pressed={!!a?.flagged}>
            {a?.flagged ? '🚩 Đã đánh dấu' : '🏳️ Đánh dấu xem lại'}
          </Button>
        </div>

        {q.type === 'mcq' ? (
          <McqView q={q} a={a} revealed={revealed} onChoose={chooseMcq} />
        ) : (
          <FillView
            key={q.id}
            q={q}
            a={a}
            revealed={revealed}
            mode={fillMode}
            onMode={(m) => {
              setFillMode(m);
              rememberDefaults({ fillMode: m });
            }}
            hint={!!hintShown[q.id]}
            onHint={() => setHintShown((h) => ({ ...h, [q.id]: true }))}
            onChange={(v) => setAns(q.id, { value: v })}
            onSubmit={next}
          />
        )}

        {revealed && (
          <div className={`mt-5 rounded-xl p-4 ${isCorrect(q, a) ? 'bg-green-50 dark:bg-green-950/30' : 'bg-red-50 dark:bg-red-950/30'}`} aria-live="polite">
            <p className={`font-semibold ${isCorrect(q, a) ? 'text-ok' : 'text-bad'}`}>{isCorrect(q, a) ? '✓ Chính xác!' : '✗ Chưa đúng'}</p>
            {!isCorrect(q, a) && (
              <p className="mt-1">
                Đáp án đúng: <b>{q.type === 'mcq' ? `${'ABCD'[q.answerIndex]}. ${q.options[q.answerIndex]}` : q.answers[0]}</b>
              </p>
            )}
            <p className="mt-2">💡 {q.explanation}</p>
            {q.sourceQuote && (
              <p className="mt-2 text-sm text-slate-600 italic dark:text-slate-300">
                📍 “{q.sourceQuote}” — {q.location}
              </p>
            )}
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0}>
          ← Câu trước
        </Button>
        <div className="flex gap-2">
          {mode === 'test' && (
            <Button variant="secondary" onClick={() => setConfirmSubmit(true)}>
              Nộp bài
            </Button>
          )}
          <Button variant="primary" size="lg" onClick={next} disabled={mode === 'practice' && !revealed && (a?.value == null || a.value === '')}>
            {mode === 'practice' && !revealed ? 'Kiểm tra' : isLast ? (mode === 'test' ? 'Nộp bài' : 'Xem kết quả') : 'Câu tiếp →'}
          </Button>
        </div>
      </div>
      <p className="hidden text-center text-sm text-slate-400 lg:block">Phím tắt: A–D hoặc 1–4 để chọn · Enter để tiếp</p>

      {/* Chuyển câu nhanh */}
      <Card className="p-4">
        <div className="mb-2 text-sm font-medium text-slate-500">Chuyển câu nhanh</div>
        <div className="flex flex-wrap gap-2">
          {questions.map((qq, i) => {
            const an = answers[qq.id];
            const done = an?.value != null && an.value !== '';
            const color =
              mode === 'practice' && an?.revealed
                ? isCorrect(qq, an)
                  ? 'border-ok bg-ok text-white'
                  : 'border-bad bg-bad text-white'
                : done
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-slate-300 dark:border-slate-700';
            return (
              <button
                key={qq.id}
                onClick={() => setIdx(i)}
                className={`relative h-11 w-11 rounded-lg border font-medium ${color} ${i === idx ? 'ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900' : ''}`}
                aria-label={`Câu ${i + 1}${an?.flagged ? ', đã đánh dấu' : ''}`}
              >
                {i + 1}
                {an?.flagged && <span className="absolute -top-1.5 -right-1.5 text-xs">🚩</span>}
              </button>
            );
          })}
        </div>
      </Card>

      <Modal
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        title="Nộp bài?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmSubmit(false)}>
              Làm tiếp
            </Button>
            <Button variant="primary" onClick={submit}>
              Nộp bài
            </Button>
          </>
        }
      >
        <p>
          Bạn đã trả lời {answeredCount}/{questions.length} câu.
          {answeredCount < questions.length && ' Các câu bỏ trống sẽ tính là sai.'}
          {questions.some((qq) => answers[qq.id]?.flagged) && ' Bạn còn câu đã đánh dấu cần xem lại.'}
        </p>
      </Modal>
    </div>
  );
}

function McqView({ q, a, revealed, onChoose }: { q: McqQuestion; a?: Ans; revealed: boolean; onChoose: (i: number) => void }) {
  return (
    <>
      <p className="text-lg leading-relaxed font-medium">{q.question}</p>
      <div className="mt-5 grid gap-3" role="radiogroup">
        {q.options.map((o, i) => {
          const chosen = a?.value === i;
          let cls = 'border-slate-300 hover:border-primary hover:bg-primary/5 dark:border-slate-700';
          if (revealed && i === q.answerIndex) cls = 'border-ok bg-green-50 dark:bg-green-950/30';
          else if (revealed && chosen) cls = 'border-bad bg-red-50 dark:bg-red-950/30';
          else if (chosen) cls = 'border-primary bg-primary/10 dark:bg-primary/20';
          return (
            <button key={i} role="radio" aria-checked={chosen} onClick={() => onChoose(i)} className={`flex min-h-[56px] items-center gap-3 rounded-xl border-2 px-4 py-3 text-left transition ${cls}`}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg font-semibold ${chosen ? 'bg-primary text-on-primary' : 'bg-slate-100 dark:bg-slate-800'}`}>{'ABCD'[i]}</span>
              <span className="flex-1">{o}</span>
              {revealed && i === q.answerIndex && <span className="text-ok">✓</span>}
              {revealed && chosen && i !== q.answerIndex && <span className="text-bad">✗</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}

function FillView({
  q,
  a,
  revealed,
  mode,
  onMode,
  hint,
  onHint,
  onChange,
  onSubmit,
}: {
  q: FillQuestion;
  a?: Ans;
  revealed: boolean;
  mode: 'type' | 'bank';
  onMode: (m: 'type' | 'bank') => void;
  hint: boolean;
  onHint: () => void;
  onChange: (v: string) => void;
  onSubmit: () => void;
}) {
  const bank = useMemo(() => shuffle([q.answers[0], ...q.distractors]), [q]);
  const value = a?.value == null ? '' : String(a.value);
  const [before, after] = q.sentence.split(BLANK);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (mode === 'type' && !revealed) inputRef.current?.focus();
  }, [mode, revealed]);
  return (
    <>
      <p className="text-lg leading-loose">
        {before}
        <span className={`mx-1 inline-block min-w-[100px] border-b-2 px-2 text-center font-semibold ${revealed ? (value && checkFill(q, value) ? 'border-ok text-ok' : 'border-bad text-bad') : 'border-primary text-primary'}`}>
          {value || ' '}
        </span>
        {after}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-xl border border-slate-300 p-1 dark:border-slate-700" role="radiogroup" aria-label="Cách trả lời">
          {(['type', 'bank'] as const).map((m) => (
            <button key={m} role="radio" aria-checked={mode === m} onClick={() => onMode(m)} className={`min-h-[40px] rounded-lg px-3 ${mode === m ? 'bg-primary text-on-primary' : ''}`}>
              {m === 'type' ? '⌨️ Tự gõ' : '🧩 Ngân hàng từ'}
            </button>
          ))}
        </div>
        {!revealed && (
          <Button size="sm" variant="ghost" onClick={onHint} disabled={hint}>
            💡 Gợi ý
          </Button>
        )}
      </div>
      {hint && !revealed && (
        <p className="mt-3 text-amber-700 dark:text-amber-300">
          Chữ cái đầu: <b>{q.answers[0].charAt(0).toUpperCase()}</b>
          {q.hint ? ` · ${q.hint}` : ''}
        </p>
      )}
      <div className="mt-4">
        {mode === 'type' ? (
          <input
            ref={inputRef}
            className="input text-lg"
            placeholder="Nhập đáp án…"
            value={value}
            disabled={revealed}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                onSubmit();
              }
            }}
            aria-label="Đáp án"
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            {bank.map((w) => (
              <button
                key={w}
                disabled={revealed}
                onClick={() => onChange(w)}
                className={`min-h-[48px] rounded-xl border-2 px-4 font-medium transition ${value === w ? 'border-primary bg-primary text-on-primary' : 'border-slate-300 bg-white hover:border-primary dark:border-slate-700 dark:bg-slate-800'}`}
              >
                {w}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
