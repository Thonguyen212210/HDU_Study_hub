import React, { useEffect, useState, type ReactNode } from 'react';
import { formatLog } from '../lib/log';

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  loading,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'md' | 'lg' | 'sm'; loading?: boolean }) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-50 select-none';
  const sizes = { sm: 'min-h-[44px] px-3 text-sm', md: 'min-h-[44px] px-4 text-base', lg: 'min-h-[56px] px-6 text-lg' };
  const variants: Record<BtnVariant, string> = {
    primary: 'border border-primary bg-primary text-on-primary hover:bg-primary-dark active:scale-[0.98]',
    secondary: 'border border-slate-300 bg-white text-slate-950 hover:border-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:border-white',
    ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
    danger: 'border border-bad/40 bg-white text-bad hover:bg-red-50 dark:bg-slate-900 dark:hover:bg-red-950/40',
    success: 'bg-ok text-white hover:brightness-95',
  };
  return (
    <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} disabled={loading || rest.disabled} {...rest}>
      {loading && <Spinner small />}
      {children}
    </button>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${small ? 'h-4 w-4' : 'h-6 w-6'}`}
      role="status"
      aria-label="Đang tải"
    />
  );
}

export function Card({ className = '', children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`card ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl font-semibold md:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-200 px-6 py-12 text-center dark:border-slate-800">
      <div className="mb-3 text-4xl">{icon ?? '📚'}</div>
      <h3 className="text-lg font-semibold">{title}</h3>
      {text && <p className="mt-1 max-w-md text-slate-500 dark:text-slate-400">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry, showLogCopy }: { message: string; onRetry?: () => void; showLogCopy?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-2xl border border-bad/30 bg-red-50 p-4 text-red-800 dark:bg-red-950/30 dark:text-red-200" role="alert">
      <p className="font-medium">⚠️ {message}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            ↻ Thử lại
          </Button>
        )}
        {(showLogCopy || /Chi tiết kỹ thuật/.test(message)) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              copyText(formatLog());
              setCopied(true);
            }}
          >
            {copied ? '✓ Đã sao chép' : 'Sao chép nhật ký'}
          </Button>
        )}
      </div>
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ok'; children: ReactNode }) {
  const tones = {
    info: 'border-slate-300 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
    warn: 'border-warn/40 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100',
    ok: 'border-ok/30 bg-green-50 text-green-900 dark:bg-green-950/30 dark:text-green-100',
  };
  return <div className={`rounded-xl border px-4 py-3 ${tones[tone]}`}>{children}</div>;
}

export function Badge({ tone = 'slate', children, className = '' }: { tone?: 'slate' | 'blue' | 'ok' | 'bad' | 'warn'; children: ReactNode; className?: string }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    blue: 'border border-slate-300 bg-white text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-white',
    ok: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200',
    bad: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
    warn: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  };
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[0.8rem] font-semibold ${tones[tone]} ${className}`}>{children}</span>;
}

export function ProgressBar({ value, tone = 'primary' }: { value: number; tone?: 'primary' | 'ok' | 'warn' | 'bad' }) {
  const color = { primary: 'bg-primary', ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad' }[tone];
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full transition-all duration-300 ${color}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fade-in fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-4 backdrop-blur-[2px] sm:items-center" onClick={onClose}>
      <div className="card pop-in max-h-[90vh] w-full max-w-lg overflow-auto p-6" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4 text-xl font-semibold">{title}</h2>
        {children}
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

/** Nhóm lựa chọn dạng nút (vùng bấm ≥ 44px). */
export function Choice<T extends string | number>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <div>
      {label && <div className="mb-2 font-medium">{label}</div>}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={`min-h-[44px] rounded-xl border px-4 text-base transition ${
              value === o.value
                ? 'border-primary bg-primary font-medium text-on-primary'
                : 'border-slate-300 bg-white text-slate-950 hover:border-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:border-white'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Tô sáng từ khóa phía giao diện (không dùng dangerouslySetInnerHTML). */
export function Highlight({ text, keywords }: { text: string; keywords: string[] }) {
  const kws = [...new Set(keywords.map((k) => k.trim()).filter((k) => k.length > 1))].sort((a, b) => b.length - a.length);
  if (!kws.length) return <>{text}</>;
  const esc = kws.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${esc.join('|')})`, 'giu');
  const parts = text.split(re);
  const lower = new Set(kws.map((k) => k.toLocaleLowerCase('vi')));
  return (
    <>
      {parts.map((p, i) =>
        lower.has(p.toLocaleLowerCase('vi')) ? (
          <mark key={i} className="kw">
            {p}
          </mark>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        ),
      )}
    </>
  );
}

export function Skeleton({ lines = 4, label }: { lines?: number; label?: string }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {label && (
        <div className="flex items-center gap-2 text-primary">
          <Spinner small /> <span>{label}</span>
        </div>
      )}
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="skeleton h-5" style={{ width: `${90 - ((i * 13) % 35)}%` }} />
      ))}
    </div>
  );
}

export function Stat({ label, value, icon }: { label: string; value: ReactNode; icon?: ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
    </Card>
  );
}

export function copyText(text: string) {
  try {
    navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

// ---------- Toast ----------
type Toast = { id: number; msg: string; tone: 'ok' | 'bad' | 'info' };
const toastListeners = new Set<(t: Toast[]) => void>();
let toasts: Toast[] = [];
let tid = 0;
export function showToast(msg: string, tone: Toast['tone'] = 'info') {
  const t = { id: ++tid, msg, tone };
  toasts = [...toasts, t].slice(-4);
  toastListeners.forEach((l) => l(toasts));
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    toastListeners.forEach((l) => l(toasts));
  }, 4500);
}

export function Toasts() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => {
    toastListeners.add(setList);
    return () => {
      toastListeners.delete(setList);
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          className={`pop-in pointer-events-auto max-w-sm rounded-xl px-4 py-3 text-white shadow-lg ${t.tone === 'ok' ? 'bg-ok' : t.tone === 'bad' ? 'bg-bad' : 'bg-slate-950 dark:border dark:border-slate-700'}`}
        >
          {t.msg}
        </div>
      ))}
    </div>
  );
}

export function MasteryBadge({ pct }: { pct: number | null }) {
  if (pct == null) return <Badge>Chưa làm</Badge>;
  const tone = pct < 50 ? 'bad' : pct < 80 ? 'warn' : 'ok';
  return <Badge tone={tone}>{pct}% thành thạo</Badge>;
}

export function Select({ label, value, onChange, children }: { label?: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className="block">
      {label && <span className="mb-2 block font-medium">{label}</span>}
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </label>
  );
}
