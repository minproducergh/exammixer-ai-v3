import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Question, QuestionType, ReviewResult, ToastMessage } from '../types';
import MathRenderer from './MathRenderer';
import {
  Trash2,
  CheckCircle2,
  Layers,
  Edit3,
  Save,
  Brain,
  AlertTriangle,
  Check,
  Loader2,
  Wand2,
  ToggleLeft,
  ToggleRight,
  Download,
  Upload,
  Plus,
  Search,
  Lock,
  Unlock,
  Sparkles,
  ArrowRight,
  Eraser,
} from 'lucide-react';
import { validateQuestions } from '../services/validationService';
import { reviewQuestionsAI, standardizeQuestionsAI } from '../services/geminiService';

interface PreviewSectionProps {
  questions: Question[];
  onDeleteQuestion: (id: string) => void;
  onUpdateQuestion: (updatedQ: Question) => void;
  onAddQuestion: (type: QuestionType) => void;
  onCleanCurrent: () => void;
  onClearAll: () => void;
  onLoadQuestions: (questions: Question[]) => void;
  onSaveJson: () => void;
  onImportJsonFile: (file: File) => void;
  onGoToMix: () => void;
  onNotify: (toast: Omit<ToastMessage, 'id'>) => void;
}

type FilterTab = 'ALL' | 'MCQ' | 'TF' | 'ESSAY' | 'WARN';

