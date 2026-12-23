import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  TabStopType,
  LineRuleType,
  Footer,
  SimpleField,
  Math as DocxMath,
  PageOrientation,
  TableLayoutType,
  HeightRule,
  VerticalAlignTable,
  UnderlineType,
} from 'docx';
import JSZip from 'jszip';
import { Question } from '../types';
import { latexToMath, latexToPlain } from './latexService';

export interface CodeBoxConfig {
  /** Bề rộng ô mã đề theo % bề rộng bảng (20..55). null/undefined = tự động */
  widthPercent?: number | null;
  /** Chiều cao khung mã đề theo mm (8..26). null/undefined = tự động */
  heightMm?: number | null;
  /** Vị trí khung: auto | inline (cùng hàng bên phải) | stacked (hàng riêng căn giữa) */
  layoutMode?: 'auto' | 'inline' | 'stacked';
  /** Căn lề chữ bên trong khung */
  textAlign?: 'left' | 'center' | 'right';
}

export interface PageMarginsConfig {
  /** Lề trên (mm), mặc định 12.7mm (= 0.5 inch) */
  top?: number;
  /** Lề dưới (mm), mặc định 12.7mm */
  bottom?: number;
  /** Lề trái (mm), mặc định 12.7mm */
  left?: number;
  /** Lề phải (mm), mặc định 12.7mm */
  right?: number;
}

export const DEFAULT_PAGE_MARGINS_MM: Required<PageMarginsConfig> = {
  top: 12.7,
  bottom: 12.7,
  left: 12.7,
  right: 12.7,
};

export interface HeaderConfig {
  schoolName: string;
  departmentName: string;
  examName: string;
  year: string;
  subject: string;
  time: string;
  officialText?: string;
  pageNote?: string;
  /** Cỡ chữ nội dung đề thi (pt, VD: 9..16). Mặc định 12pt. */
  bodyFontSize?: number | null;
  /** Lề / padding 4 hướng trang Word (mm). Mặc định 12.7mm mỗi cạnh. */
  pageMargins?: PageMarginsConfig;
  /** Cỡ chữ mã đề tùy chỉnh (pt, VD: 8..20). Để null/undefined = tự động tính toán. */
  codeFontSize?: number | null;
  /** Tùy chỉnh căn khung mã đề (rộng %, cao mm, vị trí, căn lề chữ) */
  codeBoxConfig?: CodeBoxConfig;
  sectionPoints?: {
    mcq?: number | string | null;
    tf?: number | string | null;
    essay?: number | string | null;
  };
  seed?: number | string;
}

export interface InfoRowLayout {
  mode: 'inline' | 'inline-multiline' | 'stacked';
  totalWidthDxa: number;
  leftColDxa: number;
  rightColDxa: number;
  rowHeightDxa: number;
  rectWidthDxa: number;
  rectHeightEmu: number;
  rectPosHEmu: number;
  rectPosVEmu: number;
  codeFontHalfPt: number;
  infoFontHalfPt: number;
  studentInfoText: string;
  estimatedLines: 1 | 2;
  textAlign: 'left' | 'center' | 'right';
}

const FONT = 'Times New Roman';
const S12 = 24;
const S11 = 22;
const S115 = 23;
const S13 = 26;

const strictSpacing = { line: 240, lineRule: LineRuleType.AUTO, before: 0, after: 0 };
const headerTitleSpacing = { line: 288, lineRule: LineRuleType.AUTO, before: 0, after: 0 };
const noBorder = { style: BorderStyle.NONE, size: 0, color: 'auto' };
const allNoBorders = {
  top: noBorder,
  bottom: noBorder,
  left: noBorder,
  right: noBorder,
  insideVertical: noBorder,
  insideHorizontal: noBorder,
};
const TAB_STOPS = [245, 2621, 5242, 7862];
const tabStopsAll = TAB_STOPS.map(position => ({ type: TabStopType.LEFT, position }));

const TWIP_TO_EMU = 635; // 914400 EMU/inch / 1440 twips/inch
const MM_TO_TWIPS = 1440 / 25.4; // ≈ 56.6929 twips/mm
const PAGE_WIDTH_A4_DXA = 11907;
const TOTAL_TABLE_DXA = 10440;
const HEADER_LEFT_DXA = 4709; // 3.27"
const HEADER_RIGHT_DXA = 5731;
const DEFAULT_INFO_RIGHT_DXA = 2088; // 20% của 10440
const MAX_INLINE_RIGHT_DXA = 5040; // ~48% trang để dòng Họ tên / SBD vẫn gọn 1 hàng
const SHAPE_LINE_W = 9525; // 0.75pt
const RECT_H_1LINE_EMU = 304800; // 0.333" (480 twips)
const RECT_H_2LINE_EMU = 495300; // 0.542" (780 twips)
const LINE_LEFT_DXA = 2726;
const LINE_RIGHT_DXA = 2246;
const LINE_POS_V_EMU = 180000;

export function resolvePageMarginsDxa(margins?: PageMarginsConfig): {
  top: number;
  bottom: number;
  left: number;
  right: number;
  contentWidthDxa: number;
} {
  const clampMm = (v: number | undefined, fallback: number) =>
    typeof v === 'number' && !isNaN(v) ? Math.min(45, Math.max(5, v)) : fallback;
  const topMm = clampMm(margins?.top, DEFAULT_PAGE_MARGINS_MM.top);
  const bottomMm = clampMm(margins?.bottom, DEFAULT_PAGE_MARGINS_MM.bottom);
  const leftMm = clampMm(margins?.left, DEFAULT_PAGE_MARGINS_MM.left);
  const rightMm = clampMm(margins?.right, DEFAULT_PAGE_MARGINS_MM.right);

  const top = Math.round(topMm * MM_TO_TWIPS);
  const bottom = Math.round(bottomMm * MM_TO_TWIPS);
  const left = Math.round(leftMm * MM_TO_TWIPS);
  const right = Math.round(rightMm * MM_TO_TWIPS);
  // Tại mặc định 12.7mm (720 twips mỗi bên): 11907 - 720 - 720 - 27 = 10440 (khớp 100% bản gốc)
  const contentWidthDxa = Math.max(5200, PAGE_WIDTH_A4_DXA - left - right - 27);
  return { top, bottom, left, right, contentWidthDxa };
}

