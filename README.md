# StudyMate AI

Trợ lý ôn tập từ chính tài liệu học (PDF, Word, PowerPoint, Excel, ảnh, văn bản).
React + TypeScript + Tailwind CSS + Gemini (`@google/genai`). Dữ liệu lưu trên trình duyệt (IndexedDB).

## Chạy trên máy

1. `npm install`
2. Sao chép `.env.example` thành `.env.local`, điền `GEMINI_API_KEY=...` (lấy khóa tại https://aistudio.google.com/apikey)
3. `npm run dev` rồi mở http://localhost:5173

Build: `npm run build` (kết quả trong `dist/`).

Đổi model: sửa hằng số `MODEL` trong `src/lib/ai.ts`.
Kiểm tra kết nối AI: Cài đặt → Chẩn đoán → Chạy kiểm tra.

## Cấu trúc chính
- `src/lib/ai.ts` – hàm gọi AI duy nhất `callGemini` + `classifyAiError`
- `src/lib/fileReaders.ts`, `src/lib/ingest.ts` – kiểm tra/đọc tệp, lưu vào Thư viện, AI phân tích nền
- `src/lib/questions.ts`, `src/lib/summarize.ts` – tạo câu hỏi, tóm tắt 3 kiểu
- `src/lib/schemas.ts`, `src/lib/prompts.ts` – schema JSON phẳng và mẫu prompt
- `src/pages/*` – các màn hình
