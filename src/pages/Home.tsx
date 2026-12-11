import { Button, Card, Stat, MasteryBadge, Badge } from '../components/ui';
import { DocStatus, EXT_ICON, startSample } from '../components/docs';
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

  return (
    <div className="space-y-8">
      <section>
        <div className="eyebrow mb-2">StudyMate AI · Trợ lý ôn tập</div>
        <h1 className="text-3xl font-semibold md:text-4xl">
          {greeting()}
          {profile.name ? `, ${profile.name}` : ''}! 👋
        </h1>
        <p className="mt-1 text-slate-500 dark:text-slate-400">Chỉ cần 10–20 phút mỗi ngày để nhớ bài lâu hơn.</p>
      </section>

      {/* Luồng 3 bước */}
      <Card className="overflow-hidden">
        <div className="sunset-stripe" />
        <div className="p-5 md:p-6">
        <ol className="grid gap-4 md:grid-cols-3">
          {[
            { n: 1, t: 'Tải tài liệu', d: 'PDF, Word, PowerPoint, Excel, ảnh hoặc dán văn bản' },
            { n: 2, t: 'Chọn cách ôn', d: 'Tóm tắt · Trắc nghiệm · Điền khuyết · Đề kiểm tra' },
            { n: 3, t: 'Làm bài & xem kết quả', d: 'Có đáp án, lời giải thích và nguồn trong tài liệu' },
          ].map((s) => (
            <li key={s.n} className="flex gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-slate-300 font-mono font-semibold text-slate-950 dark:border-slate-700 dark:text-white">{s.n}</span>
              <div>
                <div className="font-semibold">{s.t}</div>
                <div className="text-sm text-slate-500 dark:text-slate-400">{s.d}</div>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <UploadButton />
          <Button variant="secondary" size="lg" onClick={startSample}>
            ✨ Dùng thử với tài liệu mẫu
          </Button>
        </div>
        </div>
      </Card>

      {/* Hôm nay học gì */}
      <section>
        <h2 className="mb-3 text-xl font-semibold">Hôm nay học gì?</h2>
        <Card className="p-5">
          {pending.length > 0 ? (
            <ul className="space-y-2">
              {pending.slice(0, 4).map((it) => (
                <li key={it.id} className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{it.sectionTitle}</div>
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
            <p>🎉 Bạn đã hoàn thành kế hoạch hôm nay. Tuyệt vời!</p>
          ) : weak.length > 0 ? (
            <div>
              <p className="mb-3 text-slate-600 dark:text-slate-300">Gợi ý: ôn lại phần bạn còn yếu</p>
              <ul className="space-y-2">
                {weak.map((w) => (
                  <li key={w.doc.id + w.sectionId} className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-medium">{w.sectionTitle}</div>
                      <div className="text-sm text-slate-500">{w.doc.title}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <MasteryBadge pct={w.pct} />
                      <Button size="sm" variant="secondary" onClick={() => navigate(`/doc/${w.doc.id}?tab=mcq&section=${w.sectionId}`)}>
                        Ôn ngay
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : usable.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p>
                Làm 10 câu trắc nghiệm từ <b>{usable[0].title}</b> để bắt đầu.
              </p>
              <Button variant="secondary" onClick={() => navigate(`/doc/${usable[0].id}?tab=mcq`)}>
                Ôn ngay
              </Button>
            </div>
          ) : (
            <p className="text-slate-500">Tải tài liệu đầu tiên hoặc dùng thử tài liệu mẫu để bắt đầu ôn tập.</p>
          )}
          {!plan && usable.length > 0 && (
            <button className="mt-3 min-h-[44px] text-link hover:underline" onClick={() => navigate('/plan')}>
              → Lập lộ trình ôn tập theo ngày
            </button>
          )}
        </Card>
      </section>

      {/* Chỉ số nhanh */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Ngày học liên tiếp" value={`${streak(studyLog, attempts)} 🔥`} />
        <Stat label="Tổng thời gian ôn" value={`${minutes} phút`} />
        <Stat label="Bài đã làm" value={attempts.length} />
        <Stat label="Điểm trung bình" value={avgScore(attempts) ?? '–'} />
      </section>

      {/* Tài liệu gần đây */}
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
          <Card className="p-6 text-center text-slate-500">Chưa có tài liệu nào. Tài liệu bạn tải lên sẽ hiện ở đây.</Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {recent.map((d) => (
              <a key={d.id} href={`#/doc/${d.id}`} className="card flex min-h-[72px] items-center gap-3 p-4 transition hover:border-primary/40">
                <span className="text-3xl">{EXT_ICON[d.ext] ?? '📄'}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{d.title}</div>
                  <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                    <Badge>{d.subject}</Badge> {formatDate(d.createdAt)} <DocStatus doc={d} />
                  </div>
                </div>
                <MasteryBadge pct={mastery(facts, d.id)} />
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
