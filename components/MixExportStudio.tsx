import React, { useState, useMemo } from 'react';
import {
  ExamStructure,
  ExamCodeMode,
  LyricsCodeConfig,
  LyricsSplitMode,
  ShuffleOptions,
  SourceExamBank,
  ToastMessage,
} from '../types';
import {
  HeaderConfig,
  computeInfoRowLayout,
  DEFAULT_PAGE_MARGINS_MM,
  resolvePageMarginsDxa,
} from '../services/docxService';
import { SAMPLE_LYRICS, generateLyricsCodes } from '../services/lyricsCodeService';
import { generateVariants, generateMultiBankVariants } from '../services/shuffleService';
import { buildCustomCodes, exportSingleVariantDocx } from '../services/exportService';
import { validateQuestions } from '../services/validationService';
import ExamHeaderPreview from './ExamHeaderPreview';
import {
  Music,
  Hash,
  Shuffle,
  FileDown,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Sparkles,
  RotateCcw,
  Dices,
  FileText,
  Layers,
  Check,
  Edit3,
  Loader2,
  ArrowLeft,
} from 'lucide-react';

const BANK_BADGE_COLORS = [
  'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300',
  'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300',
  'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300',
  'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300',
  'bg-cyan-100 dark:bg-cyan-900/60 text-cyan-700 dark:text-cyan-300',
  'bg-fuchsia-100 dark:bg-fuchsia-900/60 text-fuchsia-700 dark:text-fuchsia-300',
];

interface MixExportStudioProps {
  banks: SourceExamBank[];
  interleaveBanks: boolean;
  onInterleaveBanksChange: (v: boolean) => void;
  headerConfig: HeaderConfig;
  onHeaderConfigChange: (cfg: HeaderConfig) => void;
  codeMode: ExamCodeMode;
  onCodeModeChange: (mode: ExamCodeMode) => void;
  lyricsConfig: LyricsCodeConfig;
  onLyricsConfigChange: (cfg: LyricsCodeConfig) => void;
  variantCount: number;
  onVariantCountChange: (n: number) => void;
  startCode: number;
  onStartCodeChange: (n: number) => void;
  step: number;
  onStepChange: (n: number) => void;
  seed: string;
  onSeedChange: (s: string) => void;
  shuffleOptions: ShuffleOptions;
  onShuffleOptionsChange: (opts: ShuffleOptions) => void;
  isExporting: boolean;
  exportProgress: { current: number; total: number; label: string } | null;
  onShuffleAndExport: (params: {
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
  }) => void;
  onBackToEditor: (targetBankId?: string) => void;
  onNotify: (toast: Omit<ToastMessage, 'id'>) => void;
}

const QUICK_COUNTS = [2, 4, 6, 8, 12];

