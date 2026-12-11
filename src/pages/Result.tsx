import { useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorBox, Spinner, Stat, ProgressBar } from '../components/ui';
import { useStore, getDoc, saveSet } from '../lib/store';
import { navigate } from '../lib/router';
import { explainMore, generateQuestions, correctAnswerText } from '../lib/questions';
import { classifyAiError } from '../lib/ai';
import { formatDuration, uid } from '../lib/utils';
import type { Attempt, Question } from '../lib/types';

function userAnswerText(q: Question, v: string | number | null) {
  if (v == null || v === '') return '(bỏ trống)';
  return q.type === 'mcq' ? `${'ABCD'[Number(v)]}. ${q.options[Number(v)]}` : String(v);
}

export function ResultPage({ id }: { id?: string }) {
  const attempt = useStore((s) => s.attempts.find((a) => a.id === id));
  const [filter, setFilter] = useState<'all' | 'wrong' | 'flagged'>('all');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  if (!attempt) {
    return (
      <EmptyState
        icon="🔍"
        title="Không tìm thấy kết quả"
        action={
          <Button variant="primary" onClick={() => navigate('/progress')}>
            Xem lịch sử
          </Button>
        }
      />
    );
  }

  const wrong = attempt.questions.filter((q) => !attempt.answers[q.id]?.correct);
  const flagged = attempt.questions.filter((q) => attempt.answers[q.id]?.flagged);
  const list = filter === 'wrong' ? wrong : filter === 'flagged' ? flagged : attempt.questions;
  const tone = attempt.score10 >= 8 ? 'ok' : attempt.score10 >= 5 ? 'warn' : 'bad';

  const reviewWrong = async () => {
    setBusy(true);
    setError('');
    try {
      const byDoc = new Map<string, Question[]>();
      wrong.forEach((q) => byDoc.set(q.docId, [...(byDoc.get(q.docId) ?? []), q]));
      const docs = [...byDoc.entries()].map(([docId, qs]) => ({ doc: getDoc(docId), qs })).filter((x) => x.doc);
      if (!docs.length) throw new Error('Tài liệu gốc đã bị xóa nên không tạo được bộ ôn lại.');
      const all: Question[] = [];
      let notice = '';
      const types = [...new Set(wrong.map((q) => q.type))];
      for (const type of types) {
        setMsg('Đang tạo câu hỏi…');
        const res = await generateQuestions({
          docs: docs
            .map(({ doc, qs }) => {
              const typed = qs.filter((q) => q.type === type);
              return { doc: doc!, sectionIds: [...new Set(typed.map((q) => q.sectionId).filter(Boolean) as string[])], count: Math.min(10, Math.max(3, typed.length * 2)) };
            })
            .filter((d) => d.count > 0 && d.sectionIds.length),
          type,
          level: 'tron',
          focus: `những kiến thức học sinh vừa làm sai: ${wrong.filter((q) => q.type === type).map((q) => q.topic || (q.type === 'mcq' ? q.question : q.sentence)).slice(0, 8).join('; ')}`,
          existing: attempt.questions,
          onProgress: (_d, _t, m) => m && setMsg(m),
        });
        all.push(...res.questions);
        if (res.notice) notice = res.notice;
      }
      const set = {
        id: uid('set'),
        title: `Ôn lại câu sai · ${attempt.setTitle.replace(/^.*?·\s*/, '')}`,
        kind: types.length > 1 ? ('mixed' as const) : types[0],
        docIds: docs.map((d) => d.doc!.id),
        questions: all,
        createdAt: Date.now(),
        level: 'tron' as const,
        notice,
      };
      await saveSet(set);
      navigate(`/set/${set.id}`);
    } catch (err) {
      const info = classifyAiError(err);
      setError(info.kind === 'other' && err instanceof Error && !('status' in err) ? err.message : info.userMessage);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="p-6 text-center md:p-8">
        <div className="text-sm text-slate-500">{attempt.setTitle}</div>
        <div className={`mt-2 text-6xl font-bold ${tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : 'text-bad'}`}>
          {attempt.score10}
          <span className="text-2xl text-slate-400">/10</span>
        </div>
        <p className="mt-2 text-lg">{attempt.score10 >= 8 ? 'Xuất sắc! 🎉' : attempt.score10 >= 5 ? 'Khá tốt, cố thêm chút nữa! 💪' : 'Đừng lo, ôn lại câu sai nhé! 📚'}</p>
        <div className="mx-auto mt-4 max-w-sm">
          <ProgressBar value={(attempt.correct / Math.max(1, attempt.total)) * 100} tone={tone} />
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3 text-left">
          <Stat label="Câu đúng" value={`${attempt.correct}/${attempt.total}`} />
          <Stat label="Thời gian" value={<span className="text-lg">{formatDuration(attempt.durationSec)}</span>} />
          <Stat label="Chế độ" value={<span className="text-lg">{attempt.mode === 'test' ? 'Kiểm tra' : 'Luyện tập'}</span>} />
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {wrong.length > 0 ? (
            <Button variant="primary" size="lg" onClick={reviewWrong} loading={busy}>
              {busy ? msg || 'Đang tạo câu hỏi…' : `↻ Ôn lại câu sai (${wrong.length})`}
            </Button>
          ) : (
            <Button variant="primary" size="lg" onClick={() => navigate('/')}>
              Về Trang chủ
            </Button>
          )}
          <Button variant="secondary" size="lg" onClick={() => navigate(`/set/${attempt.setId}`)}>
            Làm lại bộ này
          </Button>
        </div>
      </Card>
      {error && <ErrorBox message={error} onRetry={reviewWrong} />}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Xem lại từng câu</h2>
        <div className="flex gap-2">
          {(
            [
              ['all', `Tất cả (${attempt.total})`],
              ['wrong', `Câu sai (${wrong.length})`],
              ['flagged', `Đã đánh dấu (${flagged.length})`],
            ] as const
          ).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`min-h-[44px] rounded-xl border px-4 text-sm ${filter === k ? 'border-primary bg-primary text-on-primary' : 'border-slate-300 dark:border-slate-700'}`}>
              {l}
            </button>
          ))}
        </div>
      </div>

      <ol className="space-y-3">
        {list.map((q) => (
          <ReviewItem key={q.id} q={q} attempt={attempt} n={attempt.questions.indexOf(q) + 1} />
        ))}
      </ol>
    </div>
  );
}