const PreviewSection: React.FC<PreviewSectionProps> = ({
  questions,
  onDeleteQuestion,
  onUpdateQuestion,
  onAddQuestion,
  onCleanCurrent,
  onClearAll,
  onLoadQuestions,
  onSaveJson,
  onImportJsonFile,
  onGoToMix,
  onNotify,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');
  const [confirmClear, setConfirmClear] = useState(false);

  // AI states
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewResults, setReviewResults] = useState<Record<string, ReviewResult>>({});
  const [showReviewLabels, setShowReviewLabels] = useState(false);
  const [isStandardizing, setIsStandardizing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (questions.length === 0) {
      setReviewResults({});
      setShowReviewLabels(false);
      setConfirmClear(false);
      setSearchQuery('');
      setFilterTab('ALL');
      setIsEditing(false);
      return;
    }
    setReviewResults(prev => {
      const currentIds = new Set(questions.map(q => q.id));
      const next = { ...prev };
      let hasChanges = false;
      Object.keys(next).forEach(k => {
        if (!currentIds.has(k)) {
          delete next[k];
          hasChanges = true;
        }
      });
      return hasChanges ? next : prev;
    });
  }, [questions]);

  const validationWarnings = useMemo(() => validateQuestions(questions), [questions]);
  const warningQuestionIds = useMemo(
    () => new Set(validationWarnings.map(w => w.questionId).filter(Boolean) as string[]),
    [validationWarnings]
  );

  const duplicateCount = useMemo(() => {
    const seen = new Set<string>();
    let dups = 0;
    for (const q of questions) {
      const key = `${q.questionType || 'MCQ'}::${q.content.trim().toLowerCase()}`;
      if (seen.has(key)) dups++;
      else seen.add(key);
    }
    return dups;
  }, [questions]);

  const handleRemoveDuplicates = () => {
    const seen = new Set<string>();
    const unique: Question[] = [];
    for (const q of questions) {
      const key = `${q.questionType || 'MCQ'}::${q.content.trim().toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(q);
      }
    }
    const removed = questions.length - unique.length;
    onLoadQuestions(unique);
    if (removed > 0) {
      onNotify({
        type: 'success',
        title: `Đã xóa ${removed} câu hỏi trùng lặp`,
        description: `Còn lại ${unique.length} câu hỏi duy nhất.`,
      });
    }
  };

  const counts = useMemo(() => {
    let mcq = 0;
    let tf = 0;
    let essay = 0;
    questions.forEach(q => {
      if (q.questionType === 'TF') tf++;
      else if (q.questionType === 'ESSAY') essay++;
      else mcq++;
    });
    return { mcq, tf, essay };
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return questions
      .map((q, originalIndex) => ({ q, originalIndex }))
      .filter(({ q }) => {
        const type = q.questionType || 'MCQ';
        if (filterTab === 'MCQ' && type !== 'MCQ') return false;
        if (filterTab === 'TF' && type !== 'TF') return false;
        if (filterTab === 'ESSAY' && type !== 'ESSAY') return false;
        if (filterTab === 'WARN' && !warningQuestionIds.has(q.id)) return false;
        if (qLower) {
          const inStem = q.content.toLowerCase().includes(qLower);
          const inAns = q.answers.some(a => a.content.toLowerCase().includes(qLower));
          return inStem || inAns;
        }
        return true;
      });
  }, [questions, filterTab, searchQuery, warningQuestionIds]);

  const handleSetCorrect = (q: Question, correctAnsId: string) => {
    const updatedAnswers =
      q.questionType === 'TF'
        ? q.answers.map(a => (a.id === correctAnsId ? { ...a, isCorrect: !a.isCorrect } : a))
        : q.answers.map(a => ({ ...a, isCorrect: a.id === correctAnsId }));

    onUpdateQuestion({ ...q, answers: updatedAnswers });

    if (reviewResults[q.id]) {
      const res = reviewResults[q.id];
      let isMatch = false;
      if (q.questionType === 'TF' && res.suggestedTruths) {
        isMatch = updatedAnswers.every((a, idx) => a.isCorrect === res.suggestedTruths![idx]);
      } else if (res.suggestedAnswerIndex !== undefined) {
        const newCorrectIndex = updatedAnswers.findIndex(a => a.isCorrect);
        isMatch = res.suggestedAnswerIndex === newCorrectIndex;
      }
      setReviewResults(prev => ({
        ...prev,
        [q.id]: { ...prev[q.id], isMatch },
      }));
    }
  };

  const handleChangeType = (q: Question, newType: QuestionType) => {
    if ((q.questionType || 'MCQ') === newType) return;
    let nextAnswers = q.answers;
    if (newType === 'ESSAY') {
      nextAnswers = [];
    } else if (nextAnswers.length === 0) {
      nextAnswers = [0, 1, 2, 3].map(i => ({
        id: `a-${Date.now()}-${i}`,
        content: `Phương án ${String.fromCharCode(65 + i)}`,
        isCorrect: i === 0,
      }));
    }
    onUpdateQuestion({ ...q, questionType: newType, answers: nextAnswers });
  };

  const handleAddOption = (q: Question) => {
    const next = [
      ...q.answers,
      {
        id: `a-${Date.now()}-${q.answers.length}`,
        content: '',
        isCorrect: false,
      },
    ];
    onUpdateQuestion({ ...q, answers: next });
  };

  const handleRemoveOption = (q: Question, ansId: string) => {
    onUpdateQuestion({ ...q, answers: q.answers.filter(a => a.id !== ansId) });
  };

  const handleReviewExam = async () => {
    setIsReviewing(true);
    setReviewResults({});
    try {
      const results = await reviewQuestionsAI(questions);
      const resultsMap: Record<string, ReviewResult> = {};
      results.forEach(r => {
        resultsMap[r.questionId] = r;
      });
      setReviewResults(resultsMap);
      setShowReviewLabels(true);
      const mismatches = results.filter(r => !r.isMatch).length;
      onNotify({
        type: mismatches > 0 ? 'warning' : 'success',
        title: 'AI đã soát lỗi xong',
        description:
          mismatches > 0
            ? `Phát hiện ${mismatches} câu có đáp án khác đề xuất của AI.`
            : 'Tất cả đáp án đều khớp với đánh giá của AI!',
      });
    } catch (error) {
      onNotify({
        type: 'error',
        title: 'Lỗi khi AI soát lỗi',
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsReviewing(false);
    }
  };

  const handleStandardize = async () => {
    setIsStandardizing(true);
    try {
      const standardizedQuestions = await standardizeQuestionsAI(questions);
      onLoadQuestions(standardizedQuestions);
      onNotify({
        type: 'success',
        title: 'Đã chuẩn hóa đề thi',
        description: 'Đã chuẩn hóa chính tả, dấu câu và viết hoa cho toàn bộ câu hỏi.',
      });
    } catch (error) {
      onNotify({
        type: 'error',
        title: 'Lỗi khi chuẩn hóa đề',
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsStandardizing(false);
    }
  };

  const applyAiSuggestion = (q: Question, result: ReviewResult) => {
    if (q.questionType === 'TF' && result.suggestedTruths) {
      const updatedAnswers = q.answers.map((a, idx) => ({
        ...a,
        isCorrect: result.suggestedTruths![idx] ?? false,
      }));
      onUpdateQuestion({ ...q, answers: updatedAnswers });
      setReviewResults(prev => ({
        ...prev,
        [q.id]: { ...prev[q.id], isMatch: true },
      }));
    } else if (
      result.suggestedAnswerIndex !== undefined &&
      result.suggestedAnswerIndex >= 0 &&
      result.suggestedAnswerIndex < q.answers.length
    ) {
      const correctAnsId = q.answers[result.suggestedAnswerIndex].id;
      handleSetCorrect(q, correctAnsId);
    }
  };

  const handleLoadJsonInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onImportJsonFile(file);
    if (e.target) e.target.value = '';
  };

  if (questions.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-800 h-full flex flex-col items-center justify-center p-8 text-center text-slate-400 dark:text-slate-500 transition-colors">
        <div className="w-20 h-20 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl flex items-center justify-center mb-5 bg-slate-50 dark:bg-slate-800/70">
          <Layers size={36} className="text-slate-400 dark:text-slate-500" />
        </div>
        <p className="text-base sm:text-lg font-bold text-slate-700 dark:text-slate-200">
          Chưa có câu hỏi nào trong ngân hàng đề
        </p>
        <p className="text-xs sm:text-sm mt-1.5 mb-6 max-w-sm leading-relaxed">
          Nhập văn bản, tải file Word (.docx), ảnh đề thi hoặc bấm <strong>Đề mẫu</strong> để trải nghiệm ngay trộn đề theo mã số hoặc lời bài hát.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <input type="file" accept=".json" className="hidden" ref={fileInputRef} onChange={handleLoadJsonInput} />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold transition-colors"
          >
            <Upload size={16} />
            Mở File JSON
          </button>
          <button
            type="button"
            onClick={() => {
              onAddQuestion('MCQ');
              setIsEditing(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl text-sm font-semibold transition-colors"
          >
            <Plus size={16} />
            Tạo câu hỏi mới
          </button>
        </div>
      </div>
    );
  }

  const mismatchCount = Object.values(reviewResults).filter((r: ReviewResult) => !r.isMatch).length;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-800 h-full flex flex-col overflow-hidden transition-colors">
      {/* Toolbar Tier 1: Primary Actions */}
      <div className="p-3 sm:p-4 border-b border-slate-100 dark:border-slate-800 space-y-2.5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsEditing(v => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                isEditing
                  ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 ring-2 ring-amber-400/70'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {isEditing ? <Save size={14} /> : <Edit3 size={14} />}
              <span>{isEditing ? 'Xong' : 'Sửa đề'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onAddQuestion('MCQ');
                setIsEditing(true);
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
              title="Thêm câu hỏi thủ công"
            >
              <Plus size={14} />
              <span className="hidden sm:inline">Thêm câu</span>
            </button>

            <button
              type="button"
              onClick={onCleanCurrent}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
              title="Làm sạch tag [NB]/[TH], Bài X:, đáp án tự luận"
            >
              <Eraser size={14} />
              <span className="hidden sm:inline">Làm sạch</span>
            </button>

            <button
              type="button"
              onClick={handleStandardize}
              disabled={isStandardizing}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-fuchsia-50 dark:bg-fuchsia-950/40 text-fuchsia-700 dark:text-fuchsia-300 hover:bg-fuchsia-100 dark:hover:bg-fuchsia-900/50 transition-colors disabled:opacity-50"
              title="AI chuẩn hóa dấu câu, chính tả"
            >
              {isStandardizing ? <Loader2 className="animate-spin" size={14} /> : <Wand2 size={14} />}
              <span className="hidden md:inline">{isStandardizing ? 'Đang xử lý...' : 'Chuẩn hóa'}</span>
            </button>

            <button
              type="button"
              onClick={handleReviewExam}
              disabled={isReviewing}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 ${
                showReviewLabels
                  ? 'bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300 ring-1 ring-teal-400'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-teal-50 hover:text-teal-700'
              }`}
              title="AI kiểm tra đáp án"
            >
              {isReviewing ? <Loader2 className="animate-spin" size={14} /> : <Brain size={14} />}
              <span className="hidden md:inline">{isReviewing ? 'Đang chấm...' : 'AI Soát lỗi'}</span>
            </button>

            {showReviewLabels && mismatchCount > 0 && (
              <span className="text-xs font-bold text-red-600 bg-red-100 dark:bg-red-900/40 dark:text-red-300 px-2 py-1 rounded-full">
                {mismatchCount} lệch
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onSaveJson}
              className="text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors"
              title="Lưu đề ra file JSON"
            >
              <Download size={14} />
              <span className="hidden sm:inline">Lưu</span>
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors"
              >
                <Trash2 size={14} />
                <span className="hidden sm:inline">Xóa hết</span>
              </button>
            ) : (
              <div className="flex items-center gap-1 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl px-2 py-1">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="text-xs font-bold text-red-600 dark:text-red-300 hover:underline px-1"
                >
                  Xác nhận xóa
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-xs text-slate-500 hover:text-slate-700 px-1"
                >
                  Hủy
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Toolbar Tier 2: Search + Type Filter Pills */}
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'ALL', label: `Tất cả (${questions.length})` },
                { id: 'MCQ', label: `TN (${counts.mcq})` },
                { id: 'TF', label: `Đ/S (${counts.tf})` },
                { id: 'ESSAY', label: `TL (${counts.essay})` },
                ...(warningQuestionIds.size > 0
                  ? [{ id: 'WARN' as FilterTab, label: `Cảnh báo (${warningQuestionIds.size})` }]
                  : []),
              ] as { id: FilterTab; label: string }[]
            ).map(pill => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilterTab(pill.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  filterTab === pill.id
                    ? pill.id === 'WARN'
                      ? 'bg-amber-500 text-white'
                      : 'bg-indigo-600 text-white shadow-sm'
                    : pill.id === 'WARN'
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-48">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Tìm nhanh câu hỏi..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
        </div>
      </div>

      {/* Duplicate Questions Banner */}
      {duplicateCount > 0 && (
        <div className="mx-3 sm:mx-4 mt-3 px-3 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 rounded-xl text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={14} className="shrink-0 text-rose-600 dark:text-rose-400" />
            <span className="truncate">
              Phát hiện <strong>{duplicateCount} câu bị trùng lặp</strong> (có thể do tải file Word 2 lần).
            </span>
          </div>
          <button
            type="button"
            onClick={handleRemoveDuplicates}
            className="shrink-0 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold transition-colors"
          >
            Xóa câu trùng
          </button>
        </div>
      )}

      {/* Compact Validation Banner */}
      {validationWarnings.length > 0 && (
        <div className="mx-3 sm:mx-4 mt-3 px-3 py-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200 rounded-xl text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="truncate">
              <strong>{validationWarnings.length} cảnh báo</strong> (VD: {validationWarnings[0].message})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFilterTab(filterTab === 'WARN' ? 'ALL' : 'WARN')}
            className="shrink-0 font-bold underline hover:opacity-80"
          >
            {filterTab === 'WARN' ? 'Xem tất cả' : 'Lọc câu lỗi'}
          </button>
        </div>
      )}

      {/* Question List */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3.5 bg-slate-50/50 dark:bg-slate-950/40">
        {filteredQuestions.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            Không có câu hỏi nào khớp với bộ lọc hiện tại.
          </div>
        ) : (
          filteredQuestions.map(({ q, originalIndex }) => {
            const review = reviewResults[q.id];
            const hasMismatch = review && !review.isMatch;
            const isTF = q.questionType === 'TF';
            const isEssay = q.questionType === 'ESSAY';
            const qWarnings = validationWarnings.filter(w => w.questionId === q.id);

            return (
              <div
                key={q.id}
                className={`bg-white dark:bg-slate-800/90 p-4 rounded-xl shadow-sm border transition-all relative ${
                  hasMismatch
                    ? 'border-red-300 dark:border-red-800 ring-1 ring-red-100 dark:ring-red-900/30'
                    : qWarnings.length > 0
                    ? 'border-amber-300 dark:border-amber-800/70'
                    : isEditing
                    ? 'border-amber-200 dark:border-amber-800/60'
                    : 'border-slate-200/70 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {/* Card Header */}
                <div className="flex justify-between items-center gap-2 mb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center justify-center min-w-[2rem] h-7 px-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold">
                      Câu {originalIndex + 1}
                    </span>

                    {isEditing ? (
                      <select
                        value={q.questionType || 'MCQ'}
                        onChange={e => handleChangeType(q, e.target.value as QuestionType)}
                        className="text-xs font-semibold px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 text-slate-700 dark:text-slate-100 outline-none"
                      >
                        <option value="MCQ">Trắc nghiệm</option>
                        <option value="TF">Đúng / Sai</option>
                        <option value="ESSAY">Tự luận</option>
                      </select>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] uppercase font-bold tracking-wider border ${
                          isTF
                            ? 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800'
                            : isEssay
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                        }`}
                      >
                        {isTF ? 'Đúng/Sai' : isEssay ? 'Tự luận' : 'Trắc nghiệm'}
                      </span>
                    )}

                    {isEssay && isEditing && (
                      <input
                        type="number"
                        step="0.25"
                        min={0}
                        placeholder="Điểm"
                        value={q.points ?? ''}
                        onChange={e =>
                          onUpdateQuestion({
                            ...q,
                            points: e.target.value === '' ? undefined : Number(e.target.value),
                          })
                        }
                        className="w-20 px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 outline-none"
                      />
                    )}

                    {!isEssay && (
                      <button
                        type="button"
                        onClick={() => onUpdateQuestion({ ...q, keepOrder: !q.keepOrder })}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                          q.keepOrder
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                            : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-600'
                        }`}
                        title={
                          q.keepOrder
                            ? 'Đang khóa thứ tự đáp án A,B,C,D khi trộn (bấm để mở khóa)'
                            : 'Khóa thứ tự đáp án (dùng cho câu có "Cả A, B, C đều đúng")'
                        }
                      >
                        {q.keepOrder ? <Lock size={11} /> : <Unlock size={11} />}
                        <span>{q.keepOrder ? 'Giữ thứ tự' : 'Đảo đáp án'}</span>
                      </button>
                    )}

                    {review && !isEssay && (
                      <div
                        className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                          review.isMatch
                            ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800'
                            : 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800'
                        }`}
                      >
                        {review.isMatch ? <Check size={11} /> : <AlertTriangle size={11} />}
                        <span>{review.isMatch ? 'AI Đồng ý' : 'AI Lệch'}</span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteQuestion(q.id)}
                    className="text-slate-400 hover:text-red-500 dark:hover:text-red-400 transition-colors p-1 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40"
                    title="Xóa câu hỏi này"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                {/* Stem */}
                <div className="mb-3">
                  {isEditing ? (
                    <textarea
                      value={q.content}
                      onChange={e => onUpdateQuestion({ ...q, content: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-mono focus:ring-2 focus:ring-amber-500 outline-none"
                      rows={3}
                    />
                  ) : (
                    <div className="text-slate-800 dark:text-slate-100 font-medium text-sm leading-relaxed">
                      <MathRenderer content={q.content} />
                    </div>
                  )}
                </div>

                {/* Answers */}
                {!isEssay && (
                  <div className={`grid gap-2.5 ${isTF ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                    {q.answers.map((ans, aIdx) => (
                      <div
                        key={ans.id}
                        className={`relative text-sm p-2.5 rounded-xl border flex items-start gap-2.5 transition-colors ${
                          !isTF && ans.isCorrect
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                            : 'bg-slate-50/80 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-700/70 text-slate-700 dark:text-slate-300'
                        }`}
                        onClick={() => !isTF && handleSetCorrect(q, ans.id)}
                        style={{ cursor: !isTF ? 'pointer' : 'default' }}
                        title={!isTF ? 'Nhấn để chọn đáp án đúng' : undefined}
                      >
                        <span
                          className={`font-bold shrink-0 mt-0.5 text-xs ${
                            !isTF && ans.isCorrect
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {isTF ? String.fromCharCode(97 + aIdx) : String.fromCharCode(65 + aIdx)}.
                        </span>

                        <div className="flex-1 min-w-0 text-sm">
                          {isEditing ? (
                            <input
                              type="text"
                              value={ans.content}
                              onChange={e => {
                                const updatedAnswers = q.answers.map(a =>
                                  a.id === ans.id ? { ...a, content: e.target.value } : a
                                );
                                onUpdateQuestion({ ...q, answers: updatedAnswers });
                              }}
                              onClick={e => e.stopPropagation()}
                              className="w-full bg-transparent border-b border-slate-300 dark:border-slate-600 focus:border-amber-500 outline-none pb-0.5 text-sm"
                            />
                          ) : (
                            <MathRenderer content={ans.content} />
                          )}
                        </div>

                        {!isTF &&
                          (ans.isCorrect ? (
                            <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            isEditing && (
                              <div className="w-4 h-4 rounded-full border-2 border-slate-300 dark:border-slate-600 shrink-0 mt-0.5" />
                            )
                          ))}

                        {isTF && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              handleSetCorrect(q, ans.id);
                            }}
                            className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border transition-all shrink-0 ${
                              ans.isCorrect
                                ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                : 'bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800'
                            }`}
                          >
                            {ans.isCorrect ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                            <span>{ans.isCorrect ? 'ĐÚNG' : 'SAI'}</span>
                          </button>
                        )}

                        {isEditing && q.answers.length > 2 && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              handleRemoveOption(q, ans.id);
                            }}
                            className="text-slate-400 hover:text-red-500 p-0.5 shrink-0"
                            title="Xóa phương án"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {!isEssay && isEditing && (
                  <button
                    type="button"
                    onClick={() => handleAddOption(q)}
                    className="mt-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                  >
                    <Plus size={13} /> Thêm phương án
                  </button>
                )}

                {qWarnings.length > 0 && (
                  <div className="mt-2.5 text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle size={12} className="shrink-0" />
                    <span>{qWarnings.map(w => w.message).join(' • ')}</span>
                  </div>
                )}

                {/* AI Suggestion Box */}
                {hasMismatch && (
                  <div className="mt-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl p-3 text-xs flex flex-col sm:flex-row gap-2.5 items-start">
                    <div className="flex-1">
                      <p className="font-bold text-red-700 dark:text-red-300 mb-1 flex items-center gap-1.5 flex-wrap">
                        <Brain size={13} />
                        AI đề xuất:
                        {isTF ? (
                          <span className="font-normal flex flex-wrap gap-1.5">
                            {review.suggestedTruths?.map((t, i) => (
                              <span key={i} className={t ? 'text-emerald-600 font-bold' : 'text-red-500'}>
                                {String.fromCharCode(97 + i)}:{t ? 'Đ' : 'S'}
                              </span>
                            ))}
                          </span>
                        ) : review.suggestedAnswerIndex !== undefined &&
                          review.suggestedAnswerIndex >= 0 &&
                          review.suggestedAnswerIndex < q.answers.length ? (
                          <span>{String.fromCharCode(65 + review.suggestedAnswerIndex)}</span>
                        ) : (
                          <span>Không rõ</span>
                        )}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300 italic">"{review.explanation}"</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => applyAiSuggestion(q, review)}
                      className="shrink-0 px-3 py-1.5 bg-white dark:bg-slate-800 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-300 font-bold rounded-lg hover:bg-red-50 dark:hover:bg-red-900/30 shadow-sm"
                    >
                      Sửa theo AI
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Clean Action Footer leading smoothly into Tier 2: Mix & Export Studio */}
      <div className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Sẵn sàng: <strong className="text-slate-800 dark:text-slate-100">{counts.mcq} TN</strong> ·{' '}
          <strong className="text-slate-800 dark:text-slate-100">{counts.tf} Đ/S</strong> ·{' '}
          <strong className="text-slate-800 dark:text-slate-100">{counts.essay} TL</strong>
        </div>

        <button
          type="button"
          onClick={onGoToMix}
          className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white rounded-xl text-sm font-bold shadow-lg shadow-indigo-500/25 transition-all flex items-center justify-center gap-2 active:scale-[0.98]"
        >
          <Sparkles size={16} />
          <span>Cấu hình Trộn & Xuất Đề</span>
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
};

export default PreviewSection;
