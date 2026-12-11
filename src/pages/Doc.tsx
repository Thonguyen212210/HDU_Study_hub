import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Button, Card, Choice, EmptyState, ErrorBox, Highlight, Notice, ProgressBar, Skeleton, Spinner, MasteryBadge } from '../components/ui';
import { DocStatus, FileBadge } from '../components/docs';
import { useStore, rememberDefaults, saveSet, isDocUsable } from '../lib/store';
import { navigate, useRoute } from '../lib/router';
import { analyzeDoc } from '../lib/ingest';
import { docSections } from '../lib/sections';
import { generateQuestions } from '../lib/questions';
import { classifyAiError } from '../lib/ai';
import { summarize, loadSummary, retryDetailedSection, scopeKey, type Scope, type SummaryResult } from '../lib/summarize';
import { answerFacts, mastery, suggestedLevel } from '../lib/stats';
import { LEVEL_LABEL, formatDate, formatSize, uid } from '../lib/utils';
import type { DetailedSummary, DocRecord, LevelChoice, OutlineSummary, ShortSummary, SummaryType } from '../lib/types';

type Tab = 'summary' | 'mcq' | 'fill' | 'sets';
const TABS: { key: Tab; label: string }[] = [
  { key: 'summary', label: 'Tóm tắt' },
  { key: 'mcq', label: 'Trắc nghiệm' },
  { key: 'fill', label: 'Điền khuyết' },
  { key: 'sets', label: 'Bộ câu hỏi đã tạo' },
];

