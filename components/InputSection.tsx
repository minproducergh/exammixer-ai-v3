import React, { useState, useRef } from 'react';
import {
  Keyboard,
  Loader2,
  Sparkles,
  FileText,
  UploadCloud,
  Image as ImageIcon,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  BookOpen,
  FolderUp,
} from 'lucide-react';
import { extractTextFromDocx, readDocxParagraphs } from '../services/docxReaderService';
import { parseDocParagraphs } from '../services/localParserService';
import { CleanOptions } from '../services/cleanService';
import { Question, ToastMessage, ImportMode } from '../types';

export const SAMPLE_EXAM_TEXT = `I/ TRẮC NGHIỆM NHIỀU LỰA CHỌN
Câu 1: [NB] Giải phương trình $x^2 - 4 = 0$ có tập nghiệm là:
A. $S = \\{2\\}$
B. $S = \\{-2\\}$
C. $S = \\{-2; 2\\}$
D. Vô nghiệm
Đáp án: C

Câu 2: [NB] Thủ đô của nước Cộng hòa Xã hội Chủ nghĩa Việt Nam là thành phố nào?
A. Hà Nội
B. Thành phố Hồ Chí Minh
C. Đà Nẵng
D. Hải Phòng
Đáp án: A

Câu 3: [TH] Giá trị của biểu thức $\\frac{1}{2} + \\frac{1}{3}$ bằng:
A. $\\frac{2}{5}$
B. $\\frac{5}{6}$
C. $\\frac{1}{6}$
D. $\\frac{3}{5}$
Đáp án: B

Câu 4: [TH] Hành tinh nào gần Mặt Trời nhất trong Hệ Mặt Trời?
A. Sao Kim
B. Sao Hỏa
C. Sao Thủy
D. Trái Đất
Đáp án: C

II/ TRẮC NGHIỆM ĐÚNG SAI
Câu 1: Đọc đoạn tư liệu sau đây:
"Nước Việt Nam có quyền hưởng tự do và độc lập, và sự thật đã thành một nước tự do, độc lập."
(Hồ Chí Minh, Tuyên ngôn Độc lập, ngày 2/9/1945)
a. Đoạn trích trên nằm trong bản Tuyên ngôn Độc lập năm 1945. (Đúng)
b. Tác giả bản Tuyên ngôn Độc lập là Chủ tịch Hồ Chí Minh. (Đúng)
c. Văn kiện trên được công bố tại thành phố Huế. (Sai)
d. Văn kiện khẳng định quyền tự do và độc lập của dân tộc Việt Nam. (Đúng)

III/ TỰ LUẬN
Câu 1: (3.0 điểm) [VD] Trình bày ý nghĩa của việc rèn luyện tư duy phản biện trong học tập hiện đại?
`;

interface InputSectionProps {
  cleanOptions: CleanOptions;
  onCleanOptionsChange: (opts: CleanOptions) => void;
  importMode: ImportMode;
  onImportModeChange: (mode: ImportMode) => void;
  onParseText: (text: string, opts?: { useAI?: boolean; sourceName?: string }) => void;
  onParseImage: (base64Image: string, mimeType: string, sourceName?: string) => void;
  onLoadLocalQuestions: (
    questions: Question[],
    warnings: { index: number; message: string }[],
    sourceName?: string
  ) => void;
  onImportJsonFile: (file: File) => void;
  onNotify: (toast: Omit<ToastMessage, 'id'>) => void;
  isProcessing: boolean;
}