const escapeXml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const SHAPE_URI = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';

/**
 * Ước lượng độ rộng (twips) của chuỗi văn bản tiếng Việt trong font Times New Roman.
 * Có cộng biên độ an toàn cho chữ in đậm trong Microsoft Word để tránh xuống dòng ngoài ý muốn.
 */
export function estimateTextWidthTwips(text: string, fontPt: number, bold = true): number {
  const scale = (fontPt / 13) * (bold ? 1.2 : 0.98);
  let total = 0;
  for (const ch of text) {
    if (ch === ' ') {
      total += 70;
    } else if (/[iIljft1.,:;!|'"()[\]]/.test(ch)) {
      total += 78;
    } else if (/[mwMW]/.test(ch)) {
      total += 206;
    } else if (ch >= 'A' && ch <= 'Z') {
      total += 164;
    } else if (ch !== ch.toLowerCase() && ch === ch.toUpperCase()) {
      // Ký tự tiếng Việt in hoa (Đ, Â, Ă, Ô, Ơ, Ư...)
      total += 170;
    } else if (/[0-9]/.test(ch)) {
      total += 136;
    } else {
      total += 124;
    }
  }
  return Math.ceil(total * scale);
}

/**
 * Tự động tạo chuỗi "Họ tên : ... Số báo danh : ..." vừa khít 1 dòng với bề rộng cột trái.
 */
function buildStudentInfoText(leftColDxa: number, fontPt: number): string {
  // Giữ nguyên mẫu chuẩn gốc khi cột trái rộng đầy đủ (mã số ngắn)
  if (leftColDxa >= 8200 && fontPt >= 13) {
    return 'Họ tên : ..................................................... Số báo danh : ...................';
  }
  const usableTwips = Math.max(2400, leftColDxa - 240);
  const labelName = 'Họ tên : ';
  const labelSbd = ' Số báo danh : ';
  const labelsWidth = estimateTextWidthTwips(labelName + labelSbd, fontPt, false);
  const dotWidth = 65 * (fontPt / 13);
  const availableDots = Math.max(16, Math.floor((usableTwips - labelsWidth) / dotWidth));
  const nameDots = Math.max(10, Math.round(availableDots * 0.72));
  const sbdDots = Math.max(5, availableDots - nameDots);
  return `${labelName}${'.'.repeat(nameDots)}${labelSbd}${'.'.repeat(sbdDots)}`;
}

const MM_TO_EMU = 36000; // 914400 EMU/inch / 25.4 mm/inch

/**
 * Tính chiều cao khung hình chữ nhật (EMU) & chiều cao hàng (twips) theo cỡ chữ (pt), số dòng và chiều cao tùy chỉnh (mm).
 */
function calcBoxVerticalMetrics(
  fontPt: number,
  lines: 1 | 2,
  customHeightMm?: number | null
): { rectHeightEmu: number; rowHeightDxa: number } {
  if (typeof customHeightMm === 'number' && !isNaN(customHeightMm) && customHeightMm >= 7 && customHeightMm <= 30) {
    const rectHeightEmu = Math.round(customHeightMm * MM_TO_EMU);
    const rectTwips = Math.ceil(rectHeightEmu / TWIP_TO_EMU);
    return { rectHeightEmu, rowHeightDxa: rectTwips + 144 };
  }
  if (fontPt <= 13 && lines === 1) {
    return { rectHeightEmu: RECT_H_1LINE_EMU, rowHeightDxa: 624 };
  }
  const lineHeightTwips = Math.ceil(fontPt * 20 * 1.35);
  const padVerticalTwips = 160;
  const rectTwips = Math.max(lines === 1 ? 480 : 820, lineHeightTwips * lines + padVerticalTwips);
  const rectHeightEmu = rectTwips * TWIP_TO_EMU;
  const rowHeightDxa = rectTwips + 144;
  return { rectHeightEmu, rowHeightDxa };
}

/**
 * Tính toán lại bố cục dòng Họ tên / SBD + Khung mã đề sao cho phù hợp với mọi độ dài mã đề,
 * cỡ chữ mã đề tùy chỉnh và tùy chỉnh căn khung (rộng %, cao mm, vị trí, căn lề).
 */
export function computeInfoRowLayout(
  displayLabel: string,
  customFontSizePt?: number | null,
  boxConfig?: CodeBoxConfig,
  tableWidthDxa: number = TOTAL_TABLE_DXA
): InfoRowLayout {
  const totalW = Math.max(5200, Math.round(tableWidthDxa));
  const maxInlineRight = Math.min(MAX_INLINE_RIGHT_DXA, Math.round(totalW * 0.483));
  const defaultRight = Math.min(DEFAULT_INFO_RIGHT_DXA, Math.round(totalW * 0.25));
  const cleanLabel = (displayLabel || '').trim() || 'Mã đề 101';
  // Padding bên trong hộp chữ nhật (lIns + rIns ≈ 216 twips) + đệm an toàn 280 twips + lề ô 216 twips
  const BOX_INNER_PAD_DXA = 496;
  const CELL_OUTER_PAD_DXA = 216;
  const TOTAL_EXTRA_DXA = BOX_INNER_PAD_DXA + CELL_OUTER_PAD_DXA;

  const textAlign: 'left' | 'center' | 'right' = boxConfig?.textAlign || 'center';
  const prefLayout = boxConfig?.layoutMode || 'auto';
  const customHeightMm = boxConfig?.heightMm;
  const hasCustomWidth =
    typeof boxConfig?.widthPercent === 'number' &&
    !isNaN(boxConfig.widthPercent) &&
    boxConfig.widthPercent >= 18 &&
    boxConfig.widthPercent <= 65;

  const hasCustomSize =
    typeof customFontSizePt === 'number' && !isNaN(customFontSizePt) && customFontSizePt >= 8 && customFontSizePt <= 24;

  // Nếu người dùng chọn tách hàng riêng (stacked)
  if (prefLayout === 'stacked') {
    const chosenPt = hasCustomSize ? customFontSizePt! : 12;
    const textW = estimateTextWidthTwips(cleanLabel, chosenPt, true);
    const stackedRectW = hasCustomWidth
      ? Math.round((totalW * Math.min(95, Math.max(25, boxConfig!.widthPercent!))) / 100)
      : Math.min(totalW - 400, Math.max(4600, textW + BOX_INNER_PAD_DXA));
    const needsTwoLines = textW > stackedRectW - BOX_INNER_PAD_DXA;
    const { rectHeightEmu, rowHeightDxa } = calcBoxVerticalMetrics(chosenPt, needsTwoLines ? 2 : 1, customHeightMm);
    return {
      mode: 'stacked',
      totalWidthDxa: totalW,
      leftColDxa: totalW,
      rightColDxa: totalW,
      rowHeightDxa,
      rectWidthDxa: Math.round(stackedRectW),
      rectHeightEmu,
      rectPosHEmu: Math.round(((totalW - stackedRectW) / 2) * TWIP_TO_EMU),
      rectPosVEmu: Math.round((rowHeightDxa * TWIP_TO_EMU - rectHeightEmu) / 2),
      codeFontHalfPt: Math.round(chosenPt * 2),
      infoFontHalfPt: 26,
      studentInfoText: buildStudentInfoText(totalW - 400, 13),
      estimatedLines: needsTwoLines ? 2 : 1,
      textAlign,
    };
  }

  // Nếu người dùng tự kéo bề rộng % trên cùng 1 hàng
  if (hasCustomWidth) {
    const rightColDxa = Math.round((totalW * boxConfig!.widthPercent!) / 100);
    const leftColDxa = totalW - rightColDxa;
    const rectWidthDxa = Math.max(1400, rightColDxa - CELL_OUTER_PAD_DXA);
    const chosenPt = hasCustomSize ? customFontSizePt! : 12;
    const textW = estimateTextWidthTwips(cleanLabel, chosenPt, true);
    const needsTwoLines = textW > rectWidthDxa - BOX_INNER_PAD_DXA;
    const { rectHeightEmu, rowHeightDxa } = calcBoxVerticalMetrics(chosenPt, needsTwoLines ? 2 : 1, customHeightMm);
    const effectiveInfoHalfPt = leftColDxa < 6500 ? 24 : 26;
    return {
      mode: needsTwoLines ? 'inline-multiline' : 'inline',
      totalWidthDxa: totalW,
      leftColDxa,
      rightColDxa,
      rowHeightDxa,
      rectWidthDxa,
      rectHeightEmu,
      rectPosHEmu: 108 * TWIP_TO_EMU,
      rectPosVEmu: Math.round((rowHeightDxa * TWIP_TO_EMU - rectHeightEmu) / 2),
      codeFontHalfPt: Math.round(chosenPt * 2),
      infoFontHalfPt: effectiveInfoHalfPt,
      studentInfoText: buildStudentInfoText(leftColDxa, effectiveInfoHalfPt / 2),
      estimatedLines: needsTwoLines ? 2 : 1,
      textAlign,
    };
  }

  // Nếu người dùng tự chọn cỡ chữ -> dùng đúng cỡ chữ đó; ngược lại tự thử 13pt -> 12pt -> 11pt
  const candidates: { codeHalfPt: number; infoHalfPt: number }[] = hasCustomSize
    ? [{ codeHalfPt: Math.round(customFontSizePt! * 2), infoHalfPt: 26 }]
    : [
        { codeHalfPt: 26, infoHalfPt: 26 }, // 13pt
        { codeHalfPt: 24, infoHalfPt: 24 }, // 12pt
        { codeHalfPt: 22, infoHalfPt: 24 }, // 11pt
      ];

  for (const { codeHalfPt, infoHalfPt } of candidates) {
    const fontPt = codeHalfPt / 2;
    const textW = estimateTextWidthTwips(cleanLabel, fontPt, true);
    const neededRight = Math.max(defaultRight, textW + TOTAL_EXTRA_DXA);
    if (neededRight <= maxInlineRight) {
      const rightColDxa = Math.round(neededRight);
      const leftColDxa = totalW - rightColDxa;
      const effectiveInfoHalfPt = leftColDxa < 6500 ? 24 : infoHalfPt;
      const { rectHeightEmu, rowHeightDxa } = calcBoxVerticalMetrics(fontPt, 1, customHeightMm);
      const rectWidthDxa = rightColDxa - CELL_OUTER_PAD_DXA;
      const rectPosHEmu = 108 * TWIP_TO_EMU;
      const rectPosVEmu = Math.round((rowHeightDxa * TWIP_TO_EMU - rectHeightEmu) / 2);
      return {
        mode: 'inline',
        totalWidthDxa: totalW,
        leftColDxa,
        rightColDxa,
        rowHeightDxa,
        rectWidthDxa,
        rectHeightEmu,
        rectPosHEmu,
        rectPosVEmu,
        codeFontHalfPt: codeHalfPt,
        infoFontHalfPt: effectiveInfoHalfPt,
        studentInfoText: buildStudentInfoText(leftColDxa, effectiveInfoHalfPt / 2),
        estimatedLines: 1,
        textAlign,
      };
    }
  }

  // Nếu dài vừa (vừa 2 dòng trong ô rộng maxInlineRight) hoặc người dùng ép cùng hàng
  const fallbackPt = hasCustomSize ? customFontSizePt! : 11;
  const fallbackHalfPt = Math.round(fallbackPt * 2);
  const twoLineMaxTextW = (maxInlineRight - TOTAL_EXTRA_DXA) * 1.85;
  const textWFallback = estimateTextWidthTwips(cleanLabel, fallbackPt, true);
  if (prefLayout === 'inline' || textWFallback <= twoLineMaxTextW) {
    const rightColDxa = maxInlineRight;
    const leftColDxa = totalW - rightColDxa;
    const { rectHeightEmu, rowHeightDxa } = calcBoxVerticalMetrics(fallbackPt, 2, customHeightMm);
    const rectWidthDxa = rightColDxa - CELL_OUTER_PAD_DXA;
    const rectPosHEmu = 108 * TWIP_TO_EMU;
    const rectPosVEmu = Math.round((rowHeightDxa * TWIP_TO_EMU - rectHeightEmu) / 2);
    return {
      mode: 'inline-multiline',
      totalWidthDxa: totalW,
      leftColDxa,
      rightColDxa,
      rowHeightDxa,
      rectWidthDxa,
      rectHeightEmu,
      rectPosHEmu,
      rectPosVEmu,
      codeFontHalfPt: fallbackHalfPt,
      infoFontHalfPt: 24,
      studentInfoText: buildStudentInfoText(leftColDxa, 12),
      estimatedLines: 2,
      textAlign,
    };
  }

  // Fallback: Câu lời siêu dài -> tách thành hàng riêng căn giữa phía dưới dòng Họ tên / SBD
  const stackedRectW = Math.min(totalW - 400, Math.max(4600, textWFallback + BOX_INNER_PAD_DXA));
  const needsTwoLines = textWFallback > stackedRectW - BOX_INNER_PAD_DXA;
  const { rectHeightEmu, rowHeightDxa } = calcBoxVerticalMetrics(fallbackPt, needsTwoLines ? 2 : 1, customHeightMm);
  return {
    mode: 'stacked',
    totalWidthDxa: totalW,
    leftColDxa: totalW,
    rightColDxa: totalW,
    rowHeightDxa,
    rectWidthDxa: Math.round(stackedRectW),
    rectHeightEmu,
    rectPosHEmu: Math.round(((totalW - stackedRectW) / 2) * TWIP_TO_EMU),
    rectPosVEmu: Math.round((rowHeightDxa * TWIP_TO_EMU - rectHeightEmu) / 2),
    codeFontHalfPt: fallbackHalfPt,
    infoFontHalfPt: 26,
    studentInfoText: buildStudentInfoText(totalW - 400, 13),
    estimatedLines: needsTwoLines ? 2 : 1,
    textAlign,
  };
}

function anchorOpen(
  cxEmu: number,
  cyEmu: number,
  posHEmu: number,
  posVEmu: number,
  docPrId: number,
  name: string
): string {
  return `<w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251658240" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>${posHEmu}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${posVEmu}</wp:posOffset></wp:positionV><wp:extent cx="${cxEmu}" cy="${cyEmu}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${docPrId}" name="${name}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${A_NS}"/></wp:cNvGraphicFramePr>`;
}

function lineAnchorRun(cxEmu: number, posHEmu: number, docPrId: number): string {
  return `<w:r>${anchorOpen(cxEmu, 635, posHEmu, LINE_POS_V_EMU, docPrId, `Line ${docPrId}`)}<a:graphic xmlns:a="${A_NS}"><a:graphicData uri="${SHAPE_URI}"><wps:wsp><wps:cNvCnPr><a:cxnSpLocks noChangeShapeType="1"/></wps:cNvCnPr><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxEmu}" cy="635"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="${SHAPE_LINE_W}"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:round/></a:ln></wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
}

function rectAnchorRun(displayLabel: string, layout: InfoRowLayout, docPrId: number): string {
  const text = escapeXml(displayLabel);
  const cxEmu = Math.round(layout.rectWidthDxa * TWIP_TO_EMU);
  const cyEmu = layout.rectHeightEmu;
  const posHEmu = layout.rectPosHEmu;
  const posVEmu = layout.rectPosVEmu;
  const sz = layout.codeFontHalfPt;
  const jcVal = layout.textAlign === 'left' ? 'left' : layout.textAlign === 'right' ? 'right' : 'center';
  // Dùng <a:spAutoFit/> (tự co giãn chiều cao theo chữ nếu Word xuống dòng) + lề trong gọn gàng để KHÔNG BAO GIỜ bị khuất chữ!
  return `<w:r>${anchorOpen(cxEmu, cyEmu, posHEmu, posVEmu, docPrId, 'Rectangle ExamCode')}<a:graphic xmlns:a="${A_NS}"><a:graphicData uri="${SHAPE_URI}"><wps:wsp><wps:cNvSpPr><a:spLocks noChangeArrowheads="1"/></wps:cNvSpPr><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxEmu}" cy="${cyEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="${SHAPE_LINE_W}"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:miter lim="800000"/></a:ln></wps:spPr><wps:txbx><w:txbxContent><w:p><w:pPr><w:spacing w:after="0" w:before="0" w:line="240" w:lineRule="auto"/><w:jc w:val="${jcVal}"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}"/><w:b/><w:bCs/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p></w:txbxContent></wps:txbx><wps:bodyPr rot="0" vert="horz" wrap="square" lIns="68580" tIns="27432" rIns="68580" bIns="27432" anchor="ctr" anchorCtr="0" upright="1"><a:spAutoFit/></wps:bodyPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
}

