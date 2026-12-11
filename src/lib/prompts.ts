import type { LevelChoice, Profile } from './types';
import { LEVEL_LABEL } from './utils';

export function systemInstruction(profile?: Profile | null) {
  const learner = profile && (profile.grade || profile.goal)
    ? `\nNgười học: ${profile.grade ? `cấp học ${profile.grade}` : ''}${profile.goal ? `; mục tiêu: ${profile.goal}` : ''}. Điều chỉnh cách diễn đạt phù hợp.`
    : '';
  return `Bạn là StudyMate AI, trợ lý ôn tập cho học sinh, sinh viên Việt Nam.
QUY TẮC BẮT BUỘC:
- Chỉ dùng thông tin có trong tài liệu được cung cấp. Tuyệt đối không bịa thêm kiến thức ngoài tài liệu.
- Nếu tài liệu không đủ nội dung thì tạo ít hơn số lượng yêu cầu và ghi rõ lý do trong trường note.
- Không tạo câu hỏi trùng lặp hoặc trùng ý.
- Câu hỏi và phương án dùng ngôn ngữ của tài liệu; giải thích luôn viết bằng tiếng Việt.
- Mỗi câu phải có sourceQuote là trích dẫn NGUYÊN VĂN ngắn từ tài liệu và location chỉ vị trí (Trang/Slide/Sheet/Mục).
- Không chèn markdown hay HTML vào nội dung. Trả về đúng cấu trúc JSON theo schema.${learner}`;
}

const LEVEL_DESC: Record<string, string> = {
  nhan_biet: 'Nhận biết (nhớ, nhận ra định nghĩa, sự kiện, thuật ngữ)',
  thong_hieu: 'Thông hiểu (giải thích, so sánh, phân biệt)',
  van_dung: 'Vận dụng (áp dụng kiến thức vào tình huống cụ thể)',
  van_dung_cao: 'Vận dụng cao (phân tích, tổng hợp, suy luận nhiều bước)',
};

export function levelInstruction(level: LevelChoice) {
  if (level === 'tron') return 'Mức độ: trộn đều Nhận biết, Thông hiểu, Vận dụng, Vận dụng cao; ghi đúng level cho từng câu.';
  return `Mức độ: ${LEVEL_DESC[level] ?? LEVEL_LABEL[level]}. Đặt level = "${level}" cho mọi câu.`;
}

export function sectionListText(sections: { id: string; title: string; locator: string }[]) {
  return sections.map((s) => `- id="${s.id}": ${s.title} (${s.locator})`).join('\n');
}

export function mcqPrompt(p: { count: number; level: LevelChoice; sections: { id: string; title: string; locator: string }[]; avoid: string[]; focus?: string }) {
  return `NHIỆM VỤ: Tạo ${p.count} câu hỏi trắc nghiệm từ tài liệu trên, chỉ trong phạm vi các phần sau:
${sectionListText(p.sections)}
${levelInstruction(p.level)}
Yêu cầu:
- Mỗi câu có đúng 4 phương án khác nhau và đúng 1 đáp án đúng (answerIndex 0–3).
- Phương án nhiễu phải hợp lý, cùng loại và dài tương đương đáp án đúng. KHÔNG dùng "Tất cả đều đúng", "Tất cả đều sai", "Cả A và B".
- Không ghi chữ cái A/B/C/D ở đầu phương án.
- Ghi sectionId đúng id của phần chứa nội dung câu hỏi.
- Giải thích ngắn (1–3 câu, tiếng Việt) vì sao đáp án đúng.${p.focus ? `\n- Tập trung vào: ${p.focus}` : ''}${p.avoid.length ? `\nKHÔNG lặp lại các câu đã có sau:\n${p.avoid.slice(0, 40).map((q) => `• ${q}`).join('\n')}` : ''}`;
}

