import { useEffect } from 'react';
import { Layout } from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Spinner, Toasts, showToast } from './components/ui';
import { Onboarding } from './components/Onboarding';
import { initStore, useStore } from './lib/store';
import { useRoute } from './lib/router';
import { onStorageWarning } from './lib/storage';
import { onIngestToast } from './lib/ingest';
import { HomePage } from './pages/Home';
import { LibraryPage } from './pages/Library';
import { UploadPage } from './pages/Upload';
import { DocPage } from './pages/Doc';
import { SetPage } from './pages/SetPreview';
import { PlayPage } from './pages/Play';
import { ResultPage } from './pages/Result';
import { ReviewPage } from './pages/Review';
import { PlanPage } from './pages/Plan';
import { ProgressPage } from './pages/Progress';
import { SettingsPage } from './pages/Settings';

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    try {
      if (theme === 'system') localStorage.removeItem('sm-theme');
      else localStorage.setItem('sm-theme', theme);
    } catch {
      /* bỏ qua */
    }
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

function Router() {
  const { path } = useRoute();
  const [top, id] = path;
  switch (top) {
    case undefined:
    case 'home':
      return <HomePage />;
    case 'library':
      return <LibraryPage />;
    case 'upload':
      return <UploadPage />;
    case 'doc':
      return <DocPage id={id} />;
    case 'set':
      return <SetPage id={id} />;
    case 'play':
      return <PlayPage id={id} />;
    case 'result':
      return <ResultPage id={id} />;
    case 'review':
      return <ReviewPage />;
    case 'plan':
      return <PlanPage />;
    case 'progress':
      return <ProgressPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <HomePage />;
  }
}

export default function App() {
  const loaded = useStore((s) => s.loaded);
  const onboarded = useStore((s) => s.profile.onboarded);
  const route = useRoute();
  useTheme();

  useEffect(() => {
    initStore().catch(() => showToast('Không đọc được dữ liệu đã lưu.', 'bad'));
    const off1 = onStorageWarning((m) => showToast(m, 'bad'));
    const off2 = onIngestToast((m, tone) => showToast(m, tone));
    return () => {
      off1();
      off2();
    };
  }, []);

  if (!loaded) {
    return (
      <div className="grid min-h-screen place-items-center text-primary">
        <div className="flex items-center gap-3">
          <Spinner /> Đang mở StudyMate AI…
        </div>
      </div>
    );
  }

  return (
    <Layout>
      <ErrorBoundary inline key={route.path.join('/')}>
        <Router />
      </ErrorBoundary>
      {!onboarded && <Onboarding />}
      <Toasts />
    </Layout>
  );
}
