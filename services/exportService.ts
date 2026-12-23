import JSZip from 'jszip';
import saveAs from 'file-saver';
import { Question, ExamStructure, ExamCodeMode, LyricsCodeConfig, ExamVariant, ShuffleOptions } from '../types';
import {
  generateVariants,
  generateMultiBankVariants,
  BankPoolInput,
  CustomCodeDescriptor,
} from './shuffleService';
import { generateVariantDocxBlob, HeaderConfig } from './docxService';
import { generateAnswerMatrixBlob } from './excelService';
import { validateQuestions } from './validationService';
import { generateLyricsCodes } from './lyricsCodeService';

export const safeFileName = (s: string, fallback = 'De_Kiem_Tra'): string =>
  s
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90) || fallback;

export interface ExportExamConfig {
  variantCount: number;
  startCode: number;
  step: number;
  baseTitle: string;
  headerConfig: HeaderConfig;
  seed?: number | string;
  structure?: ExamStructure;
  shuffleOptions?: ShuffleOptions;
  codeMode?: ExamCodeMode;
  lyricsConfig?: LyricsCodeConfig;
  /** Danh sách nhiều bộ đề gốc (1, 2, 3, ... đề căn cứ) dùng cho trộn xen kẽ */
  sourceBanks?: BankPoolInput[];
  /** Tương thích ngược cho 2 đề gốc */
  secondaryQuestions?: Question[];
  interleaveBanks?: boolean;
  onProgress?: (current: number, total: number, label: string) => void;
}

export const buildCustomCodes = (config: {
  variantCount: number;
  codeMode?: ExamCodeMode;
  lyricsConfig?: LyricsCodeConfig;
}): CustomCodeDescriptor[] | undefined => {
  if (config.codeMode !== 'lyrics' || !config.lyricsConfig) return undefined;
  const plan = generateLyricsCodes(config.variantCount, config.lyricsConfig);
  return plan.items.map(it => ({
    code: it.rawCode,
    displayLabel: it.displayLabel,
  }));
};

export const exportSingleVariantDocx = async (
  variant: ExamVariant,
  headerConfig: HeaderConfig,
  baseTitle = 'De_Kiem_Tra'
) => {
  const blob = await generateVariantDocxBlob(variant, headerConfig);
  const base = safeFileName(baseTitle);
  const codeSlug = safeFileName(variant.code, `De_${variant.variantIndex}`);
  saveAs(blob, `${base}_${codeSlug}.docx`);
};

export const processAndDownloadZip = async (questions: Question[], config: ExportExamConfig) => {
  const warnings = validateQuestions(questions);
  if (warnings.length) console.warn('Validation warnings:', warnings);

  const zip = new JSZip();
  const base = safeFileName(config.baseTitle);
  const folder = zip.folder(`${base}_Output`);
  if (!folder) throw new Error('Không thể tạo thư mục nén ZIP');

  const seed = config.seed ?? config.headerConfig?.seed;
  const customCodes = buildCustomCodes(config);
  const resolvedBanks: BankPoolInput[] =
    config.sourceBanks && config.sourceBanks.length > 0
      ? config.sourceBanks
      : [
          { name: 'Đề gốc 1', questions },
          ...(config.secondaryQuestions && config.secondaryQuestions.length > 0
            ? [{ name: 'Đề gốc 2', questions: config.secondaryQuestions }]
            : []),
        ];
  const nonEmptyBanks = resolvedBanks.filter(b => b.questions.length > 0);
  const useInterleave = Boolean(config.interleaveBanks && nonEmptyBanks.length > 1);
  const variants = useInterleave
    ? generateMultiBankVariants(
        nonEmptyBanks,
        config.variantCount,
        config.startCode,
        config.step,
        seed,
        config.structure,
        customCodes,
        config.shuffleOptions
      )
    : generateVariants(
        nonEmptyBanks[0]?.questions ?? questions,
        config.variantCount,
        config.startCode,
        config.step,
        seed,
        config.structure,
        customCodes,
        config.shuffleOptions
      );

  try {
    folder.file('Bang_Dap_An.xlsx', generateAnswerMatrixBlob(variants));
  } catch (e) {
    console.error(e);
  }

  const errors: string[] = [];
  const usedFileNames = new Set<string>();
  const isLyrics = config.codeMode === 'lyrics';
  const padWidth = String(variants.length).length;

  for (let i = 0; i < variants.length; i++) {
    const variant = variants[i];
    config.onProgress?.(i + 1, variants.length, variant.displayLabel);
    try {
      const blob = await generateVariantDocxBlob(variant, config.headerConfig);
      const codePart = safeFileName(variant.code, `De_${i + 1}`);
      let candidate = isLyrics
        ? `${String(i + 1).padStart(Math.max(2, padWidth), '0')}_${base}_${codePart}`
        : `${base}_Ma_De_${codePart}`;

      // Bảo đảm không bao giờ ghi đè file trùng tên (case-insensitive cho Windows/macOS)
      let unique = candidate;
      let dup = 2;
      while (usedFileNames.has(unique.toLowerCase())) {
        unique = `${candidate}_${dup++}`;
      }
      usedFileNames.add(unique.toLowerCase());

      folder.file(`${unique}.docx`, blob);
    } catch (e: any) {
      errors.push(`${variant.displayLabel}: ${e?.message || String(e)}`);
    }
  }

  if (errors.length) {
    folder.file('_LOI.txt', `Các mã đề lỗi:\n${errors.join('\n')}\n`);
  }

  const zipContent = await zip.generateAsync({ type: 'blob' });
  saveAs(zipContent, `${base}.zip`);
  return { errors, variants };
};

