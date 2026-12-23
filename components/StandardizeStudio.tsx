import React, { useState, useRef, useMemo } from 'react';
import {
  Question,
  SourceExamBank,
  LyricsCodeConfig,
  ToastMessage,
} from '../types';
import {
  HeaderConfig,
  computeInfoRowLayout,
  DEFAULT_PAGE_MARGINS_MM,
  resolvePageMarginsDxa,
} from '../services/docxService';
import { CleanOptions, cleanQuestions } from '../services/cleanService';
import { readDocxParagraphs } from '../services/docxReaderService';
import { parseDocParagraphs } from '../services/localParserService';
import { generateLyricsCodes, SAMPLE_LYRICS } from '../services/lyricsCodeService';
import { exportSingleVariantDocx, exportStandardizedBatchZip } from '../services/exportService';
import ExamHeaderPreview from './ExamHeaderPreview';
import {
  FileCheck2,
  UploadCloud,
  Trash2,
  FileDown,
  Loader2,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  FileText,
  Sparkles,
  CopyPlus,
  Hash,
  Music,
  Tag,
} from 'lucide-react';

interface ImportedStandardItem {
  id: string;
  sourceName: string;
  customCode: string;
  questions: Question[];
  warningsCount: number;
}

type CodeNamingMode = 'filename' | 'numeric' | 'lyrics';

interface StandardizeStudioProps {
  existingBanks: SourceExamBank[];
  headerConfig: HeaderConfig;
  onHeaderConfigChange: (cfg: HeaderConfig) => void;
  cleanOptions: CleanOptions;
  onCleanOptionsChange: (opts: CleanOptions) => void;
  lyricsConfig: LyricsCodeConfig;
  onLyricsConfigChange: (cfg: LyricsCodeConfig) => void;
  onNotify: (toast: Omit<ToastMessage, 'id'>) => void;
}

/** Tự trích mã đề gọn từ tên file (VD: "De_Su_12_Ma_101.docx" -> "101", nếu không có số thì lấy tên file) */
function inferCodeFromFilename(filename: string, fallbackIndex: number): string {
  const base = filename.replace(/\.[^.]+$/, '').trim();
  const explicit = base.match(/(?:m[aã][_\s-]*đ[eề]|ma[_\s-]*de|de)[_\s-]*(\d{2,5})/i);
  if (explicit) return explicit[1];
  const trailingNum = base.match(/(?:^|[_\s-])(\d{3,4})$/);
  if (trailingNum) return trailingNum[1];
  return base.slice(0, 32) || String(100 + fallbackIndex);
}