export function DocPage({ id }: { id?: string }) {
  const doc = useStore((s) => s.docs.find((d) => d.id === id));
  const route = useRoute();
  const tab = (route.query.get('tab') as Tab) || 'summary';
  const presetSection = route.query.get('section') ?? undefined;

  if (!doc) {
    return (
      <EmptyState
        icon="🔍"
        title="Không tìm thấy tài liệu"
        text="Tài liệu có thể đã bị xóa hoặc đang được thêm."
        action={
          <Button variant="primary" onClick={() => navigate('/library')}>
            Về Thư viện
          </Button>
        }
      />
    );
  }

  const setTab = (t: Tab) => navigate(`/doc/${doc.id}?tab=${t}`);

  return (
    <div>
      <a href="#/library" className="mb-2 inline-flex min-h-[44px] items-center text-slate-500 hover:text-slate-950 dark:hover:text-white">
        ← Thư viện
      </a>
      <DocHeader doc={doc} />

      {doc.status === 'reading' ? (
        <Card className="mt-6 p-6">
          <Skeleton label="Đang đọc tài liệu…" lines={5} />
        </Card>
      ) : doc.status === 'error' ? (
        <div className="mt-6">
          <ErrorBox message={doc.errorMessage || 'Không đọc được tệp này.'} />
          <div className="mt-3">
            <Button variant="primary" onClick={() => navigate('/upload')}>
              Tải lại tệp
            </Button>
          </div>
        </div>
      ) : !isDocUsable(doc) ? (
        <div className="mt-6">
          <Notice tone="warn">Tài liệu chưa được đọc xong trước khi tải lại trang. Hãy tải lại tệp để tiếp tục.</Notice>
          <div className="mt-3">
            <Button variant="primary" onClick={() => navigate('/upload')}>
              Tải lại tệp
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0">
            <div className="flex gap-1 overflow-x-auto rounded-xl border border-slate-300 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-900" role="tablist">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={`min-h-[44px] flex-1 shrink-0 rounded-lg px-4 font-medium whitespace-nowrap transition-colors duration-150 ${
                    tab === t.key ? 'bg-white text-slate-950 shadow-[0_0_0_1px_#d8d8d8] dark:bg-slate-800 dark:text-white dark:shadow-none' : 'text-slate-500 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div key={tab} className="fade-in mt-5">
              {tab === 'summary' && <SummaryTab doc={doc} onMakeQuestions={(sid) => navigate(`/doc/${doc.id}?tab=mcq${sid ? `&section=${sid}` : ''}`)} />}
              {tab === 'mcq' && <GenerateTab key={`mcq-${presetSection}`} doc={doc} type="mcq" presetSection={presetSection} />}
              {tab === 'fill' && <GenerateTab key={`fill-${presetSection}`} doc={doc} type="fill_blank" presetSection={presetSection} />}
              {tab === 'sets' && <SetsTab doc={doc} />}
            </div>
          </div>
          <DocAside doc={doc} />
        </div>
      )}
    </div>
  );
}

function Keywords({ words }: { words: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {words.map((k) => (
        <span key={k} className="rounded-md bg-[#ffae13]/20 px-2 py-0.5 text-sm text-slate-950 dark:text-white">
          {k}
        </span>
      ))}
    </div>
  );
}

function DocHeader({ doc }: { doc: DocRecord }) {
  return (
    <header>
      <div className="flex items-start gap-4">
        <FileBadge ext={doc.ext} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold md:text-3xl">{doc.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <Badge tone="blue">{doc.subject}</Badge>
            <DocStatus doc={doc} />
            <span>
              {doc.name} · {formatSize(doc.size)} · {formatDate(doc.createdAt)}
              {doc.pageCount ? ` · ${doc.pageCount} trang` : ''}
            </span>
          </div>
        </div>
      </div>
      {/* Màn hình hẹp: hiện tóm tắt + từ khóa ngay dưới tiêu đề (màn rộng nằm ở cột phải) */}
      {(doc.analysis?.summary || !!doc.analysis?.keywords.length) && (
        <div className="mt-4 space-y-3 xl:hidden">
          {doc.analysis?.summary && <p className="leading-relaxed">{doc.analysis.summary}</p>}
          {!!doc.analysis?.keywords.length && <Keywords words={doc.analysis.keywords} />}
        </div>
      )}
      {doc.warnings.length > 0 && (
        <div className="mt-4 space-y-2">
          {doc.warnings.map((w) => (
            <Notice key={w} tone="warn">
              {w}
            </Notice>
          ))}
        </div>
      )}
      {(doc.status === 'analysis_failed' || (doc.status === 'needs_retry' && isDocUsable(doc))) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn/40 bg-amber-50 px-4 py-3 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <span>
            {doc.status === 'needs_retry' ? 'Phân tích AI bị gián đoạn.' : `Chưa phân tích AI. ${doc.analysisError ?? ''}`} Bạn vẫn có thể tóm tắt và tạo câu hỏi.
          </span>
          <Button size="sm" variant="secondary" onClick={() => analyzeDoc(doc.id)}>
            Phân tích lại
          </Button>
        </div>
      )}
    </header>
  );
}

/** Cột phải: thông tin tài liệu, các phần và mức thành thạo từng phần. */
function DocAside({ doc }: { doc: DocRecord }) {
  const attempts = useStore((s) => s.attempts);
  const facts = useMemo(() => answerFacts(attempts), [attempts]);
  const pct = mastery(facts, doc.id);
  const sections = docSections(doc);
  return (
    <aside className="stagger hidden space-y-4 xl:block">
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <div className="eyebrow">Mức thành thạo</div>
          <MasteryBadge pct={pct} />
        </div>
        {doc.analysis?.summary && <p className="mt-4 text-[0.95rem] leading-relaxed">{doc.analysis.summary}</p>}
        {!!doc.analysis?.keywords.length && (
          <div className="mt-4">
            <Keywords words={doc.analysis.keywords} />
          </div>
        )}
      </Card>
      {sections.length > 0 && (
        <Card className="overflow-hidden">
          <div className="eyebrow px-5 pt-5 pb-2">Các phần ({sections.length})</div>
          <ul className="max-h-[420px] overflow-auto">
            {sections.map((s) => {
              const p = mastery(facts, doc.id, s.id);
              const bar = p == null ? 'bg-slate-300 dark:bg-slate-700' : p < 50 ? 'bg-bad' : p < 80 ? 'bg-warn' : 'bg-ok';
              return (
                <li key={s.id} className="border-t border-slate-200 first:border-t-0 dark:border-slate-800">
                  <a href={`#/doc/${doc.id}?tab=mcq&section=${s.id}`} className="block min-h-[44px] px-5 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[0.95rem] text-slate-950 dark:text-white">{s.title}</span>
                      <span className="shrink-0 text-xs text-slate-400 tabular-nums">{p == null ? '–' : `${p}%`}</span>
                    </div>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div className={`h-full ${bar}`} style={{ width: `${p ?? 0}%` }} />
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </aside>
  );
}

// ---------- Chọn phạm vi ----------
function ScopePicker({ doc, value, onChange }: { doc: DocRecord; value: Scope; onChange: (s: Scope) => void }) {
  const sections = docSections(doc);
  const attempts = useStore((s) => s.attempts);
  const facts = useMemo(() => answerFacts(attempts), [attempts]);
  const [open, setOpen] = useState(value !== 'all');
  if (sections.length <= 1) return null;
  const chosen = value === 'all' ? [] : value;
  return (
    <div>
      <div className="mb-2 font-medium">Phạm vi</div>
      <div className="flex flex-wrap gap-2">
        <Choice
          options={[
            { value: 'all', label: 'Toàn bộ tài liệu' },
            { value: 'pick', label: `Chọn phần${chosen.length ? ` (${chosen.length})` : ''}` },
          ]}
          value={value === 'all' ? 'all' : 'pick'}
          onChange={(v) => {
            if (v === 'all') {
              onChange('all');
              setOpen(false);
            } else {
              setOpen(true);
              onChange(chosen.length ? chosen : [sections[0].id]);
            }
          }}
        />
      </div>
      {open && value !== 'all' && (
        <div className="mt-3 grid max-h-72 gap-1 overflow-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2 dark:border-slate-700">
          {sections.map((s) => {
            const checked = chosen.includes(s.id);
            return (
              <label key={s.id} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-primary"
                  checked={checked}
                  onChange={() => {
                    const next = checked ? chosen.filter((x) => x !== s.id) : [...chosen, s.id];
                    onChange(next.length ? next : 'all');
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{s.title}</span>
                  <span className="text-sm text-slate-500">{s.locator}</span>
                </span>
                {mastery(facts, doc.id, s.id) != null && <MasteryBadge pct={mastery(facts, doc.id, s.id)} />}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------- Tóm tắt ----------
interface SumState {
  status: 'idle' | 'loading' | 'ok' | 'error';
  data?: SummaryResult;
  error?: string;
  msg?: string;
}

function SummaryTab({ doc, onMakeQuestions }: { doc: DocRecord; onMakeQuestions: (sectionId?: string) => void }) {
  const defaults = useStore((s) => s.settings.defaults);
  const [type, setType] = useState<SummaryType>(defaults.summaryType);
  const [scope, setScope] = useState<Scope>('all');
  const [states, setStates] = useState<Record<string, SumState>>({});
  const ctrls = useRef<Record<string, AbortController>>({});
  const key = `${type}|${scopeKey(scope)}`;
  const cur = states[key] ?? { status: 'idle' };

  useEffect(() => () => Object.values(ctrls.current).forEach((c) => c.abort()), []);

  const setS = (k: string, s: SumState) => setStates((prev) => ({ ...prev, [k]: s }));

  const run = async (force = false) => {
    const k = key;
    const t = type;
    const sc = scope;
    if (!force) {
      const cached = await loadSummary(doc.id, t, sc);
      if (cached) {
        setS(k, { status: 'ok', data: cached });
        return;
      }
    }
    ctrls.current[k]?.abort();
    const ctrl = new AbortController();
    ctrls.current[k] = ctrl;
    setS(k, { status: 'loading', msg: 'Đang tạo bản tóm tắt...' });
    try {
      const data = await summarize({
        doc,
        type: t,
        scope: sc,
        signal: ctrl.signal,
        onStatus: (m) => setStates((p) => ({ ...p, [k]: { ...p[k], msg: m } })),
        onPartial: (r) => setStates((p) => ({ ...p, [k]: { ...p[k], status: 'loading', data: r } })),
      });
      if (!ctrl.signal.aborted) setS(k, { status: 'ok', data });
    } catch (err) {
      const info = classifyAiError(err);
      if (info.kind === 'aborted') return;
      setS(k, { status: 'error', error: info.userMessage });
    }
  };

  useEffect(() => {
    if (!states[key]) run();
    rememberDefaults({ summaryType: type });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const retrySection = async (sid: string) => {
    const data = cur.data as DetailedSummary;
    setS(key, { ...cur, data: { sections: data.sections.map((s) => (s.id === sid ? { ...s, failed: false, error: undefined, bullets: [] } : s)) } });
    try {
      const next = await retryDetailedSection(doc, scope, data, sid);
      setS(key, { status: 'ok', data: next });
    } catch (err) {
      const info = classifyAiError(err);
      setS(key, { status: 'ok', data: { sections: data.sections.map((s) => (s.id === sid ? { ...s, failed: true, error: info.userMessage } : s)) } });
    }
  };

  return (
    <div className="space-y-5">
      <Card className="space-y-5 p-5">
        <Choice
          label="Kiểu tóm tắt"
          options={[
            { value: 'short', label: 'Ngắn gọn (5–7 ý)' },
            { value: 'detailed', label: 'Chi tiết theo từng phần' },
            { value: 'outline', label: 'Dàn ý nhiều cấp' },
          ]}
          value={type}
          onChange={setType}
        />
        <ScopePicker doc={doc} value={scope} onChange={setScope} />
      </Card>

      {cur.status === 'loading' && !cur.data && (
        <Card className="p-6">
          <Skeleton label={cur.msg || 'Đang tạo bản tóm tắt...'} lines={6} />
        </Card>
      )}
      {cur.status === 'error' && <ErrorBox message={cur.error!} onRetry={() => run(true)} />}

      {cur.data && (
        <Card className="p-5 md:p-6">
          {cur.status === 'loading' && (
            <div className="mb-4 flex items-center gap-2 text-primary">
              <Spinner small /> {cur.msg}
            </div>
          )}
          {type === 'short' && <ShortView data={cur.data as ShortSummary} />}
          {type === 'detailed' && <DetailedView data={cur.data as DetailedSummary} onRetry={retrySection} onMake={onMakeQuestions} loading={cur.status === 'loading'} />}
          {type === 'outline' && <OutlineView data={cur.data as OutlineSummary} />}
          {cur.status === 'ok' && (
            <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <Button variant="primary" onClick={() => onMakeQuestions(scope === 'all' ? undefined : scope[0])}>
                Tạo câu hỏi từ phần này
              </Button>
              <Button variant="ghost" onClick={() => run(true)}>
                ↻ Tạo lại
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function Locator({ text }: { text: string }) {
  if (!text) return null;
  return <span className="ml-2 inline-block rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">📍 {text}</span>;
}

function ShortView({ data }: { data: ShortSummary }) {
  return (
    <ol className="space-y-3">
      {data.points.map((p, i) => (
        <li key={i} className="flex gap-3 leading-relaxed">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-slate-300 font-mono text-sm font-semibold text-slate-950 dark:border-slate-700 dark:text-white">{i + 1}</span>
          <div>
            <Highlight text={p.text} keywords={p.keywords} />
            <Locator text={p.locator} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function DetailedView({ data, onRetry, onMake, loading }: { data: DetailedSummary; onRetry: (id: string) => void; onMake: (id: string) => void; loading: boolean }) {
  return (
    <div className="space-y-6">
      {data.sections.map((s) => (
        <section key={s.id} className="border-l-4 border-primary/30 pl-4">
          <h3 className="text-lg font-semibold">
            {s.title} <Locator text={s.locator} />
          </h3>
          {s.failed ? (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-amber-700 dark:text-amber-300">
              <span>{s.error && s.error !== 'Phần này chưa tóm tắt được – Thử lại' ? `Phần này chưa tóm tắt được. ${s.error}` : 'Phần này chưa tóm tắt được.'}</span>
              <Button size="sm" variant="secondary" onClick={() => onRetry(s.id)}>
                Thử lại
              </Button>
            </div>
          ) : s.bullets.length === 0 ? (
            loading ? (
              <div className="mt-2">
                <Skeleton lines={2} />
              </div>
            ) : null
          ) : (
            <>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed">
                {s.bullets.map((b, i) => (
                  <li key={i}>
                    <Highlight text={b} keywords={s.keywords} />
                  </li>
                ))}
              </ul>
              <Button size="sm" variant="ghost" className="mt-2 text-primary" onClick={() => onMake(s.id)}>
                ➜ Tạo câu hỏi từ phần này
              </Button>
            </>
          )}
        </section>
      ))}
    </div>
  );
}

function OutlineView({ data }: { data: OutlineSummary }) {
  return (
    <ul className="space-y-1.5">
      {data.items.map((it, i) => (
        <li
          key={i}
          className={it.level === 1 ? 'mt-4 text-lg font-semibold first:mt-0' : it.level === 2 ? 'ml-5 list-disc' : 'ml-10 list-[circle] text-slate-600 dark:text-slate-300'}
          style={{ display: it.level === 1 ? 'block' : 'list-item' }}
        >
          {it.text}
          {it.level < 3 && <Locator text={it.locator} />}
        </li>
      ))}
    </ul>
  );
}

// ---------- Tạo câu hỏi ----------
const COUNTS = [5, 10, 15, 20, 30];
export const LEVEL_OPTIONS: { value: LevelChoice; label: string }[] = [
  { value: 'nhan_biet', label: 'Nhận biết' },
  { value: 'thong_hieu', label: 'Thông hiểu' },
  { value: 'van_dung', label: 'Vận dụng' },
  { value: 'van_dung_cao', label: 'Vận dụng cao' },
  { value: 'tron', label: 'Trộn' },
];

function GenerateTab({ doc, type, presetSection }: { doc: DocRecord; type: 'mcq' | 'fill_blank'; presetSection?: string }) {
  const state = useStore((s) => s);
  const defaults = state.settings.defaults;
  const [scope, setScope] = useState<Scope>(presetSection && docSections(doc).some((s) => s.id === presetSection) ? [presetSection] : 'all');
  const [count, setCount] = useState(defaults.count);
  const [level, setLevel] = useState<LevelChoice>(defaults.level);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, msg: '' });
  const [error, setError] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  const suggestion = suggestedLevel(state, doc.id);
  const label = type === 'mcq' ? 'trắc nghiệm' : 'điền khuyết';

  useEffect(() => () => ctrl.current?.abort(), []);

  const generate = async () => {
    setError('');
    setBusy(true);
    setProgress({ done: 0, total: count, msg: 'Đang tạo câu hỏi…' });
    rememberDefaults({ count, level });
    ctrl.current = new AbortController();
    try {
      const res = await generateQuestions({
        docs: [{ doc, sectionIds: scope, count }],
        type,
        level,
        signal: ctrl.current.signal,
        onProgress: (done, total, msg) => setProgress({ done, total, msg: msg ?? 'Đang tạo câu hỏi…' }),
      });
      const set = {
        id: uid('set'),
        title: `${type === 'mcq' ? 'Trắc nghiệm' : 'Điền khuyết'} · ${doc.title}`,
        kind: type,
        docIds: [doc.id],
        questions: res.questions,
        createdAt: Date.now(),
        level,
        notice: [res.notice, res.partialError ? `Một phần chưa tạo được: ${res.partialError}` : ''].filter(Boolean).join(' '),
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
    <Card className="overflow-hidden">
      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        {docSections(doc).length > 1 && (
          <div className="p-5 md:p-6">
            <ScopePicker doc={doc} value={scope} onChange={setScope} />
          </div>
        )}
        <div className="space-y-6 p-5 md:p-6">
          <Choice label="Số câu" options={COUNTS.map((c) => ({ value: c, label: String(c) }))} value={count} onChange={setCount} />
          <div>
            <Choice label="Mức độ" options={LEVEL_OPTIONS} value={level} onChange={setLevel} />
            {suggestion && suggestion !== level && (
              <p className="mt-2 text-sm text-slate-500">
                💡 Kết quả gần đây cho thấy mức <b>{LEVEL_LABEL[suggestion]}</b> hợp với bạn.{' '}
                <button className="min-h-[44px] text-link hover:underline" onClick={() => setLevel(suggestion)}>
                  Chọn mức này
                </button>
              </p>
            )}
          </div>
        </div>
        {error && (
          <div className="p-5 md:p-6">
            <ErrorBox message={error} onRetry={generate} />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 p-5 md:px-6 dark:bg-slate-950/40">
          {busy ? (
            <div className="w-full space-y-3">
              <div className="flex items-center gap-2 text-slate-950 dark:text-white">
                <Spinner small /> {progress.msg}
              </div>
              <ProgressBar value={progress.total ? Math.max(5, (progress.done / progress.total) * 100) : 5} />
              <Button variant="ghost" onClick={() => ctrl.current?.abort()}>
                Hủy
              </Button>
            </div>
          ) : (
            <>
              <p className="max-w-sm flex-1 text-sm text-slate-500">
                Câu hỏi chỉ dựa trên tài liệu, câu nào cũng có đáp án, giải thích và nguồn. Bạn được xem trước, sửa hoặc tạo lại từng câu.
                {doc.status === 'analyzing' && ' AI đang phân tích tài liệu ở chế độ nền, bạn vẫn tạo câu hỏi được ngay.'}
              </p>
              <Button variant="primary" size="lg" onClick={generate} className="w-full sm:w-auto">
                Tạo {count} câu {label}
              </Button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

function SetsTab({ doc }: { doc: DocRecord }) {
  const sets = useStore((s) => s.sets.filter((x) => x.docIds.includes(doc.id)));
  const attempts = useStore((s) => s.attempts);
  if (!sets.length) {
    return (
      <EmptyState
        icon="📝"
        title="Chưa có bộ câu hỏi nào"
        text="Tạo bộ trắc nghiệm hoặc điền khuyết từ tài liệu này — chỉ mất một lần bấm."
        action={
          <Button variant="primary" onClick={() => navigate(`/doc/${doc.id}?tab=mcq`)}>
            Tạo câu trắc nghiệm
          </Button>
        }
      />
    );
  }
  return <SetList sets={sets} attempts={attempts} />;
}

export function SetList({ sets, attempts }: { sets: import('../lib/types').QuizSet[]; attempts: import('../lib/types').Attempt[] }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {sets.map((s) => {
        const last = attempts.find((a) => a.setId === s.id);
        return (
          <a key={s.id} href={`#/set/${s.id}`} className="card block p-4 transition hover:border-primary/40">
            <div className="font-semibold">{s.title}</div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <Badge tone={s.kind === 'mcq' ? 'blue' : s.kind === 'fill_blank' ? 'warn' : 'slate'}>{s.kind === 'mcq' ? 'Trắc nghiệm' : s.kind === 'fill_blank' ? 'Điền khuyết' : 'Đề kiểm tra'}</Badge>
              {s.questions.length} câu · {LEVEL_LABEL[s.level]} · {formatDate(s.createdAt)}
              {last && <Badge tone={last.score10 >= 8 ? 'ok' : last.score10 >= 5 ? 'warn' : 'bad'}>Lần gần nhất: {last.score10}/10</Badge>}
            </div>
          </a>
        );
      })}
    </div>
  );
}

