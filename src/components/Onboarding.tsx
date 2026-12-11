import { useState } from 'react';
import { Button, Choice } from './ui';
import { setProfile } from '../lib/store';

const GRADES = ['THCS', 'THPT', 'Cao đẳng', 'Đại học', 'Khác'];
const GOALS = ['Ôn thi giữa kỳ', 'Ôn thi cuối kỳ', 'Thi tốt nghiệp', 'Học đều mỗi ngày'];

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [grade, setGrade] = useState('');
  const [goal, setGoal] = useState('');
  const [minutes, setMinutes] = useState(30);

  const finish = (skip = false) =>
    setProfile(skip ? { onboarded: true } : { name: name.trim(), grade, goal, minutesPerDay: minutes, onboarded: true });

  return (
    <div className="fade-in fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4 backdrop-blur-[2px]">
      <div className="card pop-in w-full max-w-lg p-6 md:p-8" role="dialog" aria-modal="true" aria-label="Chào mừng">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex gap-1.5" aria-label={`Bước ${step + 1}/3`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className={`h-2 w-8 rounded-full ${i <= step ? 'bg-primary' : 'bg-slate-200 dark:bg-slate-700'}`} />
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={() => finish(true)}>
            Bỏ qua
          </Button>
        </div>

        {step === 0 && (
          <div key="s0" className="fade-in">
            <h2 className="text-2xl font-bold">Chào bạn! 👋</h2>
            <p className="mt-2 text-slate-500">StudyMate AI giúp bạn ôn tập từ chính tài liệu học. Bạn tên là gì?</p>
            <input className="input mt-5" placeholder="Tên của bạn" value={name} onChange={(e) => setName(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && setStep(1)} />
          </div>
        )}
        {step === 1 && (
          <div key="s1" className="fade-in space-y-5">
            <h2 className="text-2xl font-bold">Bạn đang học ở cấp nào?</h2>
            <Choice options={GRADES.map((g) => ({ value: g, label: g }))} value={grade} onChange={setGrade} />
            <Choice label="Mục tiêu của bạn" options={GOALS.map((g) => ({ value: g, label: g }))} value={goal} onChange={setGoal} />
          </div>
        )}
        {step === 2 && (
          <div key="s2" className="fade-in space-y-5">
            <h2 className="text-2xl font-bold">Mỗi ngày bạn học được bao lâu?</h2>
            <Choice
              options={[15, 30, 45, 60].map((m) => ({ value: m, label: `${m} phút` }))}
              value={minutes}
              onChange={setMinutes}
            />
            <p className="text-slate-500">Mỗi phiên ôn chỉ 10–20 phút. Bạn có thể đổi lại trong Cài đặt.</p>
          </div>
        )}

        <div className="mt-8 flex justify-between gap-2">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep(step - 1)}>
              ← Quay lại
            </Button>
          ) : (
            <span />
          )}
          {step < 2 ? (
            <Button variant="primary" onClick={() => setStep(step + 1)}>
              Tiếp tục
            </Button>
          ) : (
            <Button variant="primary" onClick={() => finish()}>
              Bắt đầu học
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