export interface StandardizedExamItem {
  code: string;
  displayLabel: string;
  sourceName: string;
  questions: Question[];
}

/**
 * Chuẩn hóa hàng loạt nhiều đề độc lập (1 đề nhập vào -> 1 file Word chuẩn form),
 * KHÔNG trộn lẫn giữa các đề và KHÔNG xáo trộn thứ tự câu hỏi hay đáp án.
 */
export const exportStandardizedBatchZip = async (
  items: StandardizedExamItem[],
  config: {
    baseTitle: string;
    headerConfig: HeaderConfig;
    onProgress?: (current: number, total: number, label: string) => void;
  }
) => {
  const nonEmpty = items.filter(it => it.questions.length > 0);
  if (nonEmpty.length === 0) throw new Error('Chưa có đề nào có câu hỏi để chuẩn hóa.');

  const zip = new JSZip();
  const base = safeFileName(config.baseTitle, 'De_Chuan_Hoa');
  const folder = zip.folder(`${base}_ChuanHoa`);
  if (!folder) throw new Error('Không thể tạo thư mục nén ZIP');

  // Giữ nguyên 100% thứ tự câu hỏi và đáp án gốc của từng đề độc lập
  const variants: ExamVariant[] = nonEmpty.map((it, idx) => ({
    code: it.code,
    displayLabel: it.displayLabel,
    variantIndex: idx + 1,
    sourceBank: idx + 1,
    sourceBankName: it.sourceName,
    questions: it.questions.map(q => ({ ...q, answers: [...q.answers] })),
  }));

  try {
    folder.file('Bang_Dap_An.xlsx', generateAnswerMatrixBlob(variants));
  } catch (e) {
    console.error(e);
  }

  const errors: string[] = [];
  const usedFileNames = new Set<string>();
  const padWidth = Math.max(2, String(variants.length).length);

  for (let i = 0; i < variants.length; i++) {
    const variant = variants[i];
    config.onProgress?.(i + 1, variants.length, variant.displayLabel);
    try {
      const blob = await generateVariantDocxBlob(variant, config.headerConfig);
      const slug = safeFileName(variant.code || nonEmpty[i].sourceName, `De_${i + 1}`);
      const candidate = `${String(i + 1).padStart(padWidth, '0')}_${base}_${slug}`;
      let unique = candidate;
      let dup = 2;
      while (usedFileNames.has(unique.toLowerCase())) {
        unique = `${candidate}_${dup++}`;
      }
      usedFileNames.add(unique.toLowerCase());
      folder.file(`${unique}.docx`, blob);
    } catch (e: any) {
      errors.push(`${variant.displayLabel}: ${e?.message || String(e)}`);
    }
  }

  if (errors.length) {
    folder.file('_LOI.txt', `Các đề lỗi khi chuẩn hóa:\n${errors.join('\n')}\n`);
  }

  const zipContent = await zip.generateAsync({ type: 'blob' });
  saveAs(zipContent, `${base}_ChuanHoa.zip`);
  return { errors, variants };
};