function findParaWithText(xml: string, text: string): { start: number; end: number; body: string } | null {
  if (!text) return null;
  const needle = escapeRegExp(escapeXml(text));
  const re = new RegExp(`<w:p>(?:(?!</w:p>)[\\s\\S])*?${needle}[\\s\\S]*?</w:p>`);
  const m = re.exec(xml);
  if (!m) return null;
  return { start: m.index, end: m.index + m[0].length, body: m[0] };
}

async function insertHeaderShapes(
  blob: Blob,
  displayLabel: string,
  layout: InfoRowLayout,
  schoolName: string,
  subjectText: string,
  headerLeftDxa: number = HEADER_LEFT_DXA,
  headerRightDxa: number = HEADER_RIGHT_DXA
): Promise<Blob | null> {
  try {
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const docFile = zip.file('word/document.xml');
    if (!docFile) return null;
    let xml = await docFile.async('string');

    const stripBdr = (body: string): string => body.replace(/<w:pBdr>[\s\S]*?<\/w:pBdr>/, '');
    const appendRunToPara = (xmlStr: string, text: string, run: string): string | null => {
      const para = findParaWithText(xmlStr, text);
      if (!para) return null;
      const bodyWithoutEnd = para.body.slice(0, -'</w:p>'.length);
      return xmlStr.slice(0, para.start) + bodyWithoutEnd + run + '</w:p>' + xmlStr.slice(para.end);
    };

    const lineLeftDxa = Math.min(LINE_LEFT_DXA, Math.round(headerLeftDxa * 0.65));
    const lineRightDxa = Math.min(LINE_RIGHT_DXA, Math.round(headerRightDxa * 0.5));

    // 1. Gạch dưới Sở/Trường (nếu có tên trường)
    if (schoolName.trim()) {
      const school = findParaWithText(xml, schoolName);
      if (school) {
        xml = xml.slice(0, school.start) + stripBdr(school.body) + xml.slice(school.end);
        const leftPosH = Math.round((headerLeftDxa - lineLeftDxa) / 2) * TWIP_TO_EMU;
        const afterLeft = appendRunToPara(xml, schoolName, lineAnchorRun(lineLeftDxa * TWIP_TO_EMU, leftPosH, 1001));
        if (afterLeft) xml = afterLeft;
      }
    }

    // 2. Gạch dưới Kỳ thi/Môn (nếu có tên môn)
    if (subjectText.trim()) {
      const subject = findParaWithText(xml, subjectText);
      if (subject) {
        xml = xml.slice(0, subject.start) + stripBdr(subject.body) + xml.slice(subject.end);
        const rightPosH = Math.round((headerRightDxa - lineRightDxa) / 2) * TWIP_TO_EMU;
        const afterRight = appendRunToPara(xml, subjectText, lineAnchorRun(lineRightDxa * TWIP_TO_EMU, rightPosH, 1002));
        if (afterRight) xml = afterRight;
      }
    }

    // 3. Ô Mã đề -> Rectangle anchor tự tính kích thước
    const made = findParaWithText(xml, displayLabel);
    if (!made) return null;
    const rectPara = `<w:p><w:pPr><w:spacing w:after="0" w:before="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>${rectAnchorRun(displayLabel, layout, 1003)}</w:p>`;
    xml = xml.slice(0, made.start) + rectPara + xml.slice(made.end);

    const fullBorder = /<w:tcBorders><w:top w:val="single"[^/]*\/><w:left w:val="single"[^/]*\/><w:bottom w:val="single"[^/]*\/><w:right w:val="single"[^/]*\/><\/w:tcBorders>/;
    if (!fullBorder.test(xml)) return null;
    xml = xml.replace(
      fullBorder,
      '<w:tcBorders><w:top w:val="none" w:color="auto" w:sz="0"/><w:left w:val="none" w:color="auto" w:sz="0"/><w:bottom w:val="single" w:color="auto" w:sz="8" w:space="0"/><w:right w:val="none" w:color="auto" w:sz="0"/></w:tcBorders>'
    );

    zip.file('word/document.xml', xml);
    return await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
  } catch {
    return null;
  }
}

