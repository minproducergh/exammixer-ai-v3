export interface Answer {
  id: string;
  content: string;
  isCorrect: boolean;
}

export type QuestionType = 'MCQ' | 'TF' | 'ESSAY';

export interface Question {
  id: string;
  content: string;
  answers: Answer[];
  type?: 'text' | 'math';
  questionType?: QuestionType;
  originalIndex?: number;
  points?: number;
  keepOrder?: boolean;
}

export interface ParsedExam {
  title?: string;
  questions: Question[];
}

export enum ParseMode {
  MANUAL = 'MANUAL',
  AI_TEXT = 'AI_TEXT',
}

export interface ReviewResult {
  questionId: string;
  suggestedAnswerIndex?: number;
  suggestedTruths?: boolean[];
  explanation: string;
  isMatch: boolean;
}

export interface ParseWarning {
  index: number;
  message: string;
}

export interface ParseResult {
  questions: Question[];
  warnings: ParseWarning[];
  usedStrategy: 'local' | 'ai';
}

export interface ExamStructure {
  mcqCount?: number | null;
  tfCount?: number | null;
  essayCount?: number | null;
}

export interface ShuffleOptions {
  /** Trộn Phần I (Trắc nghiệm): đảo thứ tự câu hỏi & đáp án A/B/C/D */
  shuffleMcq: boolean;
  /** Trộn Phần II (Đúng/Sai): đảo thứ tự câu hỏi & mệnh đề a/b/c/d */
  shuffleTf: boolean;
  /** Trộn Phần III (Tự luận): đảo thứ tự câu tự luận */
  shuffleEssay: boolean;
}

export type ExamCodeMode = 'numeric' | 'lyrics';

export type LyricsSplitMode = 'auto' | 'line' | 'even';

export interface LyricsCodeConfig {
  lyrics: string;
  prefix: string; // VD: "Đề:" -> "Đề: Một ông sao sáng"
  splitMode: LyricsSplitMode;
  maxChars: number;
  capitalizeFirst: boolean;
  customOverrides?: Record<number, string>;
}

export interface SourceExamBank {
  id: string;
  name: string;
  questions: Question[];
}

export type ImportMode = 'new-bank' | 'replace' | 'append';

export interface ExamVariant {
  /** Mã thô (VD: "101" hoặc "Một ông sao sáng") */
  code: string;
  /** Nhãn đầy đủ hiển thị trong ô mã đề Word & chân trang (VD: "Mã đề 101" hoặc "Đề: Một ông sao sáng") */
  displayLabel: string;
  /** Số thứ tự đề (1-based) */
  variantIndex: number;
  /** Chỉ số đề nguồn (1-based: 1 = Đề gốc 1, 2 = Đề gốc 2, 3 = Đề gốc 3...) */
  sourceBank?: number;
  /** Tên hiển thị của đề nguồn */
  sourceBankName?: string;
  questions: Question[];
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}