const InputSection: React.FC<InputSectionProps> = ({
  cleanOptions,
  onCleanOptionsChange,
  importMode,
  onImportModeChange,
  onParseText,
  onParseImage,
  onLoadLocalQuestions,
  onImportJsonFile,
  onNotify,
  isProcessing,
}) => {
  const [useAI, setUseAI] = useState(false);
  const [activeTab, setActiveTab] = useState<'text' | 'word' | 'image'>('text');
  const [textInput, setTextInput] = useState('');
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [showCleanDrawer, setShowCleanDrawer] = useState(false);

  const wordInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const handleTextSubmit = () => {
    if (!textInput.trim()) return;
    onParseText(textInput, { useAI });
  };

  const handleLoadSample = () => {
    setActiveTab('text');
    setTextInput(SAMPLE_EXAM_TEXT);
    onParseText(SAMPLE_EXAM_TEXT, { useAI: false });
  };

  const stripExt = (name: string) => name.replace(/\.[^.]+$/, '').trim().slice(0, 32);

  const processWord = async (file: File) => {
    setIsReadingFile(true);
    const sourceName = stripExt(file.name);
    try {
      try {
        const paras = await readDocxParagraphs(file);
        const res = parseDocParagraphs(paras, cleanOptions);
        if (res.questions.length > 0) {
          onLoadLocalQuestions(res.questions, res.warnings, sourceName);
          return;
        }
      } catch {
        // Fallback sang trích xuất text thô
      }
      const text = await extractTextFromDocx(file);
      if (!text || text.trim().length === 0) {
        onNotify({
          type: 'warning',
          title: `File "${file.name}" trống`,
          description: 'Không tìm thấy nội dung văn bản hợp lệ trong file .docx.',
        });
        return;
      }
      onParseText(text, { useAI, sourceName });
    } catch (err) {
      onNotify({
        type: 'error',
        title: `Lỗi đọc file "${file.name}"`,
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsReadingFile(false);
    }
  };

  const processImage = async (file: File) => {
    setIsReadingFile(true);
    const sourceName = stripExt(file.name);
    try {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || '');
        const base64String = result.includes(',') ? result.split(',')[1] : result;
        onParseImage(base64String, file.type || 'image/png', sourceName);
        setIsReadingFile(false);
      };
      reader.onerror = () => {
        onNotify({ type: 'error', title: 'Lỗi đọc ảnh', description: 'Không thể đọc dữ liệu từ file ảnh đã chọn.' });
        setIsReadingFile(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Lỗi xử lý ảnh',
        description: err instanceof Error ? err.message : String(err),
      });
      setIsReadingFile(false);
    }
  };

  const handleFileRoute = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.docx')) {
      setActiveTab('word');
      await processWord(file);
    } else if (lower.endsWith('.json')) {
      onImportJsonFile(file);
    } else if (file.type.startsWith('image/')) {
      setActiveTab('image');
      await processImage(file);
    } else {
      onNotify({
        type: 'warning',
        title: 'Định dạng chưa hỗ trợ',
        description: 'Vui lòng chọn file Word (.docx), Ảnh (.png/.jpg) hoặc file sao lưu (.json).',
      });
    }
  };

  const handleWordUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      await processWord(file);
    }
    if (e.target) e.target.value = '';
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await processImage(file);
    if (e.target) e.target.value = '';
  };

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onImportJsonFile(file);
    if (e.target) e.target.value = '';
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files || []);
    for (const file of files) {
      await handleFileRoute(file);
    }
  };

  const placeholderText = `Câu 1: Giải phương trình $x^2 - 4 = 0$
A. x = 2
B. x = -2
C. x = \\pm 2
D. Vô nghiệm
Đáp án: C

Hoặc cú pháp nhanh # / $:
# Thủ đô của Việt Nam là?
$ Hà Nội *
$ TP. Hồ Chí Minh
$ Đà Nẵng
$ Huế`;

  const activeCleanCount = [
    cleanOptions.stripLessonMarkers,
    cleanOptions.stripEssayAnswer,
    cleanOptions.stripCognitiveTags,
    cleanOptions.stripInvalidChars,
  ].filter(Boolean).length;

  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-2xl shadow-sm border transition-all duration-200 h-full flex flex-col overflow-hidden ${
        dragActive
          ? 'border-violet-500 ring-2 ring-violet-500/30'
          : 'border-slate-200/80 dark:border-slate-800'
      }`}
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrag}
      onDrop={handleDrop}
    >
      {/* Top Tabs + Quick Actions */}
      <div className="p-3 sm:p-4 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl gap-1">
          {(['text', 'word', 'image'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-2 px-2.5 text-xs sm:text-sm font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all duration-200 ${
                activeTab === tab
                  ? 'bg-white dark:bg-slate-700 text-violet-600 dark:text-violet-300 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {tab === 'text' && <Keyboard size={15} />}
              {tab === 'word' && <FileText size={15} />}
              {tab === 'image' && <ImageIcon size={15} />}
              <span>{tab === 'text' ? 'Văn Bản' : tab === 'word' ? 'File Word' : 'Ảnh (AI)'}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setShowCleanDrawer(v => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 transition-colors"
            >
              <SlidersHorizontal size={13} />
              <span>Làm sạch ({activeCleanCount}/4)</span>
              {showCleanDrawer ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>

            <div
              className="inline-flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200/70 dark:border-slate-700 text-[11px]"
              title="Đề mới: mỗi lần import tạo 1 đề gốc riêng (hỗ trợ 2, 3, 4... đề gốc)"
            >
              {(
                [
                  { id: 'new-bank', label: '+ Đề gốc mới' },
                  { id: 'replace', label: 'Thay thế' },
                  { id: 'append', label: 'Gộp thêm' },
                ] as { id: ImportMode; label: string }[]
              ).map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onImportModeChange(m.id)}
                  className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                    importMode === m.id
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleLoadSample}
              disabled={isProcessing}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 px-2.5 py-1 rounded-lg transition-colors"
              title="Nạp nhanh bộ đề mẫu (TN + Đ/S + Tự luận) để thử trộn đề"
            >
              <BookOpen size={13} />
              <span>Đề mẫu</span>
            </button>
            <input
              type="file"
              accept=".json"
              className="hidden"
              ref={jsonInputRef}
              onChange={handleJsonUpload}
            />
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-1 rounded-lg transition-colors"
              title="Mở đề đã lưu từ file JSON"
            >
              <FolderUp size={13} />
              <span>Mở JSON</span>
            </button>
          </div>
        </div>

        {showCleanDrawer && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 flex flex-col gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 shrink-0 accent-violet-600"
                checked={cleanOptions.stripLessonMarkers}
                onChange={e => onCleanOptionsChange({ ...cleanOptions, stripLessonMarkers: e.target.checked })}
              />
              <span>Bỏ cụm từ chỉ bài (Bài 1:, Bài 2:, Chương…)</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 shrink-0 accent-violet-600"
                checked={cleanOptions.stripEssayAnswer}
                onChange={e => onCleanOptionsChange({ ...cleanOptions, stripEssayAnswer: e.target.checked })}
              />
              <span>Bỏ mục “Đáp án tự luận” / hướng dẫn chấm cuối file</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 shrink-0 accent-violet-600"
                checked={cleanOptions.stripCognitiveTags}
                onChange={e => onCleanOptionsChange({ ...cleanOptions, stripCognitiveTags: e.target.checked })}
              />
              <span>Bỏ tag mức độ nhận thức ([NB], [TH], [VD], [VDC]…)</span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 shrink-0 accent-violet-600"
                checked={cleanOptions.stripInvalidChars}
                onChange={e => onCleanOptionsChange({ ...cleanOptions, stripInvalidChars: e.target.checked })}
              />
              <span>Lọc ký tự không phù hợp (emoji, ký tự ẩn, lỗi font PDF, ký tự trang trí…)</span>
            </label>
          </div>
        )}
      </div>

      {/* Tab Body */}
      <div className="flex-1 p-3 sm:p-4 overflow-y-auto relative flex flex-col">
        {activeTab === 'text' && (
          <div className="flex-1 flex flex-col gap-3 min-h-[300px]">
            <div className="bg-violet-50/80 dark:bg-violet-950/30 text-violet-800 dark:text-violet-200 text-xs p-2.5 rounded-xl border border-violet-100 dark:border-violet-900/50 leading-relaxed">
              Dán đề chuẩn <code>Câu 1: ... A. B. C. D. Đáp án: A</code> hoặc dùng <code>#</code> / <code>$</code> kèm <code>*</code>. Kéo thả file <code>.docx</code> bất cứ lúc nào.
            </div>
            <textarea
              className="flex-1 w-full min-h-[200px] p-3.5 border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl focus:ring-2 focus:ring-violet-500 focus:border-transparent resize-none font-mono text-sm leading-relaxed transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-600 outline-none"
              placeholder={placeholderText}
              value={textInput}
              onChange={e => setTextInput(e.target.value)}
              disabled={isProcessing}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="accent-violet-600 rounded"
                  checked={useAI}
                  onChange={e => setUseAI(e.target.checked)}
                />
                <span>Dùng AI phân tích (cần API Key)</span>
              </label>
              {textInput && (
                <button
                  type="button"
                  onClick={() => setTextInput('')}
                  className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  Xóa khung nhập
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleTextSubmit}
              disabled={isProcessing || !textInput.trim()}
              className="w-full py-3 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl font-semibold shadow-lg shadow-violet-500/25 transition-all disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.99]"
            >
              {isProcessing ? <Loader2 className="animate-spin" size={18} /> : <Sparkles size={17} />}
              <span>Phân Tích & Thêm Câu Hỏi</span>
            </button>
          </div>
        )}

        {activeTab === 'word' && (
          <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center border-2 border-dashed rounded-2xl p-6 transition-all border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-950/30 min-h-[280px]">
            <div className="w-20 h-20 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 rounded-2xl flex items-center justify-center shadow-inner">
              <FileText size={40} />
            </div>
            <div className="max-w-xs space-y-1.5">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Tải 1 hoặc nhiều file Word (.docx)</h3>
              <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm leading-relaxed">
                Có thể chọn nhiều file <code>.docx</code> cùng lúc — mỗi file tự tạo thành 1 Đề gốc căn cứ riêng để trộn xen kẽ.
              </p>
            </div>

            <input
              type="file"
              accept=".docx"
              multiple
              className="hidden"
              ref={wordInputRef}
              onChange={handleWordUpload}
            />

            <button
              type="button"
              onClick={() => wordInputRef.current?.click()}
              disabled={isProcessing || isReadingFile}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold shadow-lg shadow-blue-500/25 transition-all disabled:opacity-50 flex items-center gap-2 active:scale-[0.98]"
            >
              {isProcessing || isReadingFile ? <Loader2 className="animate-spin" size={18} /> : <UploadCloud size={18} />}
              <span>{isProcessing || isReadingFile ? 'Đang đọc file...' : 'Chọn File Word (.docx)'}</span>
            </button>
          </div>
        )}

        {activeTab === 'image' && (
          <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center border-2 border-dashed rounded-2xl p-6 transition-all border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-950/30 min-h-[280px]">
            <div className="w-20 h-20 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center shadow-inner">
              <ImageIcon size={40} />
            </div>
            <div className="max-w-xs space-y-1.5">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Nhận diện đề từ Ảnh</h3>
              <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm leading-relaxed">
                Dùng Gemini / OpenAI Vision trích xuất câu hỏi, công thức toán và đáp án đã khoanh từ ảnh chụp đề thi.
              </p>
            </div>

            <input
              type="file"
              accept="image/*"
              className="hidden"
              ref={imageInputRef}
              onChange={handleImageUpload}
            />

            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={isProcessing || isReadingFile}
              className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold shadow-lg shadow-emerald-500/25 transition-all disabled:opacity-50 flex items-center gap-2 active:scale-[0.98]"
            >
              {isProcessing || isReadingFile ? <Loader2 className="animate-spin" size={18} /> : <UploadCloud size={18} />}
              <span>{isProcessing || isReadingFile ? 'Đang xử lý...' : 'Chọn File Ảnh'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default InputSection;
