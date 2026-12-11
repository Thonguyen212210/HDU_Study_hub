import { useState } from 'react';
import { Badge, Button, Card, Choice, EmptyState, ErrorBox, PageHeader, ProgressBar, Spinner } from '../components/ui';
import { UploadButton } from './Upload';
import { useStore, setPlan, isDocUsable } from '../lib/store';
import { navigate } from '../lib/router';
import { buildLocalPlan, generatePlan, markPlanItem, type PlanInput } from '../lib/plan';
import { classifyAiError } from '../lib/ai';
import { todayKey } from '../lib/utils';

const ACT = { summary: '📖 Đọc tóm tắt', mcq: '✅ Trắc nghiệm', fill_blank: '✍️ Điền khuyết' };
const TAB = { summary: 'summary', mcq: 'mcq', fill_blank: 'fill' };

function dayLabel(date: string) {
  const today = todayKey();
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const w = dt.toLocaleDateString('vi-VN', { weekday: 'long' });
  const s = `${w}, ${d}/${m}`;
  if (date === today) return `Hôm nay · ${s}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function PlanPage() {
  const state = useStore((s) => s);
  const plan = state.plan;
  const docs = state.docs.filter(isDocUsable);
  const [goal, setGoal] = useState(state.profile.goal || 'Ôn thi cuối kỳ');
  const [examDate, setExamDate] = useState('');
  const [minutes, setMinutes] = useState(state.profile.minutesPerDay || 30);
  const [picked, setPicked] = useState<string[]>(docs.map((d) => d.id).slice(0, 3));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  const input = (): PlanInput => ({ goal, examDate: examDate || undefined, minutesPerDay: minutes, docIds: picked });

  const create = async (inp: PlanInput = input()) => {
    setBusy(true);
    setError('');
    try {
      await setPlan(await generatePlan(inp));
      setEditing(false);
    } catch (err) {
      setError(classifyAiError(err).userMessage);
    } finally {
      setBusy(false);
    }
  };

  if (!docs.length) {
    return (
      <div>
        <PageHeader title="Lộ trình ôn tập" />
        <EmptyState icon="🗓️" title="Chưa có tài liệu" text="Tải tài liệu lên để AI lập lộ trình ôn tập theo ngày cho bạn." action={<UploadButton size="md" />} />
      </div>
    );
  }

  if (plan && !editing) {
    const all = plan.days.flatMap((d) => d.items);
    const done = all.filter((i) => i.done).length;
    const today = todayKey();
    return (
      <div className="space-y-6">
        <PageHeader
          title="Lộ trình ôn tập"
          subtitle={`${plan.goal}${plan.examDate ? ` · thi ngày ${plan.examDate.split('-').reverse().join('/')}` : ''} · ${plan.minutesPerDay} phút/ngày`}
          action={
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => create({ goal: plan.goal, examDate: plan.examDate, minutesPerDay: plan.minutesPerDay, docIds: plan.docIds })} loading={busy}>
                ↻ Điều chỉnh theo kết quả
              </Button>
              <Button variant="ghost" onClick={() => setEditing(true)}>
                Lập lại
              </Button>
            </div>
          }
        />
        {error && <ErrorBox message={error} onRetry={() => create({ goal: plan.goal, examDate: plan.examDate, minutesPerDay: plan.minutesPerDay, docIds: plan.docIds })} />}
        <Card className="p-5">
          <div className="mb-2 flex justify-between">
            <span className="font-medium">Tiến độ lộ trình</span>
            <span>
              {done}/{all.length} hoạt động
            </span>
          </div>
          <ProgressBar value={(done / Math.max(1, all.length)) * 100} tone="ok" />
          <p className="mt-2 text-sm text-slate-500">Hoạt động tự đánh dấu hoàn thành khi bạn làm xong bài. Phần làm sai nhiều sẽ được thêm buổi ôn lại.</p>
        </Card>
        <div className="space-y-4">
          {plan.days.map((d) => {
            const past = d.date < today;
            return (
              <Card key={d.date} className={`p-5 ${d.date === today ? 'ring-2 ring-primary' : ''} ${past ? 'opacity-70' : ''}`}>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-semibold">{dayLabel(d.date)}</h3>
                  <Badge>{d.items.reduce((a, i) => a + i.minutes, 0)} phút</Badge>
                </div>
                <ul className="space-y-2">
                  {d.items.map((it) => (
                    <li key={it.id} className="flex flex-wrap items-center gap-3">
                      <input type="checkbox" className="h-6 w-6 accent-ok" checked={it.done} onChange={(e) => markPlanItem(d.date, it.id, e.target.checked)} aria-label="Đánh dấu hoàn thành" />
                      <div className={`min-w-0 flex-1 ${it.done ? 'text-slate-400 line-through' : ''}`}>
                        <div className="font-medium">{it.sectionTitle}</div>
                        <div className="text-sm text-slate-500">
                          {ACT[it.activity]} · {it.minutes} phút
                        </div>
                      </div>
                      {!it.done && (
                        <Button size="sm" variant="ghost" className="text-primary" onClick={() => navigate(`/doc/${it.docId}?tab=${TAB[it.activity]}${it.sectionId ? `&section=${it.sectionId}` : ''}`)}>
                          Bắt đầu →
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Lộ trình ôn tập" subtitle="AI lập kế hoạch theo ngày, ưu tiên phần bạn còn yếu và ôn lặp lại ngắt quãng." />
      <Card className="space-y-6 p-5 md:p-6">
        <Choice
          label="Mục tiêu"
          options={['Ôn thi giữa kỳ', 'Ôn thi cuối kỳ', 'Thi tốt nghiệp', 'Học đều mỗi ngày'].map((g) => ({ value: g, label: g }))}
          value={goal}
          onChange={setGoal}
        />
        <label className="block max-w-xs">
          <span className="mb-2 block font-medium">Ngày thi (không bắt buộc)</span>
          <input type="date" className="input" min={todayKey()} value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </label>
        <Choice label="Thời gian học mỗi ngày" options={[15, 30, 45, 60, 90].map((m) => ({ value: m, label: `${m} phút` }))} value={minutes} onChange={setMinutes} />
        <div>
          <div className="mb-2 font-medium">Tài liệu cần ôn</div>
          <div className="grid gap-1 sm:grid-cols-2">
            {docs.map((d) => (
              <label key={d.id} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-50 dark:hover:bg-slate-800">
                <input type="checkbox" className="h-5 w-5 accent-primary" checked={picked.includes(d.id)} onChange={() => setPicked((p) => (p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id]))} />
                <span className="truncate">{d.title}</span>
              </label>
            ))}
          </div>
        </div>
        {error && (
          <div className="space-y-2">
            <ErrorBox message={error} onRetry={() => create()} />
            <Button
              variant="secondary"
              onClick={async () => {
                await setPlan(buildLocalPlan(input()));
                setEditing(false);
              }}
            >
              Lập lộ trình nhanh (không dùng AI)
            </Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="lg" onClick={() => create()} disabled={!picked.length || busy}>
            {busy ? (
              <>
                <Spinner small /> Đang lập lộ trình…
              </>
            ) : (
              '🗓️ Lập lộ trình'
            )}
          </Button>
          {plan && (
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Hủy
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
