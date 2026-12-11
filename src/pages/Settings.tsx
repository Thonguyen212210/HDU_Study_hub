import { useRef, useState } from 'react';
import { Button, Card, Choice, Modal, Notice, PageHeader, copyText, showToast } from '../components/ui';
import { LogPanel } from './Upload';
import { LEVEL_OPTIONS } from './Doc';
import { useStore, setProfile, setSettings, rememberDefaults, initStore } from '../lib/store';
import { exportAll, importAll, dbClear } from '../lib/storage';
import { runDiagnostics, diagnosticSteps, formatDiagnostics, type DiagStep } from '../lib/diagnostics';
import { hasAiConfig, MODEL } from '../lib/ai';
import { errorText } from '../lib/log';

export function SettingsPage() {
  const profile = useStore((s) => s.profile);
  const settings = useStore((s) => s.settings);
  const [name, setName] = useState(profile.name);
  const fileRef = useRef<HTMLInputElement>(null);
  const [steps, setSteps] = useState<DiagStep[]>(diagnosticSteps());
  const [diagRunning, setDiagRunning] = useState(false);
  const [diagDone, setDiagDone] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingImport, setPendingImport] = useState<string | null>(null);

  const doExport = async () => {
    try {
      const json = await exportAll();
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `studymate-sao-luu-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      showToast('Đã xuất dữ liệu.', 'ok');
    } catch (err) {
      showToast(`Không xuất được dữ liệu: ${errorText(err)}`, 'bad');
    }
  };

  const doImport = async (json: string) => {
    try {
      await importAll(json);
      await initStore();
      showToast('Đã khôi phục dữ liệu.', 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không đọc được tệp sao lưu.', 'bad');
    }
    setPendingImport(null);
  };

  const runDiag = async () => {
    setDiagRunning(true);
    setDiagDone(false);
    await runDiagnostics(setSteps);
    setDiagRunning(false);
    setDiagDone(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Cài đặt" />

      <Card className="space-y-5 p-5 md:p-6">
        <h2 className="text-lg font-semibold">Hồ sơ học tập</h2>
        <label className="block max-w-md">
          <span className="mb-2 block font-medium">Tên</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setProfile({ name: name.trim() })} />
        </label>
        <Choice label="Cấp học" options={['THCS', 'THPT', 'Cao đẳng', 'Đại học', 'Khác'].map((g) => ({ value: g, label: g }))} value={profile.grade} onChange={(grade) => setProfile({ grade })} />
        <Choice label="Mục tiêu" options={['Ôn thi giữa kỳ', 'Ôn thi cuối kỳ', 'Thi tốt nghiệp', 'Học đều mỗi ngày'].map((g) => ({ value: g, label: g }))} value={profile.goal} onChange={(goal) => setProfile({ goal })} />
        <Choice label="Thời gian học mỗi ngày" options={[15, 30, 45, 60, 90].map((m) => ({ value: m, label: `${m} phút` }))} value={profile.minutesPerDay} onChange={(minutesPerDay) => setProfile({ minutesPerDay })} />
      </Card>

      <Card className="space-y-5 p-5 md:p-6">
        <h2 className="text-lg font-semibold">Giao diện & lựa chọn mặc định</h2>
        <Choice
          label="Chế độ hiển thị"
          options={[
            { value: 'light', label: '☀️ Sáng' },
            { value: 'dark', label: '🌙 Tối' },
            { value: 'system', label: '💻 Theo máy' },
          ]}
          value={settings.theme}
          onChange={(theme) => setSettings({ theme })}
        />
        <Choice label="Số câu mặc định" options={[5, 10, 15, 20, 30].map((c) => ({ value: c, label: `${c} câu` }))} value={settings.defaults.count} onChange={(count) => rememberDefaults({ count })} />
        <Choice label="Mức độ mặc định" options={LEVEL_OPTIONS} value={settings.defaults.level} onChange={(level) => rememberDefaults({ level })} />
        <Choice
          label="Kiểu tóm tắt mặc định"
          options={[
            { value: 'short', label: 'Ngắn gọn' },
            { value: 'detailed', label: 'Chi tiết theo phần' },
            { value: 'outline', label: 'Dàn ý' },
          ]}
          value={settings.defaults.summaryType}
          onChange={(summaryType) => rememberDefaults({ summaryType })}
        />
        <Choice
          label="Cách trả lời điền khuyết"
          options={[
            { value: 'type', label: 'Tự gõ' },
            { value: 'bank', label: 'Ngân hàng từ' },
          ]}
          value={settings.defaults.fillMode}
          onChange={(fillMode) => rememberDefaults({ fillMode })}
        />
        <p className="text-sm text-slate-500">Lựa chọn của bạn khi tạo câu hỏi cũng được tự ghi nhớ cho lần sau.</p>
      </Card>

      <Card className="space-y-4 p-5 md:p-6">
        <h2 className="text-lg font-semibold">Sao lưu & chuyển thiết bị</h2>
        <p className="text-slate-600 dark:text-slate-300">Dữ liệu lưu ngay trên trình duyệt này, không cần đăng nhập. Xuất ra tệp để chuyển sang máy khác, rồi Nhập trên máy mới.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={doExport}>
            ⬇ Xuất dữ liệu
          </Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            ⬆ Nhập dữ liệu
          </Button>
          <Button variant="danger" onClick={() => setConfirmReset(true)}>
            Xóa toàn bộ dữ liệu
          </Button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (e) => {
            const f = Array.from(e.target.files ?? [])[0];
            e.target.value = '';
            if (f) setPendingImport(await f.text());
          }}
        />
      </Card>

      <Card className="space-y-4 p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Chẩn đoán</h2>
            <p className="text-sm text-slate-500">
              Kiểm tra kết nối AI và bộ nhớ trình duyệt · model {MODEL} · khóa API: {hasAiConfig() ? 'có' : 'thiếu'}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" onClick={runDiag} loading={diagRunning}>
              {diagRunning ? 'Đang kiểm tra…' : 'Chạy kiểm tra'}
            </Button>
            {diagDone && (
              <Button
                variant="secondary"
                onClick={() => {
                  copyText(formatDiagnostics(steps));
                  showToast('Đã sao chép kết quả chẩn đoán.', 'ok');
                }}
              >
                Sao chép kết quả chẩn đoán
              </Button>
            )}
          </div>
        </div>
        <ol className="divide-y divide-slate-100 dark:divide-slate-800">
          {steps.map((s, i) => (
            <li key={s.name} className="flex gap-3 py-3">
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${s.status === 'ok' ? 'bg-ok text-white' : s.status === 'fail' ? 'bg-bad text-white' : s.status === 'running' ? 'animate-pulse bg-primary text-white' : 'bg-slate-200 dark:bg-slate-700'}`}>
                {s.status === 'ok' ? '✓' : s.status === 'fail' ? '✗' : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {s.name} {s.ms != null && <span className="text-sm font-normal text-slate-500">· {s.ms} ms</span>}
                </div>
                {s.detail && <div className={`text-sm break-words ${s.status === 'fail' ? 'text-bad' : 'text-slate-500'}`}>{s.detail}</div>}
              </div>
            </li>
          ))}
        </ol>
        {!hasAiConfig() && (
          <Notice tone="warn">
            Chưa có khóa API. Nếu chạy trên máy: thêm <code>GEMINI_API_KEY=...</code> vào tệp <code>.env.local</code> rồi khởi động lại. Nếu dùng AI Studio: mở ứng dụng từ AI Studio và chạy lại.
          </Notice>
        )}
        <button className="min-h-[44px] text-sm text-slate-500 hover:underline" onClick={() => setShowLog(!showLog)}>
          {showLog ? 'Ẩn chi tiết kỹ thuật' : 'Chi tiết kỹ thuật'}
        </button>
        {showLog && <LogPanel />}
      </Card>

      <Modal
        open={pendingImport != null}
        onClose={() => setPendingImport(null)}
        title="Khôi phục dữ liệu?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingImport(null)}>
              Hủy
            </Button>
            <Button variant="primary" onClick={() => pendingImport && doImport(pendingImport)}>
              Khôi phục
            </Button>
          </>
        }
      >
        Dữ liệu hiện tại trên máy này sẽ được thay bằng dữ liệu trong tệp sao lưu.
      </Modal>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Xóa toàn bộ dữ liệu?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              Giữ lại
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await dbClear();
                await initStore();
                setConfirmReset(false);
                showToast('Đã xóa toàn bộ dữ liệu.', 'ok');
              }}
            >
              Xóa hết
            </Button>
          </>
        }
      >
        Tài liệu, bộ câu hỏi, kết quả, lộ trình và hồ sơ sẽ bị xóa vĩnh viễn khỏi trình duyệt này. Hãy Xuất dữ liệu trước nếu cần.
      </Modal>
    </div>
  );
}