const StandardizeStudio: React.FC<StandardizeStudioProps> = ({
  existingBanks,
  headerConfig,
  onHeaderConfigChange,
  cleanOptions,
  onCleanOptionsChange,
  lyricsConfig,
  onLyricsConfigChange,
  onNotify,
}) => {
  const [items, setItems] = useState<ImportedStandardItem[]>([]);
  const [isReading, setIsReading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);

  const [namingMode, setNamingMode] = useState<CodeNamingMode>('filename');
  const [codePrefix, setCodePrefix] = useState('Mã đề');
  const [startNum, setStartNum] = useState(101);
  const [stepNum, setStepNum] = useState(1);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const [isDownloadingSingle, setIsDownloadingSingle] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const processDocxFiles = async (files: File[]) => {
    const docxFiles = files.filter(f => f.name.toLowerCase().endsWith('.docx'));
    if (docxFiles.length === 0) {
      onNotify({
        type: 'warning',
        title: 'Chỉ hỗ trợ file Word (.docx)',
        description: 'Vui lòng chọn 1 hoặc nhiều file .docx đã trộn sẵn.',
      });
      return;
    }

    setIsReading(true);
    const added: ImportedStandardItem[] = [];
    const failed: string[] = [];

    for (let i = 0; i < docxFiles.length; i++) {
      const file = docxFiles[i];
      try {
        const paras = await readDocxParagraphs(file);
        const res = parseDocParagraphs(paras, cleanOptions);
        if (res.questions.length === 0) {
          failed.push(`${file.name} (không đọc được câu hỏi)`);
          continue;
        }
        added.push({
          id: `std-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          sourceName: file.name.replace(/\.docx$/i, ''),
          customCode: inferCodeFromFilename(file.name, items.length + added.length + 1),
          questions: res.questions,
          warningsCount: res.warnings.length,
        });
      } catch (e) {
        failed.push(`${file.name} (${e instanceof Error ? e.message : 'lỗi đọc file'})`);
      }
    }

    if (added.length > 0) {
      setItems(prev => [...prev, ...added]);
      onNotify({
        type: 'success',
        title: `Đã nạp ${added.length} đề độc lập để chuẩn hóa`,
        description:
          failed.length > 0
            ? `Không đọc được ${failed.length} file: ${failed.slice(0, 2).join(', ')}`
            : 'Mỗi đề giữ nguyên 100% thứ tự câu hỏi và đáp án gốc.',
      });
    } else if (failed.length > 0) {
      onNotify({
        type: 'error',
        title: 'Không đọc được file Word nào',
        description: failed.join(' · '),
      });
    }

    setIsReading(false);
  };

  const handleImportFromBanks = () => {
    const nonEmpty = existingBanks.filter(b => b.questions.length > 0);
    if (nonEmpty.length === 0) {
      onNotify({
        type: 'warning',
        title: 'Mục 1 chưa có đề nào',
        description: 'Bạn có thể tải trực tiếp nhiều file .docx ngay tại đây.',
      });
      return;
    }
    const imported: ImportedStandardItem[] = nonEmpty.map((b, idx) => ({
      id: `std-bank-${Date.now()}-${idx}`,
      sourceName: b.name,
      customCode: inferCodeFromFilename(b.name, items.length + idx + 1),
      questions: cleanQuestions(b.questions, cleanOptions),
      warningsCount: 0,
    }));
    setItems(prev => [...prev, ...imported]);
    onNotify({
      type: 'success',
      title: `Đã lấy ${imported.length} đề từ mục Nhập & Biên tập`,
      description: 'Mỗi đề được giữ độc lập, không trộn lẫn với nhau.',
    });
  };

  const handleReCleanAll = () => {
    setItems(prev =>
      prev.map(it => ({
        ...it,
        questions: cleanQuestions(it.questions, cleanOptions),
      }))
    );
    onNotify({
      type: 'success',
      title: 'Đã áp dụng làm sạch cho toàn bộ các đề',
      description: 'Đã lọc ký tự lạ, tag nhận thức, cụm chỉ bài và đáp án tự luận theo tùy chọn.',
    });
  };

  const lyricsPlan = useMemo(
    () => generateLyricsCodes(Math.max(1, items.length), lyricsConfig),
    [items.length, lyricsConfig]
  );

  const resolvedItems = useMemo(() => {
    return items.map((it, idx) => {
      if (namingMode === 'lyrics') {
        const lItem = lyricsPlan.items[idx];
        return {
          ...it,
          finalCode: lItem?.rawCode || it.customCode,
          displayLabel: lItem?.displayLabel || `${codePrefix} ${it.customCode}`.trim(),
        };
      }
      if (namingMode === 'numeric') {
        const code = String(startNum + idx * Math.max(1, stepNum));
        const pfx = codePrefix.trim();
        return {
          ...it,
          finalCode: code,
          displayLabel: pfx ? `${pfx} ${code}` : code,
        };
      }
      // 'filename' (tự trích hoặc sửa tay)
      const code = it.customCode.trim() || String(101 + idx);
      const pfx = codePrefix.trim();
      const alreadyHasPrefix =
        pfx && code.toLowerCase().startsWith(pfx.toLowerCase());
      return {
        ...it,
        finalCode: code,
        displayLabel: !pfx || alreadyHasPrefix ? code : `${pfx} ${code}`,
      };
    });
  }, [items, namingMode, lyricsPlan, startNum, stepNum, codePrefix]);

  const safePreviewIdx = Math.min(previewIdx, Math.max(0, resolvedItems.length - 1));
  const activePreview = resolvedItems[safePreviewIdx];
  const previewLabel = activePreview?.displayLabel || 'Mã đề 101';

  const handleDownloadSingle = async (idx: number) => {
    const target = resolvedItems[idx];
    if (!target) return;
    setIsDownloadingSingle(true);
    try {
      await exportSingleVariantDocx(
        {
          code: target.finalCode,
          displayLabel: target.displayLabel,
          variantIndex: idx + 1,
          sourceBank: idx + 1,
          sourceBankName: target.sourceName,
          questions: target.questions,
        },
        headerConfig,
        headerConfig.subject?.trim() || 'De_Chuan_Hoa'
      );
      onNotify({
        type: 'success',
        title: `Đã tải file Word chuẩn hóa: ${target.displayLabel}`,
      });
    } catch (e) {
      onNotify({
        type: 'error',
        title: 'Lỗi xuất file Word',
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setIsDownloadingSingle(false);
    }
  };

  const handleExportAllZip = async () => {
    if (resolvedItems.length === 0) return;
    setIsExporting(true);
    setExportProgress({ current: 0, total: resolvedItems.length, label: 'Đang chuẩn bị...' });
    try {
      const res = await exportStandardizedBatchZip(
        resolvedItems.map(it => ({
          code: it.finalCode,
          displayLabel: it.displayLabel,
          sourceName: it.sourceName,
          questions: it.questions,
        })),
        {
          baseTitle: headerConfig.subject?.trim() || 'De_Chuan_Hoa',
          headerConfig,
          onProgress: (current, total, label) => setExportProgress({ current, total, label }),
        }
      );
      onNotify({
        type: res.errors.length ? 'warning' : 'success',
        title: `Đã xuất ${res.variants.length} đề chuẩn hóa (ZIP + Excel)!`,
        description: 'Giữ nguyên 100% thứ tự câu hỏi và đáp án gốc của từng đề, không trộn lẫn.',
      });
    } catch (e) {
      onNotify({
        type: 'error',
        title: 'Lỗi xuất gói chuẩn hóa',
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const nonEmptyExistingCount = existingBanks.filter(b => b.questions.length > 0).length;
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
    onHeaderConfigChange({ ...headerConfig, pageMargins: { ...curMargins, ...patch } });
  const clampMargin = (raw: string, fallback: number) => {
    const n = parseFloat(raw);
    if (isNaN(n)) return fallback;
    return Math.min(45, Math.max(5, Math.round(n * 10) / 10));
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Top Banner explaining the dedicated Standardize-only workflow */}
      <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-cyan-950/30 border border-emerald-200/80 dark:border-emerald-800/70 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="p-2.5 rounded-xl bg-emerald-600 text-white shadow-sm shrink-0">
            <FileCheck2 size={20} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-emerald-950 dark:text-emerald-100">
              Chuẩn Hóa Đề Hàng Loạt (Không trộn · Không xáo thứ tự)
            </h2>
            <p className="text-xs text-emerald-800/85 dark:text-emerald-200/80 mt-0.5 leading-relaxed">
              Dành cho các bộ đề <strong>đã trộn sẵn</strong>: nhập nhiều file Word cùng lúc, mỗi đề giữ hoàn toàn độc lập, giữ nguyên 100% thứ tự câu hỏi và đáp án A/B/C/D — chỉ đồng bộ form tiêu đề, lề 4 hướng, cỡ chữ, nguồn trích dẫn in nghiêng căn phải và xuất bảng đáp án Excel.
            </p>
          </div>
        </div>

        {nonEmptyExistingCount > 0 && (
          <button
            type="button"
            onClick={handleImportFromBanks}
            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/60 shadow-sm transition-colors"
          >
            <CopyPlus size={14} />
            <span>Lấy {nonEmptyExistingCount} đề từ mục 1</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (7/12) */}
        <div className="lg:col-span-7 space-y-5">
          {/* CARD 1: Import nhiều file Word độc lập + Danh sách đề */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <UploadCloud size={17} className="text-emerald-600" />
                1. Nhập các đề cần chuẩn hóa ({items.length} đề)
              </h3>
              <div className="flex items-center gap-2">
                {items.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleReCleanAll}
                      className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      Làm sạch lại
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setItems([]);
                        setPreviewIdx(0);
                      }}
                      className="text-xs font-semibold text-red-500 hover:underline flex items-center gap-1"
                    >
                      <Trash2 size={12} /> Xóa tất cả
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Multi-file Dropzone */}
            <div
              onDragEnter={e => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragOver={e => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={e => {
                e.preventDefault();
                setDragActive(false);
              }}
              onDrop={e => {
                e.preventDefault();
                setDragActive(false);
                processDocxFiles(Array.from(e.dataTransfer.files || []));
              }}
              className={`border-2 border-dashed rounded-xl p-5 text-center transition-all ${
                dragActive
                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/30'
              }`}
            >
              <input
                type="file"
                accept=".docx"
                multiple
                ref={fileInputRef}
                className="hidden"
                onChange={e => {
                  processDocxFiles(Array.from(e.target.files || []));
                  if (e.target) e.target.value = '';
                }}
              />
              <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
                Kéo thả nhiều file Word (<code>.docx</code>) vào đây hoặc bấm nút bên dưới
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Mỗi file Word sẽ giữ độc lập 100%, không trộn lẫn với các file khác.
              </p>
              <button
                type="button"
                disabled={isReading}
                onClick={() => fileInputRef.current?.click()}
                className="mt-3 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-500/20 inline-flex items-center gap-2 disabled:opacity-50"
              >
                {isReading ? <Loader2 className="animate-spin" size={15} /> : <UploadCloud size={15} />}
                <span>{isReading ? 'Đang đọc các file Word...' : 'Chọn 1 hoặc nhiều file .docx'}</span>
              </button>
            </div>

            {/* Clean options inline */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 border border-slate-200/70 dark:border-slate-700/70">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-emerald-600"
                  checked={cleanOptions.stripInvalidChars}
                  onChange={e => onCleanOptionsChange({ ...cleanOptions, stripInvalidChars: e.target.checked })}
                />
                <span>Lọc ký tự lạ / emoji / lỗi font PDF</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-emerald-600"
                  checked={cleanOptions.stripCognitiveTags}
                  onChange={e => onCleanOptionsChange({ ...cleanOptions, stripCognitiveTags: e.target.checked })}
                />
                <span>Bỏ tag nhận thức ([NB], [TH], [VD]…)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-emerald-600"
                  checked={cleanOptions.stripLessonMarkers}
                  onChange={e => onCleanOptionsChange({ ...cleanOptions, stripLessonMarkers: e.target.checked })}
                />
                <span>Bỏ tiêu đề Bài 1:, Chương…</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-emerald-600"
                  checked={cleanOptions.stripEssayAnswer}
                  onChange={e => onCleanOptionsChange({ ...cleanOptions, stripEssayAnswer: e.target.checked })}
                />
                <span>Bỏ mục Đáp án tự luận cuối file</span>
              </label>
            </div>

            {/* Imported Independent Exams List */}
            {resolvedItems.length > 0 && (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {resolvedItems.map((it, idx) => {
                  const mcq = it.questions.filter(q => q.questionType === 'MCQ' || !q.questionType).length;
                  const tf = it.questions.filter(q => q.questionType === 'TF').length;
                  const essay = it.questions.filter(q => q.questionType === 'ESSAY').length;
                  const isSelected = idx === safePreviewIdx;
                  return (
                    <div
                      key={it.id}
                      onClick={() => setPreviewIdx(idx)}
                      className={`rounded-xl border p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2.5 cursor-pointer transition-all ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-400/40'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300'
                      }`}
                    >
                      <span className="w-6 h-6 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {it.sourceName}.docx
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {mcq} TN · {tf} Đ/S · {essay} TL →{' '}
                          <strong className="text-emerald-700 dark:text-emerald-400">{it.displayLabel}</strong>
                        </p>
                      </div>

                      {namingMode === 'filename' && (
                        <input
                          type="text"
                          value={it.customCode}
                          onClick={e => e.stopPropagation()}
                          onChange={e =>
                            setItems(prev =>
                              prev.map(x => (x.id === it.id ? { ...x, customCode: e.target.value } : x))
                            )
                          }
                          placeholder="Mã đề"
                          className="w-28 px-2 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                          title="Sửa mã đề riêng cho file này"
                        />
                      )}

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleDownloadSingle(idx);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-white dark:hover:bg-slate-700 transition-colors"
                          title="Tải riêng file Word chuẩn hóa này"
                        >
                          <FileDown size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            setItems(prev => prev.filter(x => x.id !== it.id));
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-white dark:hover:bg-slate-700 transition-colors"
                          title="Bỏ đề này khỏi danh sách"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* CARD 2: Quy tắc nhãn mã đề & căn khung */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <Sparkles size={16} className="text-violet-500" />
                2. Nhãn mã đề & Căn khung mã đề
              </h3>
              <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl gap-0.5 text-xs">
                {(
                  [
                    { id: 'filename', label: 'Theo file / Tự nhập', icon: <Tag size={12} /> },
                    { id: 'numeric', label: 'Đánh số', icon: <Hash size={12} /> },
                    { id: 'lyrics', label: 'Lời bài hát', icon: <Music size={12} /> },
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setNamingMode(tab.id)}
                    className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1 transition-all ${
                      namingMode === tab.id
                        ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {namingMode !== 'lyrics' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-500">Tiền tố khung mã đề</label>
                  <input
                    type="text"
                    value={codePrefix}
                    onChange={e => setCodePrefix(e.target.value)}
                    placeholder="Mã đề"
                    className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                {namingMode === 'numeric' && (
                  <>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500">Mã bắt đầu</label>
                      <input
                        type="number"
                        value={startNum}
                        onChange={e => setStartNum(Number(e.target.value) || 101)}
                        className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500">Bước nhảy</label>
                      <input
                        type="number"
                        min={1}
                        value={stepNum}
                        onChange={e => setStepNum(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                      />
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_LYRICS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        onLyricsConfigChange({ ...lyricsConfig, lyrics: p.lyrics, customOverrides: {} })
                      }
                      className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800"
                    >
                      ♪ {p.title}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  value={lyricsConfig.lyrics}
                  onChange={e => onLyricsConfigChange({ ...lyricsConfig, lyrics: e.target.value })}
                  placeholder="Nhập lời bài hát để đặt làm mã đề cho các đề đã chuẩn hóa..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
            )}

            {/* Cỡ chữ & Căn khung mã đề */}
            {(() => {
              const boxCfg = headerConfig.codeBoxConfig || {};
              const curContentWidth = resolvePageMarginsDxa(headerConfig.pageMargins).contentWidthDxa;
              const autoLayout = computeInfoRowLayout(previewLabel, headerConfig.codeFontSize, boxCfg, curContentWidth);
              const curWidthPct =
                typeof boxCfg.widthPercent === 'number'
                  ? boxCfg.widthPercent
                  : Math.round((autoLayout.rightColDxa / autoLayout.totalWidthDxa) * 100);
              const curHeightMm =
                typeof boxCfg.heightMm === 'number'
                  ? boxCfg.heightMm
                  : Math.round((autoLayout.rectHeightEmu / 36000) * 10) / 10;
              const updateBox = (patch: Partial<NonNullable<HeaderConfig['codeBoxConfig']>>) =>
                onHeaderConfigChange({ ...headerConfig, codeBoxConfig: { ...boxCfg, ...patch } });

              return (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Cỡ chữ & Căn khung mã đề
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onHeaderConfigChange({
                          ...headerConfig,
                          codeFontSize: null,
                          codeBoxConfig: { widthPercent: null, heightMm: null, layoutMode: 'auto', textAlign: 'center' },
                        })
                      }
                      className="text-[11px] font-semibold text-violet-600 dark:text-violet-400 hover:underline inline-flex items-center gap-1"
                    >
                      <RotateCcw size={11} /> Tự động
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">Cỡ chữ</span>
                        <strong className="text-indigo-600">
                          {typeof headerConfig.codeFontSize === 'number'
                            ? `${headerConfig.codeFontSize}pt`
                            : `Auto (${autoLayout.codeFontHalfPt / 2}pt)`}
                        </strong>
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
                        onChange={e => onHeaderConfigChange({ ...headerConfig, codeFontSize: Number(e.target.value) })}
                        className="w-full accent-indigo-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">Bề rộng ô</span>
                        <strong className="text-violet-600">{curWidthPct}%</strong>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={60}
                        step={1}
                        value={Math.min(60, Math.max(20, curWidthPct))}
                        onChange={e => updateBox({ widthPercent: Number(e.target.value) })}
                        className="w-full accent-violet-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">Chiều cao</span>
                        <strong className="text-emerald-600">{curHeightMm}mm</strong>
                      </div>
                      <input
                        type="range"
                        min={8}
                        max={24}
                        step={0.5}
                        value={Math.min(24, Math.max(8, curHeightMm))}
                        onChange={e => updateBox({ heightMm: Number(e.target.value) })}
                        className="w-full accent-emerald-600"
                      />
                    </div>
                  </div>
                </div>
              );
            })()}
          </section>

          {/* CARD 3: Form Word (Tiêu đề, Cỡ chữ đề, Lề 4 hướng) */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <FileText size={16} className="text-indigo-500" />
              3. Form chuẩn hóa Word (Tiêu đề, Cỡ chữ đề & Lề 4 hướng)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Sở / Phòng GD</label>
                <input
                  type="text"
                  value={headerConfig.departmentName}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, departmentName: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Tên trường</label>
                <input
                  type="text"
                  value={headerConfig.schoolName}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, schoolName: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Tên kỳ thi</label>
                <input
                  type="text"
                  value={headerConfig.examName}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, examName: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Môn thi</label>
                <input
                  type="text"
                  value={headerConfig.subject}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, subject: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Năm học</label>
                <input
                  type="text"
                  value={headerConfig.year}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, year: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">Thời gian làm bài</label>
                <input
                  type="text"
                  value={headerConfig.time}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, time: e.target.value })}
                  className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  className="accent-emerald-600"
                  checked={headerConfig.officialText !== ''}
                  onChange={e =>
                    onHeaderConfigChange({
                      ...headerConfig,
                      officialText: e.target.checked ? 'ĐỀ CHÍNH THỨC' : '',
                    })
                  }
                />
                <span>Thêm dòng “ĐỀ CHÍNH THỨC”</span>
              </label>
              {headerConfig.officialText !== '' && (
                <input
                  type="text"
                  value={headerConfig.officialText ?? 'ĐỀ CHÍNH THỨC'}
                  onChange={e => onHeaderConfigChange({ ...headerConfig, officialText: e.target.value })}
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                />
              )}
            </div>

            {/* Cỡ chữ nội dung đề */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Cỡ chữ nội dung đề: <span className="text-indigo-600">{bodyPt} pt</span>
                </span>
                <div className="flex gap-1">
                  {[11, 12, 13, 14].map(pt => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => onHeaderConfigChange({ ...headerConfig, bodyFontSize: pt })}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        bodyPt === pt
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {pt}pt
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="range"
                min={9}
                max={16}
                step={0.5}
                value={bodyPt}
                onChange={e => onHeaderConfigChange({ ...headerConfig, bodyFontSize: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>

            {/* Lề 4 hướng */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Lề trang / Padding 4 hướng (mm)
                </span>
                <div className="flex flex-wrap gap-1">
                  {[
                    { label: '10mm', m: { top: 10, bottom: 10, left: 10, right: 10 } },
                    { label: '12.7mm', m: { top: 12.7, bottom: 12.7, left: 12.7, right: 12.7 } },
                    { label: '15mm', m: { top: 15, bottom: 15, left: 15, right: 15 } },
                    { label: '20/20/30/15', m: { top: 20, bottom: 20, left: 30, right: 15 } },
                  ].map(p => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => updateMargins(p.m)}
                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 hover:text-emerald-700"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    { key: 'top', label: 'Trên' },
                    { key: 'bottom', label: 'Dưới' },
                    { key: 'left', label: 'Trái' },
                    { key: 'right', label: 'Phải' },
                  ] as const
                ).map(side => (
                  <div key={side.key} className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-500">{side.label} (mm)</label>
                    <input
                      type="number"
                      min={5}
                      max={45}
                      step={0.5}
                      value={curMargins[side.key]}
                      onChange={e =>
                        updateMargins({ [side.key]: clampMargin(e.target.value, curMargins[side.key]) })
                      }
                      className="w-full p-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT STICKY COLUMN (5/12): Live Preview + Export */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {resolvedItems.length > 0
                    ? `Xem trước đề ${safePreviewIdx + 1} / ${resolvedItems.length}`
                    : 'Xem trước form Word'}
                </span>
                <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 truncate">
                  {previewLabel}
                </p>
              </div>
              {resolvedItems.length > 1 && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewIdx(i => (i - 1 + resolvedItems.length) % resolvedItems.length)
                    }
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewIdx(i => (i + 1) % resolvedItems.length)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>

            <ExamHeaderPreview headerConfig={headerConfig} displayLabel={previewLabel} />

            {/* Strict Guarantee Box */}
            <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 p-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
              <ShieldCheck size={16} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <div className="space-y-0.5">
                <p className="font-bold">Chế độ Chuẩn Hóa Độc Lập</p>
                <p className="text-[11px] opacity-90">
                  Không trộn lẫn giữa các đề · Không xáo thứ tự câu hỏi · Không đảo đáp án A,B,C,D / a,b,c,d.
                </p>
              </div>
            </div>

            {isExporting && exportProgress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <span className="truncate pr-2">Đang chuẩn hóa: {exportProgress.label}</span>
                  <span>
                    {exportProgress.current}/{exportProgress.total}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-600 to-teal-500 transition-all duration-200"
                    style={{
                      width: `${Math.round((exportProgress.current / Math.max(1, exportProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleExportAllZip}
                disabled={isExporting || resolvedItems.length === 0}
                className="w-full py-3.5 px-5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl font-bold text-sm shadow-xl shadow-emerald-500/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.99]"
              >
                {isExporting ? <Loader2 className="animate-spin" size={18} /> : <FileCheck2 size={18} />}
                <span>
                  {isExporting
                    ? 'Đang chuẩn hóa & nén ZIP...'
                    : `Chuẩn Hóa & Tải ZIP (${resolvedItems.length} đề + Excel)`}
                </span>
              </button>

              {activePreview && (
                <button
                  type="button"
                  onClick={() => handleDownloadSingle(safePreviewIdx)}
                  disabled={isExporting || isDownloadingSingle}
                  className="w-full py-2.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-semibold text-xs transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isDownloadingSingle ? <Loader2 className="animate-spin" size={15} /> : <FileDown size={15} />}
                  <span>Tải riêng đề đang xem ({activePreview.displayLabel})</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StandardizeStudio;