const MixExportStudio: React.FC<MixExportStudioProps> = ({
  banks,
  interleaveBanks,
  onInterleaveBanksChange,
  headerConfig,
  onHeaderConfigChange,
  codeMode,
  onCodeModeChange,
  lyricsConfig,
  onLyricsConfigChange,
  variantCount,
  onVariantCountChange,
  startCode,
  onStartCodeChange,
  step,
  onStepChange,
  seed,
  onSeedChange,
  shuffleOptions,
  onShuffleOptionsChange,
  isExporting,
  exportProgress,
  onShuffleAndExport,
  onBackToEditor,
  onNotify,
}) => {
  // Buffered string inputs for smooth typing on mobile & desktop
  const [variantInput, setVariantInput] = useState(String(variantCount));
  const [startCodeInput, setStartCodeInput] = useState(String(startCode));
  const [stepInput, setStepInput] = useState(String(step));

  const [mcqCount, setMcqCount] = useState('');
  const [tfCount, setTfCount] = useState('');
  const [essayCount, setEssayCount] = useState('');

  const [previewIdx, setPreviewIdx] = useState(0);
  const [editingCodeIdx, setEditingCodeIdx] = useState<number | null>(null);
  const [isDownloadingSingle, setIsDownloadingSingle] = useState(false);

  const syncVariantCount = (n: number) => {
    const clamped = Math.min(60, Math.max(1, Math.floor(n || 1)));
    onVariantCountChange(clamped);
    setVariantInput(String(clamped));
    if (previewIdx >= clamped) setPreviewIdx(0);
  };

  const nonEmptyBanks = useMemo(() => banks.filter(b => b.questions.length > 0), [banks]);
  const primaryQuestions = nonEmptyBanks[0]?.questions || [];
  const isMultiActive = interleaveBanks && nonEmptyBanks.length > 1;
  const activeBanksForMix = isMultiActive ? nonEmptyBanks : nonEmptyBanks.slice(0, 1);

  const bankStats = useMemo(
    () =>
      activeBanksForMix.map(b => ({
        id: b.id,
        name: b.name,
        total: b.questions.length,
        mcq: b.questions.filter(q => q.questionType === 'MCQ' || !q.questionType).length,
        tf: b.questions.filter(q => q.questionType === 'TF').length,
        essay: b.questions.filter(q => q.questionType === 'ESSAY').length,
      })),
    [activeBanksForMix]
  );

  const maxAvailMcq = Math.max(0, ...bankStats.map(s => s.mcq));
  const maxAvailTf = Math.max(0, ...bankStats.map(s => s.tf));
  const maxAvailEssay = Math.max(0, ...bankStats.map(s => s.essay));

  const toCount = (v: string, avail: number): number | null => {
    const n = parseInt(v, 10);
    if (isNaN(n) || n <= 0) return null;
    return avail > 0 ? Math.min(n, avail) : n;
  };

  const structure: ExamStructure = {
    mcqCount: toCount(mcqCount, maxAvailMcq),
    tfCount: toCount(tfCount, maxAvailTf),
    essayCount: toCount(essayCount, maxAvailEssay),
  };

  const outPerBank = bankStats.map(s => ({
    ...s,
    outMcq: structure.mcqCount ? Math.min(structure.mcqCount, s.mcq) : s.mcq,
    outTf: structure.tfCount ? Math.min(structure.tfCount, s.tf) : s.tf,
    outEssay: structure.essayCount ? Math.min(structure.essayCount, s.essay) : s.essay,
  }));
  const hasCountMismatch =
    isMultiActive &&
    new Set(outPerBank.map(b => b.outMcq + b.outTf + b.outEssay)).size > 1;

  const lyricsPlan = useMemo(
    () => generateLyricsCodes(variantCount, lyricsConfig),
    [variantCount, lyricsConfig]
  );

  const previewCodes = useMemo(() => {
    if (codeMode === 'lyrics') {
      return lyricsPlan.items.map(it => ({
        rawCode: it.rawCode,
        displayLabel: it.displayLabel,
        isCustom: it.isCustom,
        isCycled: it.isCycled,
      }));
    }
    const safeStep = Math.max(1, step);
    return Array.from({ length: variantCount }, (_, idx) => {
      const code = String(startCode + idx * safeStep);
      return {
        rawCode: code,
        displayLabel: `Mã đề ${code}`,
        isCustom: false,
        isCycled: false,
      };
    });
  }, [codeMode, lyricsPlan, variantCount, startCode, step]);

  const safePreviewIdx = Math.min(previewIdx, Math.max(0, previewCodes.length - 1));
  const activePreviewCode = previewCodes[safePreviewIdx] || {
    rawCode: '101',
    displayLabel: 'Mã đề 101',
    isCustom: false,
    isCycled: false,
  };

  const validationWarnings = useMemo(
    () => activeBanksForMix.flatMap(b => validateQuestions(b.questions)),
    [activeBanksForMix]
  );

  const handleOverrideCode = (idx: number, val: string) => {
    const nextOverrides = { ...(lyricsConfig.customOverrides || {}) };
    if (val.trim()) nextOverrides[idx] = val;
    else delete nextOverrides[idx];
    onLyricsConfigChange({ ...lyricsConfig, customOverrides: nextOverrides });
  };

  const hasAnyQuestions = nonEmptyBanks.length > 0;

  const handleDownloadSampleDocx = async () => {
    if (!hasAnyQuestions) {
      onNotify({ type: 'warning', title: 'Chưa có câu hỏi', description: 'Hãy nhập ít nhất 1 câu hỏi trước khi xuất Word.' });
      return;
    }
    setIsDownloadingSingle(true);
    try {
      const customCodes = buildCustomCodes({ variantCount, codeMode, lyricsConfig });
      const variants = isMultiActive
        ? generateMultiBankVariants(
            nonEmptyBanks.map(b => ({ name: b.name, questions: b.questions })),
            variantCount,
            startCode,
            step,
            seed.trim() || undefined,
            structure,
            customCodes,
            shuffleOptions
          )
        : generateVariants(
            primaryQuestions,
            variantCount,
            startCode,
            step,
            seed.trim() || undefined,
            structure,
            customCodes,
            shuffleOptions
          );
      const target = variants[safePreviewIdx] || variants[0];
      const baseTitle = headerConfig.subject?.trim() || 'De_Kiem_Tra';
      await exportSingleVariantDocx(target, headerConfig, baseTitle);
      onNotify({
        type: 'success',
        title: `Đã tải thử ${target.displayLabel}`,
        description: isMultiActive
          ? `Thuộc ${target.sourceBankName || `Đề gốc ${target.sourceBank ?? 1}`} — mở file Word để kiểm tra bố cục.`
          : 'Bạn có thể mở file Word để kiểm tra bố cục khung mã đề.',
      });
    } catch (e) {
      onNotify({
        type: 'error',
        title: 'Lỗi tạo file Word xem thử',
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setIsDownloadingSingle(false);
    }
  };

  const handleTriggerExport = () => {
    if (!hasAnyQuestions) {
      onNotify({ type: 'warning', title: 'Chưa có câu hỏi', description: 'Vui lòng quay lại nhập câu hỏi trước khi trộn đề.' });
      return;
    }
    onShuffleAndExport({
      variantCount,
      startCode,
      step: Math.max(1, step),
      headerConfig,
      seed: seed.trim() === '' ? undefined : seed.trim(),
      structure,
      shuffleOptions,
      codeMode,
      lyricsConfig,
      interleaveBanks: isMultiActive,
    });
  };

  const hasOverrides = Boolean(
    lyricsConfig.customOverrides && Object.keys(lyricsConfig.customOverrides).length > 0
  );

  return (
    <div className="space-y-5 pb-8">
      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2 flex-wrap">
          {banks.map((b, i) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onBackToEditor(b.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
            >
              {i === 0 && <ArrowLeft size={13} />}
              <span className="max-w-[120px] truncate">{b.name}</span>
              <span className="text-[10px] opacity-75">({b.questions.length})</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => onBackToEditor('__NEW__')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-600 transition-colors"
          >
            + Thêm đề gốc
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Số lượng đề:</span>
          <input
            type="number"
            min={1}
            max={60}
            value={variantInput}
            onChange={e => {
              setVariantInput(e.target.value);
              const parsed = parseInt(e.target.value, 10);
              if (!isNaN(parsed) && parsed >= 1 && parsed <= 60) {
                onVariantCountChange(parsed);
                if (previewIdx >= parsed) setPreviewIdx(0);
              }
            }}
            onBlur={() => syncVariantCount(parseInt(variantInput, 10))}
            className="w-16 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold text-center outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <div className="hidden md:flex items-center gap-1">
            {QUICK_COUNTS.map(n => (
              <button
                key={n}
                type="button"
                onClick={() => syncVariantCount(n)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  variantCount === n
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (7/12): Configuration Cards */}
        <div className="lg:col-span-7 space-y-5">
          {/* CARD 1: Chế độ mã đề (Số truyền thống vs Lời bài hát) */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <Sparkles size={17} className="text-violet-500" />
                  Chế độ đặt Mã Đề
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Chọn mã số truyền thống hoặc trộn đề theo lời bài hát cắt ngắn độc đáo.
                </p>
              </div>

              <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl gap-1 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => onCodeModeChange('numeric')}
                  className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    codeMode === 'numeric'
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                  }`}
                >
                  <Hash size={14} />
                  Mã số (101)
                </button>
                <button
                  type="button"
                  onClick={() => onCodeModeChange('lyrics')}
                  className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    codeMode === 'lyrics'
                      ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                  }`}
                >
                  <Music size={14} />
                  Lời bài hát
                </button>
              </div>
            </div>

            <div className="p-4 space-y-4">
              {/* Banner Chế độ trộn xen kẽ nhiều đề gốc (2, 3, 4... đề căn cứ, lời bài hát liên tục) */}
              <div
                className={`rounded-xl border p-3 text-xs flex flex-wrap items-center justify-between gap-2.5 ${
                  isMultiActive
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
                }`}
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <label className="flex items-center gap-2 font-bold cursor-pointer select-none">
                    <input
                      type="checkbox"
                      className="accent-emerald-600"
                      disabled={nonEmptyBanks.length < 2}
                      checked={isMultiActive}
                      onChange={e => onInterleaveBanksChange(e.target.checked)}
                    />
                    <span>
                      Trộn xen kẽ {nonEmptyBanks.length >= 2 ? `${nonEmptyBanks.length} đề gốc` : 'nhiều đề gốc'} (1 → 2{nonEmptyBanks.length >= 3 ? ` → ${nonEmptyBanks.length}` : ''} → 1…)
                    </span>
                  </label>
                  <p className="text-[11px] opacity-85 pl-5">
                    {nonEmptyBanks.length >= 2
                      ? `Đang có ${nonEmptyBanks.length} đề căn cứ (${nonEmptyBanks.map(b => `${b.name}: ${b.questions.length} câu`).join(' · ')}) — xoay vòng từng đề gốc, lời bài hát nối tiếp liên tục.`
                      : 'Nhập từ 2 đề gốc trở lên để các bạn ngồi cạnh nhau có lời bài hát liên tục nhưng không trùng đề gốc.'}
                  </p>
                </div>
                {nonEmptyBanks.length < 2 && (
                  <button
                    type="button"
                    onClick={() => onBackToEditor('__NEW__')}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors"
                  >
                    + Thêm đề gốc
                  </button>
                )}
              </div>

              {codeMode === 'numeric' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Mã bắt đầu
                    </label>
                    <input
                      type="number"
                      value={startCodeInput}
                      onChange={e => {
                        setStartCodeInput(e.target.value);
                        const n = parseInt(e.target.value, 10);
                        if (!isNaN(n)) onStartCodeChange(n);
                      }}
                      onBlur={() => {
                        const n = parseInt(startCodeInput, 10);
                        const safe = isNaN(n) ? 101 : n;
                        onStartCodeChange(safe);
                        setStartCodeInput(String(safe));
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="101"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Bước nhảy mã (tối thiểu 1)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={stepInput}
                      onChange={e => {
                        setStepInput(e.target.value);
                        const n = parseInt(e.target.value, 10);
                        if (!isNaN(n) && n >= 1) onStepChange(n);
                      }}
                      onBlur={() => {
                        const n = parseInt(stepInput, 10);
                        const safe = isNaN(n) || n < 1 ? 1 : n;
                        onStepChange(safe);
                        setStepInput(String(safe));
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="1"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Preset Song Pills */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Nhập lời bài hát (mỗi dòng 1 câu hoặc dán cả đoạn)
                      </label>
                      {lyricsConfig.lyrics && (
                        <button
                          type="button"
                          onClick={() =>
                            onLyricsConfigChange({ ...lyricsConfig, lyrics: '', customOverrides: {} })
                          }
                          className="text-[11px] text-slate-400 hover:text-red-500 transition-colors"
                        >
                          Xóa lời
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {SAMPLE_LYRICS.map(preset => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            onLyricsConfigChange({
                              ...lyricsConfig,
                              lyrics: preset.lyrics,
                              customOverrides: {},
                            })
                          }
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800 hover:bg-violet-100 dark:hover:bg-violet-900/50 transition-colors"
                        >
                          ♪ {preset.title}
                        </button>
                      ))}
                    </div>

                    <textarea
                      rows={5}
                      value={lyricsConfig.lyrics}
                      onChange={e =>
                        onLyricsConfigChange({ ...lyricsConfig, lyrics: e.target.value })
                      }
                      placeholder={'Một ông sao sáng\nHai ông sáng sao\nBa ông sao sáng\nBốn ông sáng sao'}
                      className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 leading-relaxed outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Smart Lyrics Slicing Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Tiền tố hiển thị
                      </label>
                      <input
                        type="text"
                        value={lyricsConfig.prefix}
                        onChange={e =>
                          onLyricsConfigChange({ ...lyricsConfig, prefix: e.target.value })
                        }
                        placeholder="Đề:"
                        className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-violet-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Cách cắt lời bài hát
                      </label>
                      <select
                        value={lyricsConfig.splitMode}
                        onChange={e =>
                          onLyricsConfigChange({
                            ...lyricsConfig,
                            splitMode: e.target.value as LyricsSplitMode,
                          })
                        }
                        className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-violet-500"
                      >
                        <option value="auto">Tự động thông minh</option>
                        <option value="line">Theo từng dòng</option>
                        <option value="even">Chia đều toàn bài</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex justify-between">
                        <span>Độ dài tối đa</span>
                        <span className="font-bold text-violet-600 dark:text-violet-400">
                          {lyricsConfig.maxChars} ký tự
                        </span>
                      </label>
                      <input
                        type="range"
                        min={14}
                        max={48}
                        value={lyricsConfig.maxChars}
                        onChange={e =>
                          onLyricsConfigChange({
                            ...lyricsConfig,
                            maxChars: Number(e.target.value),
                          })
                        }
                        className="w-full accent-violet-600 mt-1.5"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        className="accent-violet-600"
                        checked={lyricsConfig.capitalizeFirst}
                        onChange={e =>
                          onLyricsConfigChange({
                            ...lyricsConfig,
                            capitalizeFirst: e.target.checked,
                          })
                        }
                      />
                      <span>Tự viết hoa chữ cái đầu mỗi mã đề</span>
                    </label>

                    {hasOverrides && (
                      <button
                        type="button"
                        onClick={() =>
                          onLyricsConfigChange({ ...lyricsConfig, customOverrides: {} })
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                      >
                        <RotateCcw size={12} /> Khôi phục tách tự động
                      </button>
                    )}
                  </div>

                  {lyricsPlan.warnings.length > 0 && (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 p-2.5 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                      {lyricsPlan.warnings.map((w, i) => (
                        <div key={i} className="flex items-start gap-1.5">
                          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Generated Lyrics Codes Preview + Inline Override */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        Danh sách {previewCodes.length} mã đề sẽ tạo (bấm để xem khung Word)
                      </span>
                      <span className="text-[11px] text-slate-400">Bấm biểu tượng bút để chỉnh tay</span>
                    </div>

                    <div className="max-h-56 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {previewCodes.map((item, idx) => {
                        const isSelected = idx === safePreviewIdx;
                        const isEditingItem = editingCodeIdx === idx;
                        const layoutInfo = computeInfoRowLayout(
                          item.displayLabel,
                          headerConfig.codeFontSize,
                          headerConfig.codeBoxConfig
                        );
                        return (
                          <div
                            key={idx}
                            onClick={() => setPreviewIdx(idx)}
                            className={`rounded-xl border p-2.5 transition-all cursor-pointer flex items-center gap-2 ${
                              isSelected
                                ? 'border-violet-500 bg-violet-50/80 dark:bg-violet-950/40 ring-1 ring-violet-400/50'
                                : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <span className="w-6 h-6 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center justify-center shrink-0 text-slate-600 dark:text-slate-300">
                              {idx + 1}
                            </span>

                            <div className="flex-1 min-w-0">
                              {isEditingItem ? (
                                <input
                                  type="text"
                                  autoFocus
                                  defaultValue={item.rawCode}
                                  onClick={e => e.stopPropagation()}
                                  onBlur={e => {
                                    handleOverrideCode(idx, e.target.value);
                                    setEditingCodeIdx(null);
                                  }}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                      handleOverrideCode(idx, (e.target as HTMLInputElement).value);
                                      setEditingCodeIdx(null);
                                    } else if (e.key === 'Escape') {
                                      setEditingCodeIdx(null);
                                    }
                                  }}
                                  className="w-full px-1.5 py-0.5 text-xs rounded border border-violet-400 bg-white dark:bg-slate-900 outline-none"
                                />
                              ) : (
                                <>
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate flex-1">
                                      {item.displayLabel}
                                    </p>
                                    {isMultiActive && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 max-w-[78px] truncate ${
                                          BANK_BADGE_COLORS[(idx % nonEmptyBanks.length) % BANK_BADGE_COLORS.length]
                                        }`}
                                      >
                                        {nonEmptyBanks[idx % nonEmptyBanks.length].name}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10px] text-slate-400">
                                    {layoutInfo.codeFontHalfPt / 2}pt ·{' '}
                                    {layoutInfo.mode === 'inline'
                                      ? '1 dòng'
                                      : layoutInfo.mode === 'inline-multiline'
                                      ? '2 dòng'
                                      : 'Hàng riêng'}
                                    {item.isCycled ? ' · lặp' : ''}
                                  </p>
                                </>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setEditingCodeIdx(isEditingItem ? null : idx);
                              }}
                              className="p-1 rounded-lg text-slate-400 hover:text-violet-600 hover:bg-white/80 dark:hover:bg-slate-700 transition-colors shrink-0"
                              title="Chỉnh riêng mã đề này"
                            >
                              {isEditingItem ? <Check size={13} /> : <Edit3 size={13} />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Slider điều chỉnh cỡ chữ & Căn chỉnh khung mã đề (áp dụng cho cả Mã số & Lời bài hát) */}
              {(() => {
                const boxCfg = headerConfig.codeBoxConfig || {};
                const curContentWidth = resolvePageMarginsDxa(headerConfig.pageMargins).contentWidthDxa;
                const autoLayout = computeInfoRowLayout(
                  activePreviewCode.displayLabel,
                  headerConfig.codeFontSize,
                  boxCfg,
                  curContentWidth
                );
                const curWidthPct =
                  typeof boxCfg.widthPercent === 'number'
                    ? boxCfg.widthPercent
                    : Math.round((autoLayout.rightColDxa / autoLayout.totalWidthDxa) * 100);
                const curHeightMm =
                  typeof boxCfg.heightMm === 'number'
                    ? boxCfg.heightMm
                    : Math.round((autoLayout.rectHeightEmu / 36000) * 10) / 10;
                const hasAnyBoxCustom =
                  typeof headerConfig.codeFontSize === 'number' ||
                  typeof boxCfg.widthPercent === 'number' ||
                  typeof boxCfg.heightMm === 'number' ||
                  (boxCfg.layoutMode && boxCfg.layoutMode !== 'auto') ||
                  (boxCfg.textAlign && boxCfg.textAlign !== 'center');

                const updateBox = (patch: Partial<NonNullable<HeaderConfig['codeBoxConfig']>>) =>
                  onHeaderConfigChange({
                    ...headerConfig,
                    codeBoxConfig: { ...boxCfg, ...patch },
                  });

                return (
                  <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Tùy chỉnh cỡ chữ & Căn khung mã đề (Word)
                      </span>
                      {hasAnyBoxCustom && (
                        <button
                          type="button"
                          onClick={() =>
                            onHeaderConfigChange({
                              ...headerConfig,
                              codeFontSize: null,
                              codeBoxConfig: {
                                widthPercent: null,
                                heightMm: null,
                                layoutMode: 'auto',
                                textAlign: 'center',
                              },
                            })
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                        >
                          <RotateCcw size={11} /> Đặt lại tự động
                        </button>
                      )}
                    </div>

                    {/* 3 Sliders: Cỡ chữ, Bề rộng %, Chiều cao mm */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* Cỡ chữ */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-500 dark:text-slate-400">Cỡ chữ</span>
                          <span className="font-bold text-indigo-600 dark:text-indigo-400">
                            {typeof headerConfig.codeFontSize === 'number'
                              ? `${headerConfig.codeFontSize} pt`
                              : `Auto (${autoLayout.codeFontHalfPt / 2}pt)`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={20}
                          step={0.5}
                          value={
                            typeof headerConfig.codeFontSize === 'number'
                              ? headerConfig.codeFontSize
                              : autoLayout.codeFontHalfPt / 2
                          }
                          onChange={e =>
                            onHeaderConfigChange({
                              ...headerConfig,
                              codeFontSize: Number(e.target.value),
                            })
                          }
                          className="w-full accent-indigo-600 cursor-pointer"
                        />
                      </div>

                      {/* Bề rộng khung */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-500 dark:text-slate-400">Bề rộng ô</span>
                          <span className="font-bold text-violet-600 dark:text-violet-400">
                            {typeof boxCfg.widthPercent === 'number'
                              ? `${boxCfg.widthPercent}%`
                              : `Auto (${curWidthPct}%)`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={20}
                          max={60}
                          step={1}
                          value={Math.min(60, Math.max(20, curWidthPct))}
                          onChange={e => updateBox({ widthPercent: Number(e.target.value) })}
                          className="w-full accent-violet-600 cursor-pointer"
                        />
                      </div>

                      {/* Chiều cao khung */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-500 dark:text-slate-400">Chiều cao khung</span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {typeof boxCfg.heightMm === 'number'
                              ? `${boxCfg.heightMm} mm`
                              : `Auto (${curHeightMm}mm)`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={24}
                          step={0.5}
                          value={Math.min(24, Math.max(8, curHeightMm))}
                          onChange={e => updateBox({ heightMm: Number(e.target.value) })}
                          className="w-full accent-emerald-600 cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Vị trí khung & Căn lề chữ */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Vị trí khung mã đề
                        </span>
                        <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl gap-0.5">
                          {(
                            [
                              { id: 'auto', label: 'Tự động' },
                              { id: 'inline', label: 'Cùng hàng' },
                              { id: 'stacked', label: 'Hàng riêng' },
                            ] as const
                          ).map(opt => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateBox({ layoutMode: opt.id })}
                              className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                                (boxCfg.layoutMode || 'auto') === opt.id
                                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Căn lề chữ trong khung
                        </span>
                        <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl gap-0.5">
                          {(
                            [
                              { id: 'left', label: 'Trái' },
                              { id: 'center', label: 'Giữa' },
                              { id: 'right', label: 'Phải' },
                            ] as const
                          ).map(opt => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateBox({ textAlign: opt.id })}
                              className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                                (boxCfg.textAlign || 'center') === opt.id
                                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-400">
                      Khung Word cũng bật sẵn chế độ tự co giãn theo chữ (<code>AutoFit</code>) để không bao giờ bị khuất khi xuống 2 dòng.
                    </p>
                  </div>
                );
              })()}
            </div>
          </section>

          {/* CARD 2: Tiêu đề đề thi Word & Điểm phần */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 space-y-4">
            <h2 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <FileText size={16} className="text-indigo-500" />
              Tiêu đề file Word & Biểu điểm
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Sở / Phòng GD</label>
                <input
                  type="text"
                  value={headerConfig.departmentName}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, departmentName: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Tên trường</label>
                <input
                  type="text"
                  value={headerConfig.schoolName}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, schoolName: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Tên kỳ thi</label>
                <input
                  type="text"
                  value={headerConfig.examName}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, examName: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Môn thi</label>
                <input
                  type="text"
                  value={headerConfig.subject}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, subject: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Năm học</label>
                <input
                  type="text"
                  value={headerConfig.year}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, year: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Thời gian làm bài</label>
                <input
                  type="text"
                  value={headerConfig.time}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, time: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* Tùy chọn hiển thị dòng "ĐỀ CHÍNH THỨC" */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none shrink-0">
                <input
                  type="checkbox"
                  className="accent-indigo-600 rounded"
                  checked={headerConfig.officialText !== ''}
                  onChange={e =>
                    onHeaderConfigChange({
                      ...headerConfig,
                      officialText: e.target.checked ? 'ĐỀ CHÍNH THỨC' : '',
                    })
                  }
                />
                <span>Thêm dòng “ĐỀ CHÍNH THỨC” dưới tên trường</span>
              </label>
              {headerConfig.officialText !== '' && (
                <input
                  type="text"
                  value={headerConfig.officialText ?? 'ĐỀ CHÍNH THỨC'}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, officialText: e.target.value })}
                  placeholder="ĐỀ CHÍNH THỨC"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Điểm Phần I (TN)</label>
                <input
                  type="number"
                  step="0.5"
                  value={headerConfig.sectionPoints?.mcq ?? ''}
                  onChange={e =>
                    onHeaderConfigChange({
                      ...headerConfig,
                      sectionPoints: {
                        ...headerConfig.sectionPoints,
                        mcq: e.target.value === '' ? '' : Number(e.target.value),
                      },
                    })
                  }
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Điểm Phần II (Đ/S)</label>
                <input
                  type="number"
                  step="0.5"
                  value={headerConfig.sectionPoints?.tf ?? ''}
                  onChange={e =>
                    onHeaderConfigChange({
                      ...headerConfig,
                      sectionPoints: {
                        ...headerConfig.sectionPoints,
                        tf: e.target.value === '' ? '' : Number(e.target.value),
                      },
                    })
                  }
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Điểm Phần III (TL)</label>
                <input
                  type="number"
                  step="0.5"
                  value={headerConfig.sectionPoints?.essay ?? ''}
                  onChange={e =>
                    onHeaderConfigChange({
                      ...headerConfig,
                      sectionPoints: {
                        ...headerConfig.sectionPoints,
                        essay: e.target.value === '' ? '' : Number(e.target.value),
                      },
                    })
                  }
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* Cỡ chữ nội dung đề & Padding (Lề trang) 4 hướng */}
            {(() => {
              const bodyPt =
                typeof headerConfig.bodyFontSize === 'number' && !isNaN(headerConfig.bodyFontSize)
                  ? headerConfig.bodyFontSize
                  : 12;
              const curMargins = {
                top: headerConfig.pageMargins?.top ?? DEFAULT_PAGE_MARGINS_MM.top,
                bottom: headerConfig.pageMargins?.bottom ?? DEFAULT_PAGE_MARGINS_MM.bottom,
                left: headerConfig.pageMargins?.left ?? DEFAULT_PAGE_MARGINS_MM.left,
                right: headerConfig.pageMargins?.right ?? DEFAULT_PAGE_MARGINS_MM.right,
              };
              const updateMargins = (patch: Partial<typeof curMargins>) =>
                onHeaderConfigChange({
                  ...headerConfig,
                  pageMargins: { ...curMargins, ...patch },
                });
              const clampMarginInput = (raw: string, fallback: number) => {
                const n = parseFloat(raw);
                if (isNaN(n)) return fallback;
                return Math.min(45, Math.max(5, Math.round(n * 10) / 10));
              };
              const MARGIN_PRESETS = [
                { label: 'Hẹp (10mm)', m: { top: 10, bottom: 10, left: 10, right: 10 } },
                { label: 'Chuẩn đề (12.7mm)', m: { top: 12.7, bottom: 12.7, left: 12.7, right: 12.7 } },
                { label: 'Vừa (15mm)', m: { top: 15, bottom: 15, left: 15, right: 15 } },
                { label: 'Công văn (20/20/30/15)', m: { top: 20, bottom: 20, left: 30, right: 15 } },
              ];
              return (
                <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
                  {/* Cỡ chữ nội dung đề */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <span>Cỡ chữ nội dung đề thi</span>
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-[11px]">
                          {bodyPt} pt
                        </span>
                      </label>
                      <div className="flex items-center gap-1">
                        {[11, 12, 13, 14].map(pt => (
                          <button
                            key={pt}
                            type="button"
                            onClick={() => onHeaderConfigChange({ ...headerConfig, bodyFontSize: pt })}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                              bodyPt === pt
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {pt}pt
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-slate-400 w-7">9pt</span>
                      <input
                        type="range"
                        min={9}
                        max={16}
                        step={0.5}
                        value={bodyPt}
                        onChange={e =>
                          onHeaderConfigChange({
                            ...headerConfig,
                            bodyFontSize: Number(e.target.value),
                          })
                        }
                        className="flex-1 accent-indigo-600 cursor-pointer"
                      />
                      <span className="text-[11px] text-slate-400 w-9 text-right">16pt</span>
                    </div>
                  </div>

                  {/* Padding / Lề trang 4 hướng */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Lề trang / Padding 4 hướng (mm)
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {MARGIN_PRESETS.map(p => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => updateMargins(p.m)}
                            className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300 transition-colors"
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {(
                        [
                          { key: 'top', label: 'Trên (mm)' },
                          { key: 'bottom', label: 'Dưới (mm)' },
                          { key: 'left', label: 'Trái (mm)' },
                          { key: 'right', label: 'Phải (mm)' },
                        ] as const
                      ).map(item => (
                        <div key={item.key} className="space-y-1">
                          <label className="text-[11px] font-semibold text-slate-500">
                            {item.label}
                          </label>
                          <input
                            type="number"
                            min={5}
                            max={45}
                            step={0.5}
                            value={curMargins[item.key]}
                            onChange={e =>
                              updateMargins({
                                [item.key]: clampMarginInput(e.target.value, curMargins[item.key]),
                              })
                            }
                            className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Khi đổi lề Trái/Phải, bảng tiêu đề, khung mã đề và cột đáp án A/B/C/D tự động co giãn vừa khít trang A4.
                    </p>
                  </div>
                </div>
              );
            })()}
          </section>

          {/* CARD 3: Tùy chọn trộn từng phần, Cấu trúc bốc câu & Seed */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <Layers size={16} className="text-emerald-500" />
                Tùy chọn trộn phần, Cấu trúc đề & Seed
              </h2>

              {/* Chuyển nhanh: Trộn đề <-> Chỉ căn chỉnh form */}
              <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl gap-0.5">
                <button
                  type="button"
                  onClick={() =>
                    onShuffleOptionsChange({ shuffleMcq: true, shuffleTf: true, shuffleEssay: false })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    shuffleOptions.shuffleMcq || shuffleOptions.shuffleTf || shuffleOptions.shuffleEssay
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                  }`}
                >
                  Có trộn đề
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onShuffleOptionsChange({ shuffleMcq: false, shuffleTf: false, shuffleEssay: false })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    !shuffleOptions.shuffleMcq && !shuffleOptions.shuffleTf && !shuffleOptions.shuffleEssay
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'
                  }`}
                >
                  Không trộn (chỉ căn form)
                </button>
              </div>
            </div>

            {/* 3 Checkbox chọn trộn riêng từng phần */}
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-700 dark:text-slate-200">
                <label className="flex items-start gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-indigo-600"
                    checked={shuffleOptions.shuffleMcq}
                    onChange={e =>
                      onShuffleOptionsChange({ ...shuffleOptions, shuffleMcq: e.target.checked })
                    }
                  />
                  <span>
                    <strong>Trộn Phần I (TN)</strong>
                    <span className="block text-[10px] text-slate-400">Đảo câu & đáp án A,B,C,D</span>
                  </span>
                </label>

                <label className="flex items-start gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-indigo-600"
                    checked={shuffleOptions.shuffleTf}
                    onChange={e =>
                      onShuffleOptionsChange({ ...shuffleOptions, shuffleTf: e.target.checked })
                    }
                  />
                  <span>
                    <strong>Trộn Phần II (Đ/S)</strong>
                    <span className="block text-[10px] text-slate-400">Đảo câu & mệnh đề a,b,c,d</span>
                  </span>
                </label>

                <label className="flex items-start gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-indigo-600"
                    checked={shuffleOptions.shuffleEssay}
                    onChange={e =>
                      onShuffleOptionsChange({ ...shuffleOptions, shuffleEssay: e.target.checked })
                    }
                  />
                  <span>
                    <strong>Trộn Phần III (TL)</strong>
                    <span className="block text-[10px] text-slate-400">Đảo thứ tự câu tự luận</span>
                  </span>
                </label>
              </div>

              {!shuffleOptions.shuffleMcq &&
                !shuffleOptions.shuffleTf &&
                !shuffleOptions.shuffleEssay && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                    Đang ở chế độ <strong>Chỉ căn chỉnh form</strong>: giữ nguyên 100% thứ tự câu hỏi và đáp án gốc, chỉ định dạng lại mẫu đề Word, lề, cỡ chữ và mã đề.
                  </p>
                )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">
                  Phần I: TN ({bankStats.map(s => s.mcq).join('/') || 0})
                </label>
                <input
                  type="number"
                  min={1}
                  max={maxAvailMcq || undefined}
                  value={mcqCount}
                  onChange={e => setMcqCount(e.target.value)}
                  placeholder="Tất cả"
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">
                  Phần II: Đ/S ({bankStats.map(s => s.tf).join('/') || 0})
                </label>
                <input
                  type="number"
                  min={1}
                  max={maxAvailTf || undefined}
                  value={tfCount}
                  onChange={e => setTfCount(e.target.value)}
                  placeholder="Tất cả"
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">
                  Phần III: TL ({bankStats.map(s => s.essay).join('/') || 0})
                </label>
                <input
                  type="number"
                  min={1}
                  max={maxAvailEssay || undefined}
                  value={essayCount}
                  onChange={e => setEssayCount(e.target.value)}
                  placeholder="Tất cả"
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Seed trộn</label>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={seed}
                    onChange={e => onSeedChange(e.target.value)}
                    placeholder="Ngẫu nhiên"
                    className="w-full min-w-0 p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => onSeedChange(String(Math.floor(1000 + Math.random() * 9000)))}
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
                    title="Tạo mã seed ngẫu nhiên"
                  >
                    <Dices size={15} />
                  </button>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {outPerBank.map((b, i) => (
                <span key={b.id}>
                  {i > 0 && ' · '}
                  {b.name}: <strong>{b.outMcq} TN + {b.outTf} Đ/S + {b.outEssay} TL</strong>
                </span>
              ))}
            </p>
            {hasCountMismatch && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                Lưu ý: Số câu giữa các đề gốc đang không đều nhau (
                {outPerBank.map(b => `${b.name}: ${b.total} câu`).join(' · ')}). Hãy kiểm tra lại nếu cần số câu bằng nhau.
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (5/12): Live Header Preview & Export Action Panel */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 space-y-4">
            {/* Variant Switcher */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Đang xem đề {safePreviewIdx + 1} / {previewCodes.length}
                  </span>
                  {isMultiActive && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold max-w-[120px] truncate ${
                        BANK_BADGE_COLORS[(safePreviewIdx % nonEmptyBanks.length) % BANK_BADGE_COLORS.length]
                      }`}
                    >
                      {nonEmptyBanks[safePreviewIdx % nonEmptyBanks.length].name}
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold text-violet-700 dark:text-violet-300 truncate">
                  {activePreviewCode.displayLabel}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewIdx(i => (i - 1 + previewCodes.length) % previewCodes.length)
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                  title="Xem mã đề trước"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewIdx(i => (i + 1) % previewCodes.length)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                  title="Xem mã đề sau"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            {/* Live True-to-Scale Word Header Preview */}
            <ExamHeaderPreview
              headerConfig={headerConfig}
              displayLabel={activePreviewCode.displayLabel}
            />

            {/* Export Summary Box */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-3 text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
              <div className="flex justify-between">
                <span>Tổng file Word (.docx):</span>
                <strong className="text-slate-900 dark:text-white">{variantCount} đề thi</strong>
              </div>
              <div className="flex justify-between">
                <span>Bảng đáp án Excel:</span>
                <strong className="text-slate-900 dark:text-white">Bang_Dap_An.xlsx</strong>
              </div>
              <div className="flex justify-between">
                <span>Kiểu mã đề:</span>
                <strong className="text-violet-600 dark:text-violet-400">
                  {codeMode === 'lyrics' ? 'Lời bài hát (tự căn khung)' : `Số (${startCode}, +${Math.max(1, step)})`}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Nguồn đề:</span>
                <strong className="text-slate-900 dark:text-white">
                  {isMultiActive
                    ? `Xen kẽ ${nonEmptyBanks.length} đề gốc`
                    : `${nonEmptyBanks[0]?.name || 'Đề gốc 1'} (${primaryQuestions.length} câu)`}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Chế độ trộn:</span>
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {!shuffleOptions.shuffleMcq && !shuffleOptions.shuffleTf && !shuffleOptions.shuffleEssay
                    ? 'Chỉ căn form (giữ nguyên thứ tự)'
                    : [
                        shuffleOptions.shuffleMcq ? 'TN' : null,
                        shuffleOptions.shuffleTf ? 'Đ/S' : null,
                        shuffleOptions.shuffleEssay ? 'TL' : null,
                      ]
                        .filter(Boolean)
                        .join(' + ')}
                </strong>
              </div>
            </div>

            {validationWarnings.length > 0 && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>
                  Có <strong>{validationWarnings.length} cảnh báo</strong> trong ngân hàng đề (không chặn xuất file).
                </span>
              </div>
            )}

            {/* Progress Bar while exporting */}
            {isExporting && exportProgress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-medium text-indigo-600 dark:text-indigo-400">
                  <span className="truncate pr-2">Đang tạo: {exportProgress.label}</span>
                  <span>
                    {exportProgress.current}/{exportProgress.total}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-violet-600 to-indigo-600 transition-all duration-200"
                    style={{
                      width: `${Math.round((exportProgress.current / Math.max(1, exportProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Primary & Secondary Export Buttons */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleTriggerExport}
                disabled={isExporting || !hasAnyQuestions}
                className="w-full py-3.5 px-5 bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 hover:from-violet-700 hover:via-indigo-700 hover:to-blue-700 text-white rounded-xl font-bold text-sm shadow-xl shadow-indigo-500/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.99]"
              >
                {isExporting ? <Loader2 className="animate-spin" size={18} /> : <Shuffle size={18} />}
                <span>
                  {isExporting
                    ? 'Đang trộn & nén ZIP...'
                    : `Trộn & Tải Gói ZIP (${variantCount} đề)`}
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownloadSampleDocx}
                disabled={isExporting || isDownloadingSingle || !hasAnyQuestions}
                className="w-full py-2.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-semibold text-xs transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isDownloadingSingle ? <Loader2 className="animate-spin" size={15} /> : <FileDown size={15} />}
                <span>Tải thử 1 file Word ({activePreviewCode.displayLabel})</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MixExportStudio;