type RunChild = any;

export function parseFormattedText(
  text: string,
  font: string,
  size: number,
  isContextBold: boolean,
  isContextItalic = false
): RunChild[] {
  if (!text) return [];
  const out: RunChild[] = [];
  // Hỗ trợ cả $$...$$ (display math) và $...$ (inline math)
  const parts = text.split(/(\$\$[^$]+\$\$|\$[^$]+\$)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
      const latex = part.slice(2, -2).trim();
      try {
        out.push(new DocxMath({ children: latexToMath(latex) }));
      } catch {
        out.push(new TextRun({ text: latexToPlain(latex), font, size, bold: isContextBold, italics: isContextItalic || undefined }));
      }
      continue;
    }
    if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      const latex = part.slice(1, -1);
      try {
        out.push(new DocxMath({ children: latexToMath(latex) }));
      } catch {
        out.push(new TextRun({ text: latexToPlain(latex), font, size, bold: isContextBold, italics: isContextItalic || undefined }));
      }
      continue;
    }
    // Hỗ trợ **bold**, *italic*, <sup>, <sub>, và các tag nội bộ [[BOLD]], [[U]], [[RED]], [[HL]]
    const tokens = part.split(
      /(\*\*[^*]+\*\*|\*[^*]+\*|<sup>.*?<\/sup>|<sub>.*?<\/sub>|\[\[BOLD\]\][\s\S]*?\[\[\/BOLD\]\]|\[\[U\]\][\s\S]*?\[\[\/U\]\]|\[\[RED\]\][\s\S]*?\[\[\/RED\]\]|\[\[HL\]\][\s\S]*?\[\[\/HL\]\])/g
    );
    for (const tok of tokens) {
      if (!tok) continue;
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        out.push(new TextRun({ text: tok.slice(2, -2), font, size, bold: true, italics: isContextItalic || undefined }));
      } else if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
        out.push(new TextRun({ text: tok.slice(1, -1), font, size, bold: isContextBold, italics: true }));
      } else if (tok.startsWith('<sup>')) {
        out.push(new TextRun({ text: tok.replace(/<\/?sup>/g, ''), font, size, bold: isContextBold, italics: isContextItalic || undefined, superScript: true }));
      } else if (tok.startsWith('<sub>')) {
        out.push(new TextRun({ text: tok.replace(/<\/?sub>/g, ''), font, size, bold: isContextBold, italics: isContextItalic || undefined, subScript: true }));
      } else if (tok.startsWith('[[BOLD]]')) {
        out.push(new TextRun({ text: tok.replace(/\[\[\/?BOLD\]\]/g, ''), font, size, bold: true, italics: isContextItalic || undefined }));
      } else if (tok.startsWith('[[U]]')) {
        out.push(
          new TextRun({
            text: tok.replace(/\[\[\/?U\]\]/g, ''),
            font,
            size,
            bold: isContextBold,
            italics: isContextItalic || undefined,
            underline: { type: UnderlineType.SINGLE },
          })
        );
      } else if (tok.startsWith('[[RED]]')) {
        out.push(new TextRun({ text: tok.replace(/\[\[\/?RED\]\]/g, ''), font, size, bold: isContextBold, italics: isContextItalic || undefined }));
      } else if (tok.startsWith('[[HL]]')) {
        out.push(new TextRun({ text: tok.replace(/\[\[\/?HL\]\]/g, ''), font, size, bold: isContextBold, italics: isContextItalic || undefined }));
      } else {
        out.push(new TextRun({ text: tok, font, size, bold: isContextBold, italics: isContextItalic || undefined }));
      }
    }
  }
  return out;
}

