import { Button, Card, MasteryBadge, Badge } from '../components/ui';
import { DocStatus, FileBadge, startSample } from '../components/docs';
import { UploadButton } from './Upload';
import { useStore, isDocUsable } from '../lib/store';
import { answerFacts, avgScore, mastery, streak, totalStudySec, weakSpots } from '../lib/stats';
import { formatDate, todayKey } from '../lib/utils';
import { navigate } from '../lib/router';

const ACT_LABEL = { summary: 'Đọc tóm tắt', mcq: 'Làm trắc nghiệm', fill_blank: 'Điền khuyết' };
const ACT_TAB = { summary: 'summary', mcq: 'mcq', fill_blank: 'fill' };

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
}

const STEPS = [
  { n: 1, t: 'Tải tài liệu', d: 'PDF, Word, PowerPoint, Excel, ảnh hoặc dán văn bản' },
  { n: 2, t: 'Chọn cách ôn', d: 'Tóm tắt, trắc nghiệm, điền khuyết hoặc đề kiểm tra' },
  { n: 3, t: 'Làm bài & xem kết quả', d: 'Có đáp án, giải thích và nguồn trong tài liệu' },
];

export function HomePage() {
  const state = useStore((s) => s);
  const { profile, docs, attempts, plan, studyLog } = state;
  const today = todayKey();
  const todayItems = plan?.days.find((d) => d.date === today)?.items ?? [];
  const pending = todayItems.filter((i) => !i.done);
  const weak = weakSpots(state, 3);
  const recent = docs.slice(0, 4);
  const facts = answerFacts(attempts);
  const usable = docs.filter(isDocUsable);
  const minutes = Math.round(totalStudySec(studyLog) / 60);
  const days = streak(studyLog, attempts);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-2">StudyMate AI · Trợ lý ôn tập</div>
          <h1 className="text-3xl font-semibold md:text-4xl">
            {greeting()}
            {profile.name ? `, ${profile.name}` : ''}
          </h1>
          <p className="mt-2 text-slate-500 dark:text-slate-400">Chỉ cần 10–20 phút mỗi ngày để nhớ bài lâu hơn.</p>
        </div>
        {days > 0 && (
          <div className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">
            🔥 <b className="text-slate-950 dark:text-white">{days} ngày</b> học liên tiếp
          </div>
        )}
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Cột chính */}
        <div className="stagger min-w-0 space-y-6">
          <Card className="overflow-hidden">
            <div className="sunset-stripe" />
            <div className="p-6 md:p-8">
              <h2 className="max-w-xl text-2xl font-semibold md:text-[1.75rem] md:leading-tight">Ôn bài từ chính tài liệu của bạn, chỉ với vài lần bấm.</h2>
              <ol className="mt-6 grid gap-px overflow-hidden rounded-xl border border-slate-300 bg-slate-300 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-800">
                {STEPS.map((s) => (
                  <li key={s.n} className="bg-white p-4 dark:bg-slate-900">
                    <div className="font-mono text-sm text-slate-400">0{s.n}</div>
                    <div className="mt-1 font-semibold text-slate-950 dark:text-white">{s.t}</div>
                    <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{s.d}</div>
                  </li>
                ))}
              </ol>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <UploadButton />
                <Button variant="secondary" size="lg" onClick={startSample}>
                  Dùng thử với tài liệu mẫu
                </Button>
              </div>
            </div>
          </Card>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xl font-semibold">Tài liệu gần đây</h2>
              {docs.length > 0 && (
                <a href="#/library" className="flex min-h-[44px] items-center text-link hover:underline">
                  Xem tất cả →
                </a>
              )}
            </div>
            {recent.length === 0 ? (
              <Card className="p-8 text-center text-slate-500">Chưa có tài liệu nào. Tài liệu bạn tải lên sẽ hiện ở đây.</Card>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {recent.map((d) => (
                  <a key={d.id} href={`#/doc/${d.id}`} className="card flex min-h-[80px] items-center gap-4 p-4 transition-colors hover:border-slate-950 dark:hover:border-white">
                    <FileBadge ext={d.ext} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-950 dark:text-white">{d.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
                        <Badge tone="blue">{d.subject}</Badge>
                        <span>{formatDate(d.createdAt)}</span>
                        <DocStatus doc={d} />
                      </div>
                    </div>
                    <MasteryBadge pct={mastery(facts, d.id)} />
                  </a>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Cột phụ */}
        <aside className="stagger space-y-6">
          <Card className="p-5">
            <div className="eyebrow mb-1">Hôm nay</div>
            <h2 className="mb-4 text-xl font-semibold">Học gì bây giờ?</h2>
            {pending.length > 0 ? (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {pending.slice(0, 4).map((it) => (
                  <li key={it.id} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-950 dark:text-white">{it.sectionTitle}</div>
                      <div className="text-sm text-slate-500">
                        {ACT_LABEL[it.activity]} · {it.minutes} phút
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => navigate(`/doc/${it.docId}?tab=${ACT_TAB[it.activity]}${it.sectionId ? `&section=${it.sectionId}` : ''}`)}>
                      Bắt đầu
                    </Button>
                  </li>
                ))}
              </ul>
            ) : todayItems.length > 0 ? (
              <p>🎉 Bạn đã hoàn thành kế hoạch hôm nay.</p>
            ) : weak.length > 0 ? (
              <>
                <p className="mb-2 text-sm text-slate-500">Ôn lại phần bạn còn yếu</p>
                <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                  {weak.map((w) => (
                    <li key={w.doc.id + w.sectionId} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-950 dark:text-white">{w.sectionTitle}</div>
                        <div className="mt-1">
                          <MasteryBadge pct={w.pct} />
                        </div>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => navigate(`/doc/${w.doc.id}?tab=mcq&section=${w.sectionId}`)}>
                        Ôn ngay
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            ) : usable.length > 0 ? (
              <div className="space-y-3">
                <p>
                  Làm 10 câu trắc nghiệm từ <b className="text-slate-950 dark:text-white">{usable[0].title}</b> để bắt đầu.
                </p>
                <Button variant="secondary" onClick={() => navigate(`/doc/${usable[0].id}?tab=mcq`)}>
                  Ôn ngay
                </Button>
              </div>
            ) : (
              <p className="text-slate-500">Tải tài liệu đầu tiên hoặc dùng thử tài liệu mẫu để bắt đầu.</p>
            )}
            {!plan && usable.length > 0 && (
              <button className="mt-3 min-h-[44px] text-link hover:underline" onClick={() => navigate('/plan')}>
                → Lập lộ trình ôn tập theo ngày
              </button>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-5">
              <h2 className="text-xl font-semibold">Tổng quan</h2>
              <a href="#/progress" className="flex min-h-[44px] items-center text-sm text-link hover:underline">
                Chi tiết →
              </a>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-px border-t border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-800">
              {[
                ['Ngày liên tiếp', days],
                ['Phút đã ôn', minutes],
                ['Bài đã làm', attempts.length],
                ['Điểm trung bình', avgScore(attempts) ?? '–'],
              ].map(([l, v]) => (
                <div key={String(l)} className="bg-white p-4 dark:bg-slate-900">
                  <dt className="text-sm text-slate-500">{l}</dt>
                  <dd className="mt-1 text-2xl font-semibold text-slate-950 tabular-nums dark:text-white">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </aside>
      </div>
    </div>
  );
}
