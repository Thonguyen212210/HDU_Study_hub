import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Button, Card, EmptyState, MasteryBadge, PageHeader, Stat } from '../components/ui';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { answerFacts, avgScore, mastery, streak, subjectMastery, totalStudySec, weakSpots } from '../lib/stats';
import { docSections } from '../lib/sections';
import { formatDate, formatDuration } from '../lib/utils';

function MasteryBar({ pct }: { pct: number | null }) {
  const color = pct == null ? 'bg-slate-300' : pct < 50 ? 'bg-bad' : pct < 80 ? 'bg-warn' : 'bg-ok';
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${pct ?? 0}%` }} />
    </div>
  );
}

export function ProgressPage() {
  const state = useStore((s) => s);
  const { attempts, studyLog, docs } = state;
  const [showTable, setShowTable] = useState(false);
  const facts = useMemo(() => answerFacts(attempts), [attempts]);
  const chartData = useMemo(
    () =>
      [...attempts]
        .reverse()
        .slice(-30)
        .map((a, i) => ({ n: i + 1, date: new Date(a.finishedAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }), score: a.score10, title: a.setTitle })),
    [attempts],
  );
  const dark = document.documentElement.classList.contains('dark');
  const axis = dark ? '#898989' : '#5a5a5a';
  const grid = dark ? '#2a2a2a' : '#e8e8e8';

  if (!attempts.length) {
    return (
      <div>
        <PageHeader title="Tiến độ" />
        <EmptyState
          icon="📈"
          title="Chưa có bài làm nào"
          text="Làm bài trắc nghiệm hoặc điền khuyết đầu tiên để theo dõi điểm số và mức thành thạo."
          action={
            <Button variant="primary" onClick={() => navigate('/review')}>
              Bắt đầu ôn tập
            </Button>
          }
        />
      </div>
    );
  }

  const weak = weakSpots(state, 10);
  const subjects = subjectMastery(state);

  return (
    <div className="space-y-8">
      <PageHeader title="Tiến độ" subtitle="Mức thành thạo tính từ tỷ lệ đúng của các lần làm gần nhất." />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Ngày học liên tiếp" value={`${streak(studyLog, attempts)} 🔥`} />
        <Stat label="Tổng thời gian ôn" value={formatDuration(totalStudySec(studyLog)).replace(/ \d+ giây$/, '')} />
        <Stat label="Bài đã làm" value={attempts.length} />
        <Stat label="Điểm trung bình" value={`${avgScore(attempts) ?? '–'}/10`} />
      </section>

      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Điểm theo thời gian</h2>
          <Button size="sm" variant="ghost" onClick={() => setShowTable(!showTable)}>
            {showTable ? 'Xem biểu đồ' : 'Xem dạng bảng'}
          </Button>
        </div>
        {showTable ? (
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-left">
              <thead className="text-sm text-slate-500">
                <tr>
                  <th className="py-2">Lần</th>
                  <th>Ngày</th>
                  <th>Bài</th>
                  <th className="text-right">Điểm</th>
                </tr>
              </thead>
              <tbody>
                {chartData.map((d) => (
                  <tr key={d.n} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2">{d.n}</td>
                    <td>{d.date}</td>
                    <td className="max-w-xs truncate">{d.title}</td>
                    <td className="text-right font-medium tabular-nums">{d.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-64" role="img" aria-label="Biểu đồ điểm các bài làm gần đây">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -20 }}>
                <CartesianGrid stroke={grid} vertical={false} />
                <XAxis dataKey="date" tick={{ fill: axis, fontSize: 13 }} tickLine={false} axisLine={{ stroke: grid }} />
                <YAxis domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} tick={{ fill: axis, fontSize: 13 }} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ stroke: axis, strokeDasharray: '4 4' }}
                  contentStyle={{ borderRadius: 8, border: `1px solid ${grid}`, background: dark ? '#141414' : '#fff', color: dark ? '#f5f5f5' : '#080808' }}
                  formatter={(v) => [`${v}/10`, 'Điểm']}
                  labelFormatter={(_l, p) => (p?.[0]?.payload ? `${p[0].payload.date} · ${p[0].payload.title}` : '')}
                />
                <Line type="monotone" dataKey="score" stroke={dark ? '#f5f5f5' : '#080808'} strokeWidth={2} dot={{ r: 4, fill: dark ? '#f5f5f5' : '#080808', stroke: dark ? '#141414' : '#fff', strokeWidth: 2 }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <section className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-1 text-lg font-semibold">Thành thạo theo môn</h2>
          <p className="mb-4 text-sm text-slate-500">🔴 dưới 50% · 🟡 50–79% · 🟢 từ 80%</p>
          <ul className="space-y-4">
            {subjects.map((s) => (
              <li key={s.subject}>
                <div className="mb-1 flex justify-between gap-2">
                  <span className="font-medium">{s.subject}</span>
                  <MasteryBadge pct={s.pct} />
                </div>
                <MasteryBar pct={s.pct} />
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 text-lg font-semibold">Cần ôn lại</h2>
          {weak.length ? (
            <ul className="space-y-2">
              {weak.map((w) => (
                <li key={w.doc.id + w.sectionId} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{w.sectionTitle}</div>
                    <div className="truncate text-sm text-slate-500">{w.doc.title}</div>
                  </div>
                  <MasteryBadge pct={w.pct} />
                  <Button size="sm" variant="ghost" className="text-primary" onClick={() => navigate(`/doc/${w.doc.id}?tab=mcq&section=${w.sectionId}`)}>
                    Ôn
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-500">🎉 Không có phần nào dưới 80%. Giữ vững phong độ!</p>
          )}
        </Card>
      </section>

      <Card className="p-5">
        <h2 className="mb-4 text-lg font-semibold">Thành thạo theo phần</h2>
        <div className="space-y-6">
          {docs
            .filter((d) => facts.some((f) => f.docId === d.id))
            .map((d) => (
              <div key={d.id}>
                <div className="mb-2 font-medium">{d.title}</div>
                <ul className="grid gap-3 md:grid-cols-2">
                  {docSections(d).map((s) => {
                    const pct = mastery(facts, d.id, s.id);
                    return (
                      <li key={s.id}>
                        <div className="mb-1 flex justify-between gap-2 text-sm">
                          <span className="truncate">{s.title}</span>
                          <span className="shrink-0 tabular-nums text-slate-500">{pct == null ? 'Chưa làm' : `${pct}%`}</span>
                        </div>
                        <MasteryBar pct={pct} />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="mb-4 text-lg font-semibold">Lịch sử bài làm</h2>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {attempts.slice(0, 50).map((a) => (
            <li key={a.id}>
              <a href={`#/result/${a.id}`} className="flex min-h-[56px] items-center gap-3 py-2 hover:text-primary">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{a.setTitle}</div>
                  <div className="text-sm text-slate-500">
                    {formatDate(a.finishedAt)} · {a.mode === 'test' ? 'Kiểm tra' : 'Luyện tập'} · {a.correct}/{a.total} câu đúng · {formatDuration(a.durationSec)}
                  </div>
                </div>
                <Badge tone={a.score10 >= 8 ? 'ok' : a.score10 >= 5 ? 'warn' : 'bad'}>{a.score10}/10</Badge>
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
