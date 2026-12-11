import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { log, errorText } from './lib/log';

// Ngăn trình duyệt tự mở tệp khi thả ra ngoài vùng tải lên
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());
window.addEventListener('unhandledrejection', (e) => log('Hệ thống', `Lỗi chưa xử lý: ${errorText(e.reason)}`, 'error'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
