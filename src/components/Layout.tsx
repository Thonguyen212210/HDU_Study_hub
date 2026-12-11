import type { ReactNode } from 'react';
import { useRoute } from '../lib/router';

const I = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  library: 'M4 4h5v16H4zM10 4h5v16h-5zM16.5 4.5l4 .9-3.2 14.6-4-.9z',
  review: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
  plan: 'M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
};

export function Icon({ d, className = 'h-6 w-6' }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const NAV = [
  { key: 'home', label: 'Trang chủ', icon: I.home, match: ['', 'home'] },
  { key: 'library', label: 'Thư viện', icon: I.library, match: ['library', 'doc', 'upload'] },
  { key: 'review', label: 'Ôn tập', icon: I.review, match: ['review', 'set', 'play', 'result'] },
  { key: 'plan', label: 'Lộ trình', icon: I.plan, match: ['plan'] },
  { key: 'progress', label: 'Tiến độ', icon: I.progress, match: ['progress'] },
  { key: 'settings', label: 'Cài đặt', icon: I.settings, match: ['settings'] },
];

export function Layout({ children }: { children: ReactNode }) {
  const route = useRoute();
  const top = route.path[0] ?? '';
  const isActive = (m: string[]) => m.includes(top);
  return (
    <div className="min-h-screen lg:flex">
      {/* Thanh bên trên laptop */}
      <div className="sunset-stripe fixed inset-x-0 top-0 z-50" aria-hidden="true" />
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-300 bg-white px-4 py-6 lg:flex dark:border-slate-800 dark:bg-slate-900">
        <a href="#/" className="mb-8 flex items-center gap-2 px-2">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-primary text-xl text-on-primary">✦</span>
          <span className="text-xl font-semibold tracking-tight text-slate-950 dark:text-white">StudyMate AI</span>
        </a>
        <nav className="flex flex-col gap-1" aria-label="Điều hướng chính">
          {NAV.map((n) => (
            <a
              key={n.key}
              href={`#/${n.key === 'home' ? '' : n.key}`}
              className={`flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-base font-medium transition-colors duration-150 ${
                isActive(n.match) ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-white' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-950 dark:hover:text-white dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              aria-current={isActive(n.match) ? 'page' : undefined}
            >
              <Icon d={n.icon} />
              {n.label}
            </a>
          ))}
        </nav>
        <p className="mt-auto px-2 text-sm text-slate-400">Học từ chính tài liệu của bạn.</p>
      </aside>

      <main className="pb-safe mx-auto w-full max-w-[1240px] min-w-0 flex-1 px-4 pt-8 md:px-8 lg:pt-10">{children}</main>

      {/* Thanh tab dưới trên máy tính bảng dọc */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-slate-300 bg-white/95 backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Điều hướng chính"
      >
        {NAV.map((n) => (
          <a
            key={n.key}
            href={`#/${n.key === 'home' ? '' : n.key}`}
            className={`flex min-h-[64px] flex-col items-center justify-center gap-1 text-xs font-medium sm:text-sm ${isActive(n.match) ? 'text-slate-950 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}
            aria-current={isActive(n.match) ? 'page' : undefined}
          >
            <Icon d={n.icon} />
            {n.label}
          </a>
        ))}
      </nav>
    </div>
  );
}