function ReviewItem({ q, attempt, n }: { q: Question; attempt: Attempt; n: number }) {
  const ans = attempt.answers[q.id];
  const [more, setMore] = useState<{ explanation: string; sourceQuote: string; location: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const explain = async () => {
    const doc = getDoc(q.docId);
    if (!doc) return setErr('Tài liệu gốc đã bị xóa.');
    setLoading(true);
    setErr('');
    try {
      setMore(await explainMore(doc, q, userAnswerText(q, ans?.value ?? null)));
    } catch (e) {
      setErr(classifyAiError(e).userMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <li>
      <Card className={`border-l-4 p-4 md:p-5 ${ans?.correct ? 'border-l-ok' : 'border-l-bad'}`}>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={ans?.correct ? 'ok' : 'bad'}>
            Câu {n} · {ans?.correct ? 'Đúng' : 'Sai'}
          </Badge>
          {ans?.flagged && <Badge tone="warn">🚩 Đã đánh dấu</Badge>}
        </div>
        <p className="font-medium leading-relaxed">{q.type === 'mcq' ? q.question : q.sentence}</p>
        {q.type === 'mcq' && (
          <ul className="mt-2 space-y-1">
            {q.options.map((o, i) => (
              <li key={i} className={i === q.answerIndex ? 'font-medium text-ok' : ans?.value === i ? 'text-bad line-through' : 'text-slate-600 dark:text-slate-300'}>
                {'ABCD'[i]}. {o}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 space-y-1 text-sm">
          <p>
            Bạn trả lời: <b className={ans?.correct ? 'text-ok' : 'text-bad'}>{userAnswerText(q, ans?.value ?? null)}</b>
          </p>
          {!ans?.correct && (
            <p>
              Đáp án đúng: <b className="text-ok">{correctAnswerText(q)}</b>
            </p>
          )}
        </div>
        <p className="mt-3">💡 {q.explanation}</p>
        {q.sourceQuote && (
          <p className="mt-1 text-sm text-slate-500 italic">
            📍 “{q.sourceQuote}” — {q.location}
          </p>
        )}
        {more ? (
          <div className="mt-3 rounded-2xl border border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950">
            <p className="eyebrow">Giải thích thêm</p>
            <p className="mt-1 leading-relaxed whitespace-pre-line">{more.explanation}</p>
            {more.sourceQuote && (
              <p className="mt-2 text-sm text-slate-500 italic">
                📍 “{more.sourceQuote}” — {more.location}
              </p>
            )}
          </div>
        ) : (
          <Button size="sm" variant="ghost" className="mt-2 text-primary" onClick={explain} disabled={loading}>
            {loading ? (
              <>
                <Spinner small /> Đang giảng giải…
              </>
            ) : (
              '🧑‍🏫 Giải thích thêm'
            )}
          </Button>
        )}
        {err && (
          <div className="mt-2">
            <ErrorBox message={err} onRetry={explain} />
          </div>
        )}
      </Card>
    </li>
  );
}
