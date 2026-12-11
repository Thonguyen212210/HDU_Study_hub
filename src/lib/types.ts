export type DocStatus =
  | 'reading'
  | 'saved'
  | 'analyzing'
  | 'analyzed'
  | 'analysis_failed'
  | 'needs_retry'
  | 'error';

export type DocKind = 'text' | 'binary';

export interface Section {
  id: string;
  title: string;
  locator: string;
  /** Vị trí trong văn bản (chỉ với kind "text") */
  start?: number;
  end?: number;
  words?: number;
}

export interface DocAnalysis {
  title: string;
  subject: string;
  summary: string;
  keywords: string[];
}

export interface DocRecord {
  id: string;
  name: string;
  ext: string;
  size: number;
  mime: string;
  kind: DocKind;
  /** Văn bản được lưu riêng theo khóa text:<id> */
  hasText?: boolean;
  blobKey?: string;
  pageCount?: number;
  warnings: string[];
  status: DocStatus;
  errorMessage?: string;
  analysisError?: string;
  createdAt: number;
  title: string;
  subject: string;
  sections: Section[];
  analysis?: DocAnalysis;
}

export type Level = 'nhan_biet' | 'thong_hieu' | 'van_dung' | 'van_dung_cao';
export type LevelChoice = Level | 'tron';

export interface McqQuestion {
  id: string;
  type: 'mcq';
  docId: string;
  sectionId?: string;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  sourceQuote: string;
  location: string;
  topic: string;
  level: Level;
}

export interface FillQuestion {
  id: string;
  type: 'fill_blank';
  docId: string;
  sectionId?: string;
  sentence: string;
  answers: string[];
  distractors: string[];
  hint: string;
  explanation: string;
  sourceQuote: string;
  location: string;
  topic: string;
  level: Level;
}

export type Question = McqQuestion | FillQuestion;

export interface QuizSet {
  id: string;
  title: string;
  kind: 'mcq' | 'fill_blank' | 'mixed';
  docIds: string[];
  questions: Question[];
  createdAt: number;
  level: LevelChoice;
  notice?: string;
  timeLimitMin?: number;
}

export interface AnswerRecord {
  value: string | number | null;
  correct: boolean;
  flagged?: boolean;
}

export interface Attempt {
  id: string;
  setId: string;
  setTitle: string;
  mode: 'practice' | 'test';
  docIds: string[];
  questions: Question[];
  answers: Record<string, AnswerRecord>;
  correct: number;
  total: number;
  score10: number;
  startedAt: number;
  finishedAt: number;
  durationSec: number;
}

export type SummaryType = 'short' | 'detailed' | 'outline';

export interface ShortSummary {
  points: { text: string; keywords: string[]; locator: string }[];
}
export interface DetailedSection {
  id: string;
  title: string;
  bullets: string[];
  keywords: string[];
  locator: string;
  failed?: boolean;
  error?: string;
}
export interface DetailedSummary {
  sections: DetailedSection[];
}
export interface OutlineSummary {
  items: { level: number; text: string; locator: string }[];
}

export interface PlanItem {
  id: string;
  docId: string;
  sectionId?: string;
  sectionTitle: string;
  activity: 'summary' | 'mcq' | 'fill_blank';
  minutes: number;
  done: boolean;
}
export interface PlanDay {
  date: string; // YYYY-MM-DD
  items: PlanItem[];
}
export interface StudyPlan {
  goal: string;
  examDate?: string;
  minutesPerDay: number;
  docIds: string[];
  days: PlanDay[];
  createdAt: number;
}

export interface Profile {
  name: string;
  grade: string;
  goal: string;
  minutesPerDay: number;
  onboarded: boolean;
}

export interface Defaults {
  count: number;
  level: LevelChoice;
  summaryType: SummaryType;
  fillMode: 'type' | 'bank';
  timeLimit: number;
}

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  defaults: Defaults;
}

export interface StudyLog {
  /** YYYY-MM-DD -> số giây */
  [date: string]: number;
}
