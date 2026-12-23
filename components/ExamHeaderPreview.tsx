import React from 'react';
import {
  HeaderConfig,
  computeInfoRowLayout,
  resolvePageMarginsDxa,
  DEFAULT_PAGE_MARGINS_MM,
} from '../services/docxService';
import { Maximize2, CheckCircle2 } from 'lucide-react';

interface ExamHeaderPreviewProps {
  headerConfig: HeaderConfig;
  displayLabel: string;
}

const ExamHeaderPreview: React.FC<ExamHeaderPreviewProps> = ({ headerConfig, displayLabel }) => {
  const margins = resolvePageMarginsDxa(headerConfig.pageMargins);
  const layout = computeInfoRowLayout(
    displayLabel,
    headerConfig.codeFontSize,
    headerConfig.codeBoxConfig,
    margins.contentWidthDxa
  );
  const leftPct = Math.round((layout.leftColDxa / layout.totalWidthDxa) * 100);
  const rightPct = 100 - leftPct;
  const codePt = layout.codeFontHalfPt / 2;
  const bodyPt =
    typeof headerConfig.bodyFontSize === 'number' && !isNaN(headerConfig.bodyFontSize)
      ? headerConfig.bodyFontSize
      : 12;
  const heightMm = Math.round((layout.rectHeightEmu / 36000) * 10) / 10;
  const stackedWidthPct = Math.round((layout.rectWidthDxa / layout.totalWidthDxa) * 100);
  const alignClass =
    layout.textAlign === 'left' ? 'text-left' : layout.textAlign === 'right' ? 'text-right' : 'text-center';
  const minHeightPx = Math.max(24, Math.round(heightMm * 2.4));

  const mTop = headerConfig.pageMargins?.top ?? DEFAULT_PAGE_MARGINS_MM.top;
  const mBottom = headerConfig.pageMargins?.bottom ?? DEFAULT_PAGE_MARGINS_MM.bottom;
  const mLeft = headerConfig.pageMargins?.left ?? DEFAULT_PAGE_MARGINS_MM.left;
  const mRight = headerConfig.pageMargins?.right ?? DEFAULT_PAGE_MARGINS_MM.right;
  const toPreviewPx = (mm: number) => Math.max(8, Math.min(36, Math.round(mm * 1.05)));

  const modeLabel =
    layout.mode === 'stacked'
      ? `Hàng riêng · ${codePt}pt · cao ${heightMm}mm`
      : layout.mode === 'inline-multiline'
      ? `2 dòng · ${codePt}pt · rộng ${rightPct}% · cao ${heightMm}mm`
      : `Cùng hàng · ${codePt}pt · rộng ${rightPct}% · cao ${heightMm}mm`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <Maximize2 size={12} className="text-indigo-500" />
          Mô phỏng phần đầu trang Word (A4)
        </span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-medium">
          <CheckCircle2 size={11} />
          {modeLabel}
        </span>
      </div>

      {/* Khung giấy A4 mô phỏng chuẩn Times New Roman với lề 4 hướng */}
      <div
        className="bg-white text-black rounded-xl border border-slate-300 dark:border-slate-700 shadow-inner font-serif select-none overflow-hidden transition-all"
        style={{
          paddingTop: `${toPreviewPx(mTop)}px`,
          paddingBottom: `${toPreviewPx(mBottom)}px`,
          paddingLeft: `${toPreviewPx(mLeft)}px`,
          paddingRight: `${toPreviewPx(mRight)}px`,
        }}
      >
        {/* Bảng tiêu đề Sở/Trường - Kỳ thi/Môn */}
        <div className="grid grid-cols-12 gap-2 text-center leading-snug">
          <div className="col-span-5 flex flex-col items-center">
            <div className="text-[10px] sm:text-[11px] uppercase tracking-tight">
              {headerConfig.departmentName || 'SỞ GD & ĐT'}
            </div>
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-tight">
              {headerConfig.schoolName || 'TRƯỜNG THPT'}
            </div>
            <div className="w-24 sm:w-28 h-[1px] bg-black my-1" />
            {headerConfig.officialText !== '' && (
              <div className="text-[10px] sm:text-[11px] italic">
                {headerConfig.officialText ?? 'ĐỀ CHÍNH THỨC'}
              </div>
            )}
          </div>

          <div className="col-span-7 flex flex-col items-center">
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-tight">
              {headerConfig.examName || 'KIỂM TRA'} - NĂM HỌC {headerConfig.year || '2025 - 2026'}
            </div>
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-tight">
              MÔN: {headerConfig.subject || 'MÔN HỌC'}
            </div>
            <div className="w-20 sm:w-24 h-[1px] bg-black my-1" />
            <div className="text-[10px] sm:text-[11px] italic">
              Thời gian làm bài : {headerConfig.time || '45 Phút'}
            </div>
          </div>
        </div>

        {/* Dòng Họ tên / SBD + Ô Mã đề tự tính kích thước */}
        {layout.mode === 'stacked' ? (
          <div className="mt-2.5 pt-1 border-b border-black pb-2 space-y-1.5">
            <div className="text-[10px] sm:text-[11px] truncate">
              {layout.studentInfoText}
            </div>
            <div className="flex justify-center">
              <div
                className={`border border-black px-2 py-1 font-bold leading-tight bg-white flex items-center ${
                  layout.textAlign === 'left'
                    ? 'justify-start'
                    : layout.textAlign === 'right'
                    ? 'justify-end'
                    : 'justify-center'
                } ${alignClass}`}
                style={{
                  fontSize: `${Math.max(8, Math.round(codePt * 0.88 * 10) / 10)}px`,
                  width: `${Math.min(96, Math.max(30, stackedWidthPct))}%`,
                  minHeight: `${minHeightPx}px`,
                }}
              >
                <span className="break-words w-full">{displayLabel}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-2.5 pt-1 border-b border-black pb-1.5 flex items-center gap-2">
            <div
              className="text-[10px] sm:text-[11px] truncate"
              style={{ width: `${leftPct}%` }}
              title={layout.studentInfoText}
            >
              {layout.studentInfoText}
            </div>
            <div
              className="flex justify-end shrink-0"
              style={{ width: `${rightPct}%` }}
            >
              <div
                className={`w-full border border-black px-1.5 py-1 font-bold leading-tight bg-white break-words flex items-center ${
                  layout.textAlign === 'left'
                    ? 'justify-start'
                    : layout.textAlign === 'right'
                    ? 'justify-end'
                    : 'justify-center'
                } ${alignClass}`}
                style={{
                  fontSize: `${Math.max(8, Math.round(codePt * 0.88 * 10) / 10)}px`,
                  minHeight: `${minHeightPx}px`,
                }}
              >
                <span className="break-words w-full">{displayLabel}</span>
              </div>
            </div>
          </div>
        )}

        {/* Xem trước cỡ chữ nội dung đề + chân trang */}
        <div className="mt-2 space-y-1">
          <div
            className="font-bold leading-snug text-black"
            style={{ fontSize: `${Math.max(8, Math.round(bodyPt * 0.85 * 10) / 10)}px` }}
          >
            I/ TRẮC NGHIỆM NHIỀU LỰA CHỌN
          </div>
          <div
            className="leading-snug text-slate-800 truncate"
            style={{ fontSize: `${Math.max(8, Math.round(bodyPt * 0.85 * 10) / 10)}px` }}
          >
            <strong>Câu 1:</strong> Nội dung câu hỏi mẫu cỡ chữ {bodyPt}pt...
          </div>
          <div className="pt-1 flex justify-between items-center text-[9px] text-slate-500 border-t border-dashed border-slate-200">
            <span>Lề: {mTop}/{mBottom}/{mLeft}/{mRight}mm</span>
            <span className="truncate max-w-[65%]">Trang 1/2 - {displayLabel}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExamHeaderPreview;
