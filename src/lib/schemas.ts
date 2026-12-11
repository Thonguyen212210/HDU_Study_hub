import { Type, type Schema } from '@google/genai';

// Mọi schema đều PHẲNG: không đệ quy, không $ref/anyOf/oneOf/additionalProperties.

const str = (description?: string): Schema => ({ type: Type.STRING, ...(description ? { description } : {}) });
const strArr = (description?: string): Schema => ({ type: Type.ARRAY, items: { type: Type.STRING }, ...(description ? { description } : {}) });

const LEVELS = ['nhan_biet', 'thong_hieu', 'van_dung', 'van_dung_cao'];

export const analysisSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: str('Tên tài liệu ngắn gọn'),
    subject: str('Môn học gợi ý, ví dụ: Sinh học, Toán, Lịch sử, Kinh tế vi mô'),
    summary: str('Tóm tắt 2-3 câu bằng tiếng Việt'),
    keywords: strArr('5-10 từ khóa chính, xuất hiện nguyên văn trong tài liệu'),
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: str('id của phần (giữ nguyên id đã cho nếu có)'),
          title: str('Tên phần/chủ đề ngắn gọn'),
          locator: str('Vị trí: Trang x–y, Slide x–y, Sheet tên, hoặc Mục'),
        },
        required: ['id', 'title', 'locator'],
      },
    },
  },
  required: ['title', 'subject', 'summary', 'keywords', 'sections'],
};

export const mcqSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: str(),
          options: { ...strArr('Đúng 4 phương án, độ dài tương đương, không dùng "Tất cả đều đúng/sai"') },
          answerIndex: { type: Type.INTEGER, description: 'Chỉ số đáp án đúng, từ 0 đến 3' },
          explanation: str('Giải thích ngắn bằng tiếng Việt'),
          sourceQuote: str('Trích dẫn nguyên văn ngắn từ tài liệu làm căn cứ'),
          location: str('Vị trí trong tài liệu (Trang/Slide/Sheet/Mục)'),
          topic: str('Chủ đề/phần'),
          sectionId: str('id của phần chứa câu hỏi'),
          level: { type: Type.STRING, enum: LEVELS },
        },
        required: ['question', 'options', 'answerIndex', 'explanation', 'sourceQuote', 'location', 'topic', 'sectionId', 'level'],
      },
    },
    note: str('Ghi chú nếu tài liệu không đủ nội dung để tạo đủ số câu, nếu không thì để rỗng'),
  },
  required: ['questions', 'note'],
};

export const fillSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sentence: str('Câu quan trọng lấy từ tài liệu, thay đúng 1 thuật ngữ/khái niệm/số liệu then chốt bằng "_____"'),
          answers: strArr('Đáp án đúng và các cách viết tương đương'),
          distractors: strArr('3 từ gây nhiễu hợp lý cho ngân hàng từ'),
          hint: str('Gợi ý ngắn'),
          explanation: str('Giải thích ngắn bằng tiếng Việt'),
          sourceQuote: str('Trích dẫn nguyên văn từ tài liệu'),
          location: str('Vị trí trong tài liệu'),
          topic: str(),
          sectionId: str('id của phần chứa câu'),
          level: { type: Type.STRING, enum: LEVELS },
        },
        required: ['sentence', 'answers', 'distractors', 'hint', 'explanation', 'sourceQuote', 'location', 'topic', 'sectionId', 'level'],
      },
    },
    note: str('Ghi chú nếu không đủ nội dung, nếu không thì để rỗng'),
  },
  required: ['questions', 'note'],
};

export const shortSummarySchema: Schema = {
  type: Type.OBJECT,
  properties: {
    points: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { text: str(), keywords: strArr(), locator: str() },
        required: ['text', 'keywords', 'locator'],
      },
    },
  },
  required: ['points'],
};

export const detailedSummarySchema: Schema = {
  type: Type.OBJECT,
  properties: {
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { id: str(), title: str(), bullets: strArr(), keywords: strArr(), locator: str() },
        required: ['id', 'title', 'bullets', 'keywords', 'locator'],
      },
    },
  },
  required: ['sections'],
};

export const outlineSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          level: { type: Type.INTEGER, description: 'Cấp: 1 = tiêu đề phần lớn, 2 = ý chính, 3 = ý chi tiết. Chỉ nhận 1, 2 hoặc 3.' },
          text: str(),
          locator: str(),
        },
        required: ['level', 'text', 'locator'],
      },
    },
  },
  required: ['items'],
};

export const explainSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    explanation: str('Giảng giải chi tiết bằng tiếng Việt, 4-8 câu'),
    sourceQuote: str('Trích dẫn nguyên văn từ tài liệu'),
    location: str(),
  },
  required: ['explanation', 'sourceQuote', 'location'],
};

export const planSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    days: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          date: str('YYYY-MM-DD'),
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                docId: str(),
                sectionId: str(),
                sectionTitle: str(),
                activity: { type: Type.STRING, enum: ['summary', 'mcq', 'fill_blank'] },
                minutes: { type: Type.INTEGER },
              },
              required: ['docId', 'sectionId', 'sectionTitle', 'activity', 'minutes'],
            },
          },
        },
        required: ['date', 'items'],
      },
    },
  },
  required: ['days'],
};

export const okSchema: Schema = {
  type: Type.OBJECT,
  properties: { ok: { type: Type.BOOLEAN } },
  required: ['ok'],
};
