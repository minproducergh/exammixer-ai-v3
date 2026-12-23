import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Question,
  QuestionType,
  ExamStructure,
  ExamCodeMode,
  LyricsCodeConfig,
  ShuffleOptions,
  SourceExamBank,
  ImportMode,
  ToastMessage,
} from './types';
import { CleanOptions, DEFAULT_CLEAN_OPTIONS, cleanQuestions } from './services/cleanService';
import { DEFAULT_LYRICS_CONFIG } from './services/lyricsCodeService';
import { DEFAULT_SHUFFLE_OPTIONS } from './services/shuffleService';
import InputSection from './components/InputSection';
import PreviewSection from './components/PreviewSection';
import MixExportStudio from './components/MixExportStudio';
import StandardizeStudio from './components/StandardizeStudio';
import SettingsModal from './components/SettingsModal';
import ToastContainer from './components/ToastContainer';
import { parseTextExamAI, parseImageExamAI } from './services/geminiService';
import { processAndDownloadZip } from './services/exportService';
import { parseTextLocal, localConfidence } from './services/localParserService';
import { HeaderConfig } from './services/docxService';
import saveAs from 'file-saver';
import {
  BrainCircuit,
  Moon,
  Sun,
  Settings,
  FileInput,
  ListChecks,
  Shuffle,
  Music,
  Maximize2,
  Columns2,
  Plus,
  X,
  Trash2,
  FileCheck2,
} from 'lucide-react';

const DRAFT_STORAGE_KEY = 'exammixer_v3_draft';
const THEME_STORAGE_KEY = 'exammixer_v3_theme';

const DEFAULT_HEADER_CONFIG: HeaderConfig = {
  departmentName: 'SỞ GD & ĐT TP ĐÀ NẴNG',
  schoolName: 'TRƯỜNG THPT TRẦN QUÝ CÁP',
  examName: 'KIỂM TRA GIỮA KỲ II',
  year: '2025 - 2026',
  subject: 'LỊCH SỬ - LỚP 10',
  time: '45 Phút',
  officialText: 'ĐỀ CHÍNH THỨC',
  sectionPoints: { mcq: 3.0, tf: 4.0, essay: 3.0 },
};

const BANK_ACTIVE_CLASSES = [
  'bg-indigo-600 text-white shadow-sm',
  'bg-emerald-600 text-white shadow-sm',
  'bg-amber-600 text-white shadow-sm',
  'bg-rose-600 text-white shadow-sm',
  'bg-cyan-600 text-white shadow-sm',
  'bg-fuchsia-600 text-white shadow-sm',
];

