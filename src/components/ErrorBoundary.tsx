import { Component, type ReactNode } from 'react';
import { log, errorText, formatLog } from '../lib/log';
import { copyText } from './ui';

interface State {
  error: Error | null;
}

/** Bảo đảm ứng dụng không bao giờ bị trắng trang. */
export class ErrorBoundary extends Component<{ children: ReactNode; inline?: boolean }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    log('Giao diện', `Lỗi hiển thị: ${errorText(error)}`, 'error');
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={this.props.inline ? 'py-8' : 'grid min-h-screen place-items-center p-6'}>
        <div className="card max-w-md p-6 text-center">
          <div className="mb-2 text-4xl">😵</div>
          <h2 className="text-xl font-semibold">Có lỗi khi hiển thị màn hình này</h2>
          <p className="mt-2 text-slate-500">Dữ liệu của bạn vẫn an toàn. Hãy thử lại hoặc quay về Trang chủ.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button className="min-h-[44px] rounded-xl bg-primary px-4 font-medium text-on-primary" onClick={() => this.setState({ error: null })}>
              Thử lại
            </button>
            <button
              className="min-h-[44px] rounded-xl border border-slate-300 px-4 font-medium dark:border-slate-700"
              onClick={() => {
                this.setState({ error: null });
                window.location.hash = '#/';
              }}
            >
              Về Trang chủ
            </button>
            <button className="min-h-[44px] rounded-xl px-4 text-slate-500 underline" onClick={() => copyText(formatLog())}>
              Sao chép nhật ký
            </button>
          </div>
        </div>
      </div>
    );
  }
}