const plainEstimate = (s: string): string =>
  s
    .replace(/\$\$([^$]+)\$\$/g, (_m, l) => latexToPlain(l))
    .replace(/\$([^$]+)\$/g, (_m, l) => latexToPlain(l))
    .replace(/\[\[\/?(?:INSTRUCTION|CITATION|BOLD|U|RED|HL)\]\]/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/<\/?(?:sup|sub)>/g, '')
    .trim();

const pointsSuffix = (v: number | string | null | undefined, fallback: number): string => {
  if (v === null || v === '') return '';
  const val = v === undefined ? fallback : v;
  if (val === '' || val === null) return '';
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(',', '.'));
  if (isNaN(num)) return ` (${val} điểm)`;
  return ` (${num.toFixed(1)} điểm)`;
};

function extractFallbackCitation(text: string): { main: string; citation: string | null } {
  const trimmed = text.trim();
  // 1. Nguồn trích dẫn nằm ngay sau dấu ngoặc kép đóng (kể cả bọc trong *...* hoặc không có khoảng trắng)
  const inlineCite = trimmed.match(
    /([”"]\.?)\s*(\*?\([^()]{5,350}\)\.?\*?|\*?(?:Nguồn|Theo|Trích)\s*[:：]?\s*[^\n]{5,260}\*?)\s*$/i
  );
  if (inlineCite && inlineCite.index !== undefined) {
    const before = (trimmed.slice(0, inlineCite.index) + inlineCite[1]).trim();
    const cite = inlineCite[2].trim();
    if (before.length > 0 && cite.length > 0) {
      return { main: before, citation: cite };
    }
  }

  // 2. Nguồn trích dẫn đứng riêng ở dòng cuối cùng
  const lines = trimmed.split('\n');
  if (lines.length >= 2) {
    const lastRaw = lines[lines.length - 1].trim();
    const lastPlain = lastRaw.replace(/^\*+|\*+$/g, '').trim();
    const isCiteLine =
      /^[(\[]?\s*(Nguồn|Theo|Trích|Sách giáo khoa|SGK|Tư liệu|Lịch sử|Tác giả|Đảng Cộng sản|Hồ Chí Minh|NXB|Văn kiện)/i.test(lastPlain) ||
      (/^\(.{5,350}\)\.?$/.test(lastPlain) && !/^\(\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ|pts?)/i.test(lastPlain));
    if (isCiteLine) {
      return {
        main: lines.slice(0, -1).join('\n').trim(),
        citation: lastRaw,
      };
    }
  }

  return { main: trimmed, citation: null };
}

function renderQuestionContent(
  index: number,
  content: string,
  opts?: { essayPoints?: number; bodySizeHalfPt?: number }
): Paragraph[] {
  const bodySize = opts?.bodySizeHalfPt ?? S12;
  const paras: Paragraph[] = [];
  const citationMatch = content.match(/\[\[CITATION\]\]([\s\S]*?)\[\[\/CITATION\]\]/);
  let citation = citationMatch ? citationMatch[1].trim() : null;
  let main = content.replace(/\[\[CITATION\]\][\s\S]*?\[\[\/CITATION\]\]/, '').trim();
  // Dự phòng: tự tách nguồn trích dẫn dù câu đã nhập trước đó chưa gắn tag [[CITATION]] (áp dụng cho cả 1 đề & mix 2 đề)
  if (!citation) {
    const extracted = extractFallbackCitation(main);
    main = extracted.main;
    citation = extracted.citation;
  }
  const instrMatch = main.match(/\[\[INSTRUCTION\]\]([\s\S]*?)\[\[\/INSTRUCTION\]\]/);
  let instruction: string | null = null;
  let passage = '';
  if (instrMatch) {
    instruction = instrMatch[1].trim();
    passage = main.replace(/\[\[INSTRUCTION\]\][\s\S]*?\[\[\/INSTRUCTION\]\]/, '').trim();
  }
  const hasPts = typeof opts?.essayPoints === 'number' && !isNaN(opts.essayPoints);
  const prefix = hasPts
    ? `Câu ${index}: (${opts!.essayPoints!.toFixed(1)} điểm) `
    : `Câu ${index}: `;

  if (instruction !== null) {
    const lines = instruction.split('\n');
    lines.forEach((line, i) => {
      paras.push(
        new Paragraph({
          spacing: strictSpacing,
          children:
            i === 0
              ? [new TextRun({ text: prefix, font: FONT, bold: true, size: bodySize }), ...parseFormattedText(line, FONT, bodySize, true)]
              : parseFormattedText(line, FONT, bodySize, true),
        })
      );
    });
    if (passage) {
      passage
        .split('\n')
        .filter(l => l.trim())
        .forEach(line => {
          paras.push(
            new Paragraph({
              spacing: strictSpacing,
              children: parseFormattedText(line.trim(), FONT, bodySize, false),
            })
          );
        });
    }
  } else {
    const lines = main.split('\n');
    lines.forEach((line, i) => {
      paras.push(
        new Paragraph({
          spacing: strictSpacing,
          children:
            i === 0
              ? [new TextRun({ text: prefix, font: FONT, bold: true, size: bodySize }), ...parseFormattedText(line, FONT, bodySize, true)]
              : parseFormattedText(line, FONT, bodySize, true),
        })
      );
    });
  }
  if (citation) {
    // Nguồn trích dẫn luôn in nghiêng + căn lề phải chuẩn mẫu đề thi
    paras.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: strictSpacing,
        children: parseFormattedText(citation, FONT, bodySize, false, true),
      })
    );
  }
  return paras;
}

const letterUpper = (idx: number): string => String.fromCharCode(65 + idx);
const letterLower = (idx: number): string => String.fromCharCode(97 + idx);

export const generateVariantDocxBlob = async (
  variant: { code: string; displayLabel?: string; questions: Question[] },
  config: HeaderConfig
): Promise<Blob> => {
  const margins = resolvePageMarginsDxa(config.pageMargins);
  const contentWidthDxa = margins.contentWidthDxa;
  const headerLeftDxa = Math.round(contentWidthDxa * (HEADER_LEFT_DXA / TOTAL_TABLE_DXA));
  const headerRightDxa = contentWidthDxa - headerLeftDxa;

  const bodyPt =
    typeof config.bodyFontSize === 'number' && !isNaN(config.bodyFontSize)
      ? Math.min(18, Math.max(8, config.bodyFontSize))
      : 12;
  const bodySize = Math.round(bodyPt * 2);
  const sectionSize = Math.max(16, bodySize - 1);

  const dynamicTabStops = [
    245,
    Math.round(contentWidthDxa * 0.251),
    Math.round(contentWidthDxa * 0.502),
    Math.round(contentWidthDxa * 0.753),
  ].map(position => ({ type: TabStopType.LEFT, position }));

  const displayLabel = (variant.displayLabel || `Mã đề ${variant.code}`).trim();
  const layout = computeInfoRowLayout(displayLabel, config.codeFontSize, config.codeBoxConfig, contentWidthDxa);

  const officialText = config.officialText ?? 'ĐỀ CHÍNH THỨC';
  const pageNote = config.pageNote;

  const leftParas: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: headerTitleSpacing,
      children: [new TextRun({ text: config.departmentName, font: FONT, size: S11 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: headerTitleSpacing,
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 1, color: 'auto' } },
      children: [new TextRun({ text: config.schoolName, font: FONT, bold: true, size: S11 })],
    }),
  ];
  if (officialText) {
    leftParas.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: strictSpacing,
        children: [new TextRun({ text: officialText, font: FONT, italics: true, size: S12 })],
      })
    );
  }
  if (pageNote) {
    leftParas.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: strictSpacing,
        children: [new TextRun({ text: pageNote, font: FONT, italics: true, size: S12 })],
      })
    );
  }

  const subjectLine = `MÔN: ${config.subject}`;
  const rightParas: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: headerTitleSpacing,
      children: [
        new TextRun({ text: `${config.examName} - NĂM HỌC ${config.year}`, font: FONT, bold: true, size: S12 }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: headerTitleSpacing,
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 1, color: 'auto' } },
      children: [new TextRun({ text: subjectLine, font: FONT, bold: true, size: S12 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: strictSpacing,
      children: [new TextRun({ text: `Thời gian làm bài : ${config.time}`, font: FONT, italics: true, size: S13 })],
    }),
  ];

  const headerTable = new Table({
    width: { size: contentWidthDxa, type: WidthType.DXA },
    columnWidths: [headerLeftDxa, headerRightDxa],
    layout: TableLayoutType.FIXED,
    borders: allNoBorders,
    rows: [
      new TableRow({
        children: [
          new TableCell({ width: { size: headerLeftDxa, type: WidthType.DXA }, borders: allNoBorders, children: leftParas }),
          new TableCell({ width: { size: headerRightDxa, type: WidthType.DXA }, borders: allNoBorders, children: rightParas }),
        ],
      }),
    ],
  });

  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: strictSpacing,
        children: [
          new TextRun({ text: 'Trang ', font: FONT, size: S11 }),
          new SimpleField('PAGE'),
          new TextRun({ text: '/', font: FONT, size: S11 }),
          new SimpleField('NUMPAGES'),
          new TextRun({ text: ` - ${displayLabel}`, font: FONT, size: S11 }),
        ],
      }),
    ],
  });

  const bottomSz8 = { style: BorderStyle.SINGLE, size: 8, space: 0, color: 'auto' };
  const boxSz8 = { style: BorderStyle.SINGLE, size: 8, space: 0, color: 'auto' };
  const codeAlignType =
    layout.textAlign === 'left'
      ? AlignmentType.LEFT
      : layout.textAlign === 'right'
      ? AlignmentType.RIGHT
      : AlignmentType.CENTER;

  // Tự động co giãn cột Họ tên / SBD và khung Mã đề theo kết quả computeInfoRowLayout
  const infoTable =
    layout.mode === 'stacked'
      ? new Table({
          width: { size: contentWidthDxa, type: WidthType.DXA },
          columnWidths: [contentWidthDxa],
          layout: TableLayoutType.FIXED,
          borders: allNoBorders,
          rows: [
            new TableRow({
              height: { value: 420, rule: HeightRule.ATLEAST },
              children: [
                new TableCell({
                  width: { size: contentWidthDxa, type: WidthType.DXA },
                  verticalAlign: VerticalAlignTable.CENTER,
                  borders: allNoBorders,
                  children: [
                    new Paragraph({
                      spacing: strictSpacing,
                      children: [new TextRun({ text: layout.studentInfoText, font: FONT, size: layout.infoFontHalfPt })],
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              height: { value: layout.rowHeightDxa, rule: HeightRule.ATLEAST },
              children: [
                new TableCell({
                  width: { size: contentWidthDxa, type: WidthType.DXA },
                  verticalAlign: VerticalAlignTable.CENTER,
                  borders: { top: boxSz8, left: boxSz8, right: boxSz8, bottom: boxSz8 },
                  children: [
                    new Paragraph({
                      alignment: codeAlignType,
                      spacing: strictSpacing,
                      children: [new TextRun({ text: displayLabel, font: FONT, bold: true, size: layout.codeFontHalfPt })],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      : new Table({
          width: { size: contentWidthDxa, type: WidthType.DXA },
          columnWidths: [layout.leftColDxa, layout.rightColDxa],
          layout: TableLayoutType.FIXED,
          borders: allNoBorders,
          rows: [
            new TableRow({
              height: { value: layout.rowHeightDxa, rule: HeightRule.ATLEAST },
              children: [
                new TableCell({
                  width: { size: layout.leftColDxa, type: WidthType.DXA },
                  verticalAlign: VerticalAlignTable.CENTER,
                  borders: { top: noBorder, left: noBorder, right: noBorder, bottom: bottomSz8 },
                  children: [
                    new Paragraph({
                      spacing: strictSpacing,
                      children: [new TextRun({ text: layout.studentInfoText, font: FONT, size: layout.infoFontHalfPt })],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: layout.rightColDxa, type: WidthType.DXA },
                  verticalAlign: VerticalAlignTable.CENTER,
                  borders: { top: boxSz8, left: boxSz8, right: boxSz8, bottom: boxSz8 },
                  children: [
                    new Paragraph({
                      alignment: codeAlignType,
                      spacing: strictSpacing,
                      children: [new TextRun({ text: displayLabel, font: FONT, bold: true, size: layout.codeFontHalfPt })],
                    }),
                  ],
                }),
              ],
            }),
          ],
        });

  const children: any[] = [headerTable, infoTable];
  const mcq = variant.questions.filter(q => q.questionType === 'MCQ' || !q.questionType);
  const tf = variant.questions.filter(q => q.questionType === 'TF');
  const essay = variant.questions.filter(q => q.questionType === 'ESSAY');
  const sp = config.sectionPoints;
  const widthScale = (contentWidthDxa / TOTAL_TABLE_DXA) * (12 / bodyPt);

  if (mcq.length) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.BOTH,
        spacing: strictSpacing,
        children: [
          new TextRun({
            text: `I/ TRẮC NGHIỆM NHIỀU LỰA CHỌN${pointsSuffix(sp?.mcq, 3.0)}`,
            font: FONT,
            bold: true,
            size: sectionSize,
          }),
        ],
      })
    );
    let idx = 1;
    for (const q of mcq) {
      children.push(...renderQuestionContent(idx++, q.content, { bodySizeHalfPt: bodySize }));
      const answers = q.answers || [];
      if (!answers.length) continue;
      const maxLen = Math.max(...answers.map(a => plainEstimate(a.content).length));
      const perRow = maxLen <= Math.round(16 * widthScale) ? 4 : maxLen <= Math.round(45 * widthScale) ? 2 : 1;
      for (let r = 0; r < answers.length; r += perRow) {
        const slice = answers.slice(r, r + perRow);
        const runs: any[] = [];
        slice.forEach((ans, j) => {
          const globalIdx = r + j;
          runs.push(new TextRun({ text: '\t', font: FONT, size: bodySize }));
          runs.push(new TextRun({ text: `${letterUpper(globalIdx)}. `, font: FONT, bold: true, size: bodySize }));
          runs.push(...parseFormattedText(ans.content, FONT, bodySize, false));
        });
        children.push(new Paragraph({ spacing: strictSpacing, tabStops: dynamicTabStops, children: runs }));
      }
    }
  }

  if (tf.length) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.BOTH,
        spacing: strictSpacing,
        children: [
          new TextRun({
            text: `II/ TRẮC NGHIỆM ĐÚNG SAI${pointsSuffix(sp?.tf, 4.0)}`,
            font: FONT,
            bold: true,
            size: sectionSize,
          }),
          new TextRun({
            text: ' Học sinh điền Đúng hoặc Sai trong mỗi ý a,b,c,d',
            font: FONT,
            italics: true,
            size: sectionSize,
          }),
        ],
      })
    );
    let idx = 1;
    for (const q of tf) {
      children.push(...renderQuestionContent(idx++, q.content, { bodySizeHalfPt: bodySize }));
      (q.answers || []).forEach((ans, j) => {
        children.push(
          new Paragraph({
            spacing: strictSpacing,
            tabStops: [{ type: TabStopType.LEFT, position: 245 }],
            children: [
              new TextRun({ text: '\t', font: FONT, size: bodySize }),
              new TextRun({ text: `${letterLower(j)}. `, font: FONT, size: bodySize }),
              ...parseFormattedText(ans.content, FONT, bodySize, false),
            ],
          })
        );
      });
    }
  }

  if (essay.length) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.BOTH,
        spacing: strictSpacing,
        children: [
          new TextRun({
            text: `III/ TỰ LUẬN${pointsSuffix(sp?.essay, 3.0)}`,
            font: FONT,
            bold: true,
            size: sectionSize,
          }),
        ],
      })
    );
    let idx = 1;
    for (const q of essay) {
      children.push(...renderQuestionContent(idx++, q.content, { essayPoints: q.points, bodySizeHalfPt: bodySize }));
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: strictSpacing,
      children: [new TextRun({ text: '------ HẾT ------', font: FONT, bold: true, italics: true, size: sectionSize })],
    })
  );

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: bodySize } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE_WIDTH_A4_DXA, height: 16840, orientation: PageOrientation.PORTRAIT },
            margin: {
              top: margins.top,
              bottom: margins.bottom,
              left: margins.left,
              right: margins.right,
              header: 288,
              footer: 288,
            },
          },
        },
        footers: { default: footer },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const withShapes = await insertHeaderShapes(
    blob,
    displayLabel,
    layout,
    config.schoolName,
    subjectLine,
    headerLeftDxa,
    headerRightDxa
  );
  return withShapes ?? blob;
};