const createEmptyBank = (index = 1, name?: string): SourceExamBank => ({
  id: `bank-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  name: name || `Đề gốc ${index}`,
  questions: [],
});

type DesktopTier = 'author' | 'mix' | 'standardize';
type MobileTab = 'input' | 'questions' | 'mix' | 'standardize';

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function hydrateInitialBanks(draft: any): SourceExamBank[] {
  if (Array.isArray(draft?.banks) && draft.banks.length > 0) {
    return draft.banks.map((b: any, idx: number) => ({
      id: typeof b?.id === 'string' ? b.id : `bank-init-${idx + 1}`,
      name: typeof b?.name === 'string' && b.name.trim() ? b.name : `Đề gốc ${idx + 1}`,
      questions: Array.isArray(b?.questions) ? b.questions : [],
    }));
  }
  const migrated: SourceExamBank[] = [
    {
      id: 'bank-1',
      name: 'Đề gốc 1',
      questions: Array.isArray(draft?.questions) ? draft.questions : [],
    },
  ];
  if (Array.isArray(draft?.secondaryQuestions) && draft.secondaryQuestions.length > 0) {
    migrated.push({
      id: 'bank-2',
      name: 'Đề gốc 2',
      questions: draft.secondaryQuestions,
    });
  }
  return migrated;
}

const App: React.FC = () => {
  const initialDraft = useMemo(() => loadDraft(), []);
  const initialBanks = useMemo(() => hydrateInitialBanks(initialDraft), [initialDraft]);

  const [banks, setBanks] = useState<SourceExamBank[]>(initialBanks);
  const [activeBankId, setActiveBankId] = useState<string>(initialBanks[0].id);
  const [interleaveBanks, setInterleaveBanks] = useState<boolean>(
    typeof initialDraft?.interleaveBanks === 'boolean'
      ? initialDraft.interleaveBanks
      : initialBanks.filter(b => b.questions.length > 0).length > 1
  );
  const [importMode, setImportMode] = useState<ImportMode>('new-bank');
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const [headerConfig, setHeaderConfig] = useState<HeaderConfig>(
    initialDraft?.headerConfig
      ? { ...DEFAULT_HEADER_CONFIG, ...initialDraft.headerConfig }
      : DEFAULT_HEADER_CONFIG
  );
  const [cleanOptions, setCleanOptions] = useState<CleanOptions>(
    initialDraft?.cleanOptions
      ? { ...DEFAULT_CLEAN_OPTIONS, ...initialDraft.cleanOptions }
      : DEFAULT_CLEAN_OPTIONS
  );
  const [codeMode, setCodeMode] = useState<ExamCodeMode>(
    initialDraft?.codeMode === 'lyrics' ? 'lyrics' : 'numeric'
  );
  const [lyricsConfig, setLyricsConfig] = useState<LyricsCodeConfig>(
    initialDraft?.lyricsConfig
      ? { ...DEFAULT_LYRICS_CONFIG, ...initialDraft.lyricsConfig }
      : DEFAULT_LYRICS_CONFIG
  );
  const [variantCount, setVariantCount] = useState<number>(
    typeof initialDraft?.variantCount === 'number' ? initialDraft.variantCount : 4
  );
  const [startCode, setStartCode] = useState<number>(
    typeof initialDraft?.startCode === 'number' ? initialDraft.startCode : 101
  );
  const [step, setStep] = useState<number>(
    typeof initialDraft?.step === 'number' ? initialDraft.step : 1
  );
  const [seed, setSeed] = useState<string>(typeof initialDraft?.seed === 'string' ? initialDraft.seed : '');
  const [shuffleOptions, setShuffleOptions] = useState<ShuffleOptions>(
    initialDraft?.shuffleOptions
      ? { ...DEFAULT_SHUFFLE_OPTIONS, ...initialDraft.shuffleOptions }
      : DEFAULT_SHUFFLE_OPTIONS
  );

  const [desktopTier, setDesktopTier] = useState<DesktopTier>('author');
  const [mobileTab, setMobileTab] = useState<MobileTab>('input');
  const [expandQuestions, setExpandQuestions] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const activeBank = useMemo(
    () => banks.find(b => b.id === activeBankId) || banks[0],
    [banks, activeBankId]
  );

  const totalQuestionsAllBanks = useMemo(
    () => banks.reduce((sum, b) => sum + b.questions.length, 0),
    [banks]
  );

  const nonEmptyBankCount = useMemo(
    () => banks.filter(b => b.questions.length > 0).length,
    [banks]
  );

  const notify = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts(prev => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  // Theme initialization & persistence
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY) as 'light' | 'dark' | null;
      const prefersDark =
        window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const resolved = saved || (prefersDark ? 'dark' : 'light');
      setTheme(resolved);
      document.documentElement.classList.toggle('dark', resolved === 'dark');
    } catch {}
  }, []);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {}
  };

  // Persist helper (used both by debounce and immediately on destructive clears!)
  const persistDraftNow = useCallback(
    (nextBanks: SourceExamBank[], nextInterleave: boolean) => {
      try {
        localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({
            banks: nextBanks,
            interleaveBanks: nextInterleave,
            headerConfig,
            cleanOptions,
            codeMode,
            lyricsConfig,
            variantCount,
            startCode,
            step,
            seed,
            shuffleOptions,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
    },
    [headerConfig, cleanOptions, codeMode, lyricsConfig, variantCount, startCode, step, seed, shuffleOptions]
  );

  // Auto-save draft to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      persistDraftNow(banks, interleaveBanks);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [banks, interleaveBanks, persistDraftNow]);

  const updateActiveBankQuestions = useCallback(
    (updater: (prev: Question[]) => Question[]) => {
      setBanks(prev =>
        prev.map(b => (b.id === activeBank.id ? { ...b, questions: updater(b.questions) } : b))
      );
    },
    [activeBank.id]
  );

  /**
   * Nạp câu hỏi mới theo chế độ importMode:
   * - 'new-bank' (mặc định): nếu đề đang chọn đang trống thì nạp vào đó; nếu đã có câu thì tự tạo 1 Đề gốc mới!
   * - 'replace': ghi đè đề đang chọn
   * - 'append': gộp thêm vào đề đang chọn
   */
  const applyIncomingExam = useCallback(
    (incoming: Question[], sourceName?: string): string => {
      let targetBankName = activeBank.name;
      setBanks(prev => {
        const curIdx = prev.findIndex(b => b.id === activeBank.id);
        const cur = curIdx >= 0 ? prev[curIdx] : prev[0];

        if (importMode === 'new-bank') {
          // Nếu bank đang chọn đang trống -> điền luôn vào bank đó (và đặt tên theo file nếu có)
          if (cur && cur.questions.length === 0) {
            const nextName = sourceName || cur.name;
            targetBankName = nextName;
            return prev.map(b => (b.id === cur.id ? { ...b, name: nextName, questions: incoming } : b));
          }
          // Đã có câu -> tự tạo Đề gốc mới
          const newIndex = prev.length + 1;
          const newBank: SourceExamBank = {
            id: `bank-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: sourceName || `Đề gốc ${newIndex}`,
            questions: incoming,
          };
          targetBankName = newBank.name;
          setActiveBankId(newBank.id);
          setInterleaveBanks(true);
          return [...prev, newBank];
        }

        if (importMode === 'replace') {
          const nextName = sourceName || cur.name;
          targetBankName = nextName;
          return prev.map(b => (b.id === cur.id ? { ...b, name: nextName, questions: incoming } : b));
        }

        // 'append'
        targetBankName = cur.name;
        return prev.map(b => (b.id === cur.id ? { ...b, questions: [...b.questions, ...incoming] } : b));
      });
      return targetBankName;
    },
    [activeBank.id, activeBank.name, importMode]
  );

  const handleAddEmptyBank = () => {
    const newBank = createEmptyBank(banks.length + 1);
    setBanks(prev => [...prev, newBank]);
    setActiveBankId(newBank.id);
    setMobileTab('input');
  };

  const handleRemoveBank = (bankId: string) => {
    setBanks(prev => {
      const remaining = prev.filter(b => b.id !== bankId);
      const nextBanks = remaining.length > 0 ? remaining : [createEmptyBank(1)];
      const nextInterleave = nextBanks.filter(b => b.questions.length > 0).length > 1 ? interleaveBanks : false;
      if (bankId === activeBank.id || !nextBanks.some(b => b.id === activeBankId)) {
        setActiveBankId(nextBanks[0].id);
      }
      setInterleaveBanks(nextInterleave);
      persistDraftNow(nextBanks, nextInterleave);
      return nextBanks;
    });
    notify({ type: 'info', title: 'Đã xóa bộ đề gốc' });
  };

  const handleClearCurrentBank = () => {
    setBanks(prev => {
      const nextBanks = prev.map(b => (b.id === activeBank.id ? { ...b, questions: [] } : b));
      const nextInterleave = nextBanks.filter(b => b.questions.length > 0).length > 1 ? interleaveBanks : false;
      setInterleaveBanks(nextInterleave);
      persistDraftNow(nextBanks, nextInterleave);
      return nextBanks;
    });
    notify({ type: 'info', title: `Đã xóa sạch toàn bộ câu hỏi của ${activeBank.name}` });
  };

  const handleResetAllBanks = () => {
    const fresh = [createEmptyBank(1)];
    setBanks(fresh);
    setActiveBankId(fresh[0].id);
    setInterleaveBanks(false);
    setConfirmResetAll(false);
    persistDraftNow(fresh, false);
    notify({ type: 'info', title: 'Đã xóa sạch toàn bộ tất cả các đề gốc' });
  };

  const handleParseText = async (text: string, opts?: { useAI?: boolean; sourceName?: string }) => {
    setIsProcessing(true);
    try {
      if (!opts?.useAI) {
        const local = parseTextLocal(text, cleanOptions);
        if (local.questions.length > 0 && localConfidence(local) >= 0.6) {
          const targetName = applyIncomingExam(local.questions, opts?.sourceName);
          setMobileTab('questions');
          notify({
            type: 'success',
            title: `Đã nạp ${local.questions.length} câu vào "${targetName}"`,
            description: local.warnings.length
              ? `${local.warnings.length} cảnh báo nhẹ — kiểm tra trong danh sách câu hỏi.`
              : 'Phân tích nhanh không cần API Key.',
          });
          return;
        }
      }
      const parsed = await parseTextExamAI(text);
      const cleaned = cleanQuestions(parsed, cleanOptions);
      const targetName = applyIncomingExam(cleaned, opts?.sourceName);
      setMobileTab('questions');
      notify({
        type: 'success',
        title: `AI đã nạp ${cleaned.length} câu vào "${targetName}"`,
      });
    } catch (err) {
      notify({
        type: 'error',
        title: 'Không thể phân tích văn bản',
        description:
          err instanceof Error
            ? err.message
            : 'Kiểm tra lại định dạng câu hỏi hoặc cấu hình API Key.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleLoadLocalQuestions = (
    loaded: Question[],
    warnings: { index: number; message: string }[],
    sourceName?: string
  ) => {
    const targetName = applyIncomingExam(loaded, sourceName);
    setMobileTab('questions');
    notify({
      type: 'success',
      title: `Đã nạp ${loaded.length} câu từ Word vào "${targetName}"`,
      description: warnings.length
        ? `${warnings.length} câu có lưu ý cần kiểm tra lại.`
        : 'Mỗi file Word trở thành 1 Đề gốc căn cứ riêng.',
    });
  };

  const handleParseImage = async (base64Image: string, mimeType: string, sourceName?: string) => {
    setIsProcessing(true);
    try {
      const parsed = await parseImageExamAI(base64Image, mimeType);
      const cleaned = cleanQuestions(parsed, cleanOptions);
      const targetName = applyIncomingExam(cleaned, sourceName);
      setMobileTab('questions');
      notify({
        type: 'success',
        title: `AI đã trích xuất ${cleaned.length} câu vào "${targetName}"`,
      });
    } catch (err) {
      notify({
        type: 'error',
        title: 'Không thể phân tích ảnh',
        description:
          err instanceof Error ? err.message : 'Vui lòng kiểm tra API Key trong phần Cài đặt.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUpdateQuestion = (updatedQ: Question) => {
    updateActiveBankQuestions(prev => prev.map(q => (q.id === updatedQ.id ? updatedQ : q)));
  };

  const handleDeleteQuestion = (id: string) => {
    updateActiveBankQuestions(prev => prev.filter(q => q.id !== id));
  };

  const handleAddQuestion = (type: QuestionType) => {
    const now = Date.now();
    const newQ: Question = {
      id: `q-${now}-${Math.random().toString(36).slice(2, 6)}`,
      content: 'Nhập nội dung câu hỏi mới...',
      questionType: type,
      answers:
        type === 'ESSAY'
          ? []
          : [0, 1, 2, 3].map(i => ({
              id: `a-${now}-${i}`,
              content: `Phương án ${String.fromCharCode(65 + i)}`,
              isCorrect: i === 0,
            })),
    };
    updateActiveBankQuestions(prev => [...prev, newQ]);
    setMobileTab('questions');
  };

  const handleCleanCurrent = () => {
    updateActiveBankQuestions(prev => cleanQuestions(prev, cleanOptions));
    notify({
      type: 'success',
      title: `Đã làm sạch "${activeBank.name}"`,
      description: 'Đã lọc ký tự không phù hợp, cụm chỉ bài, tag nhận thức và đáp án tự luận theo tùy chọn.',
    });
  };

  const handleSaveJson = () => {
    const payload = {
      version: 4,
      exportedAt: new Date().toISOString(),
      banks,
      interleaveBanks,
      headerConfig,
      codeMode,
      lyricsConfig,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    saveAs(blob, 'exammixer_backup.json');
    notify({ type: 'success', title: 'Đã lưu file sao lưu JSON' });
  };

  const handleImportJsonFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = event => {
      try {
        const parsed = JSON.parse(String(event.target?.result || ''));
        if (Array.isArray(parsed)) {
          const targetName = applyIncomingExam(parsed, file.name.replace(/\.json$/i, ''));
          setMobileTab('questions');
          notify({ type: 'success', title: `Đã mở ${parsed.length} câu vào "${targetName}"` });
        } else if (parsed && Array.isArray(parsed.banks) && parsed.banks.length > 0) {
          const restored = hydrateInitialBanks(parsed);
          setBanks(restored);
          setActiveBankId(restored[0].id);
          if (typeof parsed.interleaveBanks === 'boolean') setInterleaveBanks(parsed.interleaveBanks);
          if (parsed.headerConfig) setHeaderConfig(prev => ({ ...prev, ...parsed.headerConfig }));
          if (parsed.codeMode === 'lyrics' || parsed.codeMode === 'numeric') setCodeMode(parsed.codeMode);
          if (parsed.lyricsConfig) setLyricsConfig(prev => ({ ...prev, ...parsed.lyricsConfig }));
          setMobileTab('questions');
          notify({ type: 'success', title: `Đã khôi phục ${restored.length} đề gốc & cấu hình` });
        } else if (parsed && Array.isArray(parsed.questions)) {
          const restored = hydrateInitialBanks(parsed);
          setBanks(restored);
          setActiveBankId(restored[0].id);
          if (parsed.headerConfig) setHeaderConfig(prev => ({ ...prev, ...parsed.headerConfig }));
          if (parsed.codeMode === 'lyrics' || parsed.codeMode === 'numeric') setCodeMode(parsed.codeMode);
          if (parsed.lyricsConfig) setLyricsConfig(prev => ({ ...prev, ...parsed.lyricsConfig }));
          setMobileTab('questions');
          notify({ type: 'success', title: `Đã khôi phục ${parsed.questions.length} câu & cấu hình` });
        } else {
          notify({ type: 'error', title: 'File JSON không đúng định dạng đề thi' });
        }
      } catch {
        notify({ type: 'error', title: 'Không thể đọc file JSON' });
      }
    };
    reader.readAsText(file);
  };

  const handleShuffleAndExport = async (config: {
    variantCount: number;
    startCode: number;
    step: number;
    headerConfig: HeaderConfig;
    seed?: string;
    structure?: ExamStructure;
    shuffleOptions: ShuffleOptions;
    codeMode: ExamCodeMode;
    lyricsConfig: LyricsCodeConfig;
    interleaveBanks: boolean;
  }) => {
    const nonEmpty = banks.filter(b => b.questions.length > 0);
    if (nonEmpty.length === 0) return;

    setIsExporting(true);
    setExportProgress({ current: 0, total: config.variantCount, label: 'Đang chuẩn bị...' });
    try {
      const baseTitle = config.headerConfig.subject?.trim() || 'De_Kiem_Tra';
      const result = await processAndDownloadZip(nonEmpty[0].questions, {
        ...config,
        sourceBanks: nonEmpty.map(b => ({ name: b.name, questions: b.questions })),
        baseTitle,
        onProgress: (current, total, label) => setExportProgress({ current, total, label }),
      });

      if (result.errors.length > 0) {
        notify({
          type: 'warning',
          title: `Xuất hoàn tất kèm ${result.errors.length} lỗi`,
          description: 'Xem chi tiết trong file _LOI.txt bên trong gói ZIP.',
        });
      } else {
        notify({
          type: 'success',
          title: `Đã tải gói ZIP gồm ${result.variants.length} đề thi!`,
          description:
            config.interleaveBanks && nonEmpty.length > 1
              ? `Trộn xen kẽ từ ${nonEmpty.length} đề gốc + bảng đáp án Excel.`
              : 'Bao gồm các file Word (.docx) và ma trận đáp án Bang_Dap_An.xlsx.',
        });
      }
    } catch (e) {
      console.error(e);
      notify({
        type: 'error',
        title: 'Có lỗi khi tạo file xuất',
        description: e instanceof Error ? e.message : 'Vui lòng thử lại.',
      });
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const goToMixStudio = () => {
    setDesktopTier('mix');
    setMobileTab('mix');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goBackToEditor = (targetBankId?: string) => {
    if (targetBankId === '__NEW__') {
      handleAddEmptyBank();
      setDesktopTier('author');
      setMobileTab('input');
      return;
    }
    if (targetBankId && banks.some(b => b.id === targetBankId)) {
      setActiveBankId(targetBankId);
    }
    setDesktopTier('author');
    setMobileTab('questions');
  };

  const bankSwitcherBar = (
    <div className="mb-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3 py-2 shadow-sm flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 flex-wrap">
        {banks.map((bank, idx) => {
          const isActive = bank.id === activeBank.id;
          const activeStyle = BANK_ACTIVE_CLASSES[idx % BANK_ACTIVE_CLASSES.length];
          return (
            <div
              key={bank.id}
              className={`inline-flex items-center rounded-xl transition-all ${
                isActive
                  ? activeStyle
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveBankId(bank.id)}
                className="pl-3 pr-2 py-1.5 text-xs font-bold flex items-center gap-1.5"
              >
                <span className="max-w-[140px] truncate">{bank.name}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {bank.questions.length}
                </span>
              </button>
              {banks.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveBank(bank.id)}
                  className={`pr-2 pl-0.5 py-1.5 rounded-r-xl transition-opacity ${
                    isActive ? 'text-white/80 hover:text-white' : 'text-slate-400 hover:text-red-500'
                  }`}
                  title={`Xóa hẳn ${bank.name}`}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={handleAddEmptyBank}
          className="px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1 transition-colors"
          title="Tạo thêm 1 bộ đề gốc căn cứ mới (hỗ trợ 2, 3, 4... đề gốc)"
        >
          <Plus size={13} />
          <span>Thêm đề gốc</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        {(totalQuestionsAllBanks > 0 || banks.length > 1) && (
          !confirmResetAll ? (
            <button
              type="button"
              onClick={() => setConfirmResetAll(true)}
              className="text-[11px] font-semibold text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
              title="Xóa sạch tất cả các đề gốc và đặt lại từ đầu"
            >
              <Trash2 size={12} />
              <span>Xóa tất cả đề</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-2 py-1 text-[11px]">
              <button
                type="button"
                onClick={handleResetAllBanks}
                className="font-bold text-red-600 dark:text-red-300 hover:underline"
              >
                Xóa sạch ({banks.length} đề)
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetAll(false)}
                className="text-slate-500 hover:text-slate-700"
              >
                Hủy
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col transition-colors duration-300 bg-slate-50 dark:bg-slate-950">
      {/* Subtle Background Glow */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-violet-500/10 blur-[110px] dark:bg-violet-600/20" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-indigo-500/10 blur-[110px] dark:bg-indigo-600/20" />
      </div>

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onSaved={provider =>
          notify({
            type: 'success',
            title: 'Đã lưu cấu hình AI',
            description: `Đang sử dụng ${provider === 'gemini' ? 'Google Gemini' : 'OpenAI'} (không cần tải lại trang).`,
          })
        }
      />

      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 backdrop-blur-lg bg-white/80 dark:bg-slate-900/80 border-b border-slate-200/80 dark:border-slate-800 transition-colors">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="bg-gradient-to-br from-violet-600 to-indigo-600 p-2 rounded-xl shadow-md shadow-indigo-500/25 shrink-0">
              <BrainCircuit className="text-white" size={22} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-slate-900 to-indigo-700 dark:from-white dark:to-indigo-300 tracking-tight truncate">
                ExamMixer AI
              </h1>
              <p className="text-[10px] text-slate-400 hidden sm:block leading-none">
                Trộn đề thông minh · Đa đề gốc & Lời bài hát
              </p>
            </div>
          </div>

          {/* Desktop Tier Switcher */}
          <nav className="hidden lg:flex items-center bg-slate-100 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700/70">
            <button
              type="button"
              onClick={() => setDesktopTier('author')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-all ${
                desktopTier === 'author'
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <ListChecks size={15} />
              <span>1. Nhập & Biên tập</span>
              <span className="px-1.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-[10px]">
                {nonEmptyBankCount > 1
                  ? `${nonEmptyBankCount} đề · ${totalQuestionsAllBanks} câu`
                  : `${totalQuestionsAllBanks} câu`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDesktopTier('mix')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-all ${
                desktopTier === 'mix'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {codeMode === 'lyrics' ? <Music size={15} /> : <Shuffle size={15} />}
              <span>2. Trộn đề & Xuất file</span>
            </button>

            <button
              type="button"
              onClick={() => setDesktopTier('standardize')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-all ${
                desktopTier === 'standardize'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <FileCheck2 size={15} />
              <span>3. Chuẩn hóa đề</span>
            </button>
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {desktopTier === 'author' && (
              <button
                type="button"
                onClick={() => setExpandQuestions(v => !v)}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title={expandQuestions ? 'Hiện lại khung nhập liệu' : 'Mở rộng danh sách câu hỏi'}
              >
                {expandQuestions ? <Columns2 size={15} /> : <Maximize2 size={15} />}
                <span>{expandQuestions ? 'Chia đôi' : 'Mở rộng'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
              title="Cấu hình API Key & Model AI"
            >
              <Settings size={19} />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
              title={theme === 'light' ? 'Chuyển sang giao diện tối' : 'Chuyển sang giao diện sáng'}
            >
              {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-3 sm:px-6 py-4 sm:py-5 pb-24 lg:pb-6 relative z-10">
        {/* DESKTOP VIEW (lg+) */}
        <div className="hidden lg:block">
          {desktopTier === 'author' ? (
            <div>
              {bankSwitcherBar}
              <div className="grid grid-cols-12 gap-5 h-[calc(100vh-11rem)] min-h-[540px]">
                {!expandQuestions && (
                  <div className="col-span-5 h-full flex flex-col min-h-0">
                    <InputSection
                      cleanOptions={cleanOptions}
                      onCleanOptionsChange={setCleanOptions}
                      importMode={importMode}
                      onImportModeChange={setImportMode}
                      onParseText={handleParseText}
                      onParseImage={handleParseImage}
                      onLoadLocalQuestions={handleLoadLocalQuestions}
                      onImportJsonFile={handleImportJsonFile}
                      onNotify={notify}
                      isProcessing={isProcessing}
                    />
                  </div>
                )}

                <div className={`${expandQuestions ? 'col-span-12' : 'col-span-7'} h-full flex flex-col min-h-0`}>
                  <PreviewSection
                    key={activeBank.id}
                    questions={activeBank.questions}
                    onDeleteQuestion={handleDeleteQuestion}
                    onUpdateQuestion={handleUpdateQuestion}
                    onAddQuestion={handleAddQuestion}
                    onCleanCurrent={handleCleanCurrent}
                    onClearAll={handleClearCurrentBank}
                    onLoadQuestions={qs => updateActiveBankQuestions(() => qs)}
                    onSaveJson={handleSaveJson}
                    onImportJsonFile={handleImportJsonFile}
                    onGoToMix={goToMixStudio}
                    onNotify={notify}
                  />
                </div>
              </div>
            </div>
          ) : desktopTier === 'mix' ? (
            <MixExportStudio
              banks={banks}
              interleaveBanks={interleaveBanks}
              onInterleaveBanksChange={setInterleaveBanks}
              headerConfig={headerConfig}
              onHeaderConfigChange={setHeaderConfig}
              codeMode={codeMode}
              onCodeModeChange={setCodeMode}
              lyricsConfig={lyricsConfig}
              onLyricsConfigChange={setLyricsConfig}
              variantCount={variantCount}
              onVariantCountChange={setVariantCount}
              startCode={startCode}
              onStartCodeChange={setStartCode}
              step={step}
              onStepChange={setStep}
              seed={seed}
              onSeedChange={setSeed}
              shuffleOptions={shuffleOptions}
              onShuffleOptionsChange={setShuffleOptions}
              isExporting={isExporting}
              exportProgress={exportProgress}
              onShuffleAndExport={handleShuffleAndExport}
              onBackToEditor={goBackToEditor}
              onNotify={notify}
            />
          ) : (
            <StandardizeStudio
              existingBanks={banks}
              headerConfig={headerConfig}
              onHeaderConfigChange={setHeaderConfig}
              cleanOptions={cleanOptions}
              onCleanOptionsChange={setCleanOptions}
              lyricsConfig={lyricsConfig}
              onLyricsConfigChange={setLyricsConfig}
              onNotify={notify}
            />
          )}
        </div>

        {/* MOBILE & TABLET VIEW (< lg) */}
        <div className="lg:hidden">
          {mobileTab === 'input' && (
            <div className="min-h-[calc(100vh-11rem)] flex flex-col">
              {bankSwitcherBar}
              <InputSection
                cleanOptions={cleanOptions}
                onCleanOptionsChange={setCleanOptions}
                importMode={importMode}
                onImportModeChange={setImportMode}
                onParseText={handleParseText}
                onParseImage={handleParseImage}
                onLoadLocalQuestions={handleLoadLocalQuestions}
                onImportJsonFile={handleImportJsonFile}
                onNotify={notify}
                isProcessing={isProcessing}
              />
            </div>
          )}

          {mobileTab === 'questions' && (
            <div className="min-h-[calc(100vh-11rem)] flex flex-col">
              {bankSwitcherBar}
              <PreviewSection
                key={activeBank.id}
                questions={activeBank.questions}
                onDeleteQuestion={handleDeleteQuestion}
                onUpdateQuestion={handleUpdateQuestion}
                onAddQuestion={handleAddQuestion}
                onCleanCurrent={handleCleanCurrent}
                onClearAll={handleClearCurrentBank}
                onLoadQuestions={qs => updateActiveBankQuestions(() => qs)}
                onSaveJson={handleSaveJson}
                onImportJsonFile={handleImportJsonFile}
                onGoToMix={goToMixStudio}
                onNotify={notify}
              />
            </div>
          )}

          {mobileTab === 'mix' && (
            <MixExportStudio
              banks={banks}
              interleaveBanks={interleaveBanks}
              onInterleaveBanksChange={setInterleaveBanks}
              headerConfig={headerConfig}
              onHeaderConfigChange={setHeaderConfig}
              codeMode={codeMode}
              onCodeModeChange={setCodeMode}
              lyricsConfig={lyricsConfig}
              onLyricsConfigChange={setLyricsConfig}
              variantCount={variantCount}
              onVariantCountChange={setVariantCount}
              startCode={startCode}
              onStartCodeChange={setStartCode}
              step={step}
              onStepChange={setStep}
              seed={seed}
              onSeedChange={setSeed}
              shuffleOptions={shuffleOptions}
              onShuffleOptionsChange={setShuffleOptions}
              isExporting={isExporting}
              exportProgress={exportProgress}
              onShuffleAndExport={handleShuffleAndExport}
              onBackToEditor={goBackToEditor}
              onNotify={notify}
            />
          )}

          {mobileTab === 'standardize' && (
            <StandardizeStudio
              existingBanks={banks}
              headerConfig={headerConfig}
              onHeaderConfigChange={setHeaderConfig}
              cleanOptions={cleanOptions}
              onCleanOptionsChange={setCleanOptions}
              lyricsConfig={lyricsConfig}
              onLyricsConfigChange={setLyricsConfig}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      {/* Mobile & Tablet Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200 dark:border-slate-800 safe-bottom">
        <div className="grid grid-cols-4 max-w-lg mx-auto px-2 pt-1.5">
          <button
            type="button"
            onClick={() => setMobileTab('input')}
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl transition-colors ${
              mobileTab === 'input'
                ? 'text-violet-600 dark:text-violet-400 font-bold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <FileInput size={19} />
            <span className="text-[10px] mt-0.5">Nhập đề</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('questions')}
            className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl transition-colors ${
              mobileTab === 'questions'
                ? 'text-violet-600 dark:text-violet-400 font-bold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <div className="relative">
              <ListChecks size={19} />
              {totalQuestionsAllBanks > 0 && (
                <span className="absolute -top-1.5 -right-3 px-1.5 min-w-[18px] h-[16px] rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {totalQuestionsAllBanks}
                </span>
              )}
            </div>
            <span className="text-[10px] mt-0.5">Câu hỏi</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('mix')}
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl transition-colors ${
              mobileTab === 'mix'
                ? 'text-violet-600 dark:text-violet-400 font-bold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {codeMode === 'lyrics' ? <Music size={19} /> : <Shuffle size={19} />}
            <span className="text-[10px] mt-0.5">Trộn đề</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('standardize')}
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl transition-colors ${
              mobileTab === 'standardize'
                ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <FileCheck2 size={19} />
            <span className="text-[10px] mt-0.5">Chuẩn hóa</span>
          </button>
        </div>
      </nav>
    </div>
  );
};

export default App;