export function fillPrompt(p: { count: number; level: LevelChoice; sections: { id: string; title: string; locator: string }[]; avoid: string[]; focus?: string }) {
  return `NHIỆM VỤ: Tạo ${p.count} câu điền khuyết từ tài liệu trên, chỉ trong phạm vi các phần sau:
${sectionListText(p.sections)}
${levelInstruction(p.level)}
Yêu cầu:
- Chọn các câu quan trọng trong tài liệu. Mỗi câu ẩn ĐÚNG MỘT thuật ngữ, khái niệm hoặc số liệu then chốt bằng chuỗi "_____" (5 dấu gạch dưới).
- answers: đáp án đúng đầu tiên, sau đó là các cách viết tương đương (viết tắt, có/không dấu cách, đơn vị...).
- distractors: 3 từ gây nhiễu cùng loại với đáp án, không phải đáp án đúng.
- hint: gợi ý ngắn, không lộ đáp án.
- Ghi sectionId đúng id của phần chứa câu.${p.focus ? `\n- Tập trung vào: ${p.focus}` : ''}${p.avoid.length ? `\nKHÔNG lặp lại các câu đã có sau:\n${p.avoid.slice(0, 40).map((q) => `• ${q}`).join('\n')}` : ''}`;
}

export function analysisPrompt(sections: { id: string; title: string; locator: string }[] | null) {
  if (sections && sections.length) {
    return `NHIỆM VỤ: Phân tích tài liệu trên để phục vụ ôn tập.
- title: tên tài liệu ngắn gọn; subject: môn học gợi ý; summary: tóm tắt 2–3 câu; keywords: 5–10 từ khóa chính.
- sections: tài liệu đã được chia sẵn thành các phần dưới đây. Trả về ĐÚNG các id này, theo đúng thứ tự, đặt title là tên chủ đề ngắn gọn mô tả nội dung phần đó, giữ nguyên locator.
${sectionListText(sections)}`;
  }
  return `NHIỆM VỤ: Phân tích tài liệu trên để phục vụ ôn tập.
- title: tên tài liệu ngắn gọn; subject: môn học gợi ý; summary: tóm tắt 2–3 câu; keywords: 5–10 từ khóa chính.
- sections: chia tài liệu thành 2–12 phần/chủ đề theo thứ tự đọc; id dạng "p1", "p2"...; locator ghi khoảng trang (ví dụ "Trang 1–4") hoặc vị trí tương ứng.`;
}

export function shortSummaryPrompt(scope: string) {
  return `Tóm tắt ${scope} thành 5–7 ý chính quan trọng nhất cho người đang ôn thi. Mỗi ý là một câu rõ nghĩa, tối đa 30 từ, nêu thông tin cụ thể, không nói chung chung. keywords: 1–3 từ khóa xuất hiện NGUYÊN VĂN trong ý đó. locator: vị trí trong tài liệu (Trang/Slide/Sheet/Mục).`;
}

export function detailedSummaryPrompt(sectionList: string) {
  return `Tóm tắt từng phần sau của tài liệu: ${sectionList}. Với mỗi phần trả về đúng id đã cho, title, 3–6 gạch đầu dòng (mỗi dòng tối đa 35 từ) gồm định nghĩa, ý chính, ví dụ hoặc số liệu quan trọng, keywords (2–5 từ khóa xuất hiện nguyên văn), locator. Không bỏ sót phần nào trong danh sách.`;
}

export function outlinePrompt(scope: string, maxLines = 40) {
  return `Lập dàn ý nhiều cấp cho ${scope}. Trả về danh sách phẳng items theo thứ tự đọc; level 1 = tiêu đề phần lớn, level 2 = ý chính, level 3 = ý chi tiết. Tối đa ${maxLines} dòng, mỗi dòng tối đa 15 từ, viết dạng cụm từ ngắn, không viết câu dài. Dòng level 1 và 2 có locator.`;
}

export function explainPrompt(questionText: string, correct: string, userAnswer: string) {
  return `Học sinh vừa làm câu hỏi sau và cần được giảng kỹ hơn, CHỈ dựa vào tài liệu trên.
Câu hỏi: ${questionText}
Đáp án đúng: ${correct}
Học sinh đã trả lời: ${userAnswer || '(bỏ trống)'}
Hãy giải thích bằng tiếng Việt, dễ hiểu: vì sao đáp án đúng, vì sao lựa chọn của học sinh chưa đúng (nếu sai), và mẹo ghi nhớ. Kèm sourceQuote là trích dẫn nguyên văn từ tài liệu và location.`;
}
