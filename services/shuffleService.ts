import { Question, ExamStructure, ExamVariant, ShuffleOptions } from '../types';

export const DEFAULT_SHUFFLE_OPTIONS: ShuffleOptions = {
  shuffleMcq: true,
  shuffleTf: true,
  shuffleEssay: false,
};

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffleArray<T>(array: T[], rng: () => number): T[] {
  const newArray = [...array];
  for (let i = newArray.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
  }
  return newArray;
}

const pickCount = <T,>(arr: T[], count?: number | null): T[] => {
  if (count === undefined || count === null || !(count > 0) || count >= arr.length) return arr;
  return arr.slice(0, Math.floor(count));
};

export const generateVariant = (
  questions: Question[],
  rng: () => number = Math.random,
  structure?: ExamStructure,
  shuffleOptions?: Partial<ShuffleOptions>
): Question[] => {
  const opts: ShuffleOptions = {
    ...DEFAULT_SHUFFLE_OPTIONS,
    ...shuffleOptions,
  };

  const mcqQuestions = questions.filter(q => q.questionType !== 'TF' && q.questionType !== 'ESSAY');
  const tfQuestions = questions.filter(q => q.questionType === 'TF');
  const essayQuestions = questions.filter(q => q.questionType === 'ESSAY');

  // Phần I: Trắc nghiệm nhiều lựa chọn
  const orderedMcqs = opts.shuffleMcq ? shuffleArray(mcqQuestions, rng) : [...mcqQuestions];
  const selectedMcqs = pickCount(orderedMcqs, structure?.mcqCount);
  const processedMcqs = selectedMcqs.map(q => ({
    ...q,
    answers: !opts.shuffleMcq || q.keepOrder ? [...q.answers] : shuffleArray(q.answers, rng),
  }));

  // Phần II: Trắc nghiệm Đúng/Sai
  const orderedTfs = opts.shuffleTf ? shuffleArray(tfQuestions, rng) : [...tfQuestions];
  const selectedTfs = pickCount(orderedTfs, structure?.tfCount);
  const processedTfs = selectedTfs.map(q => ({
    ...q,
    answers: !opts.shuffleTf || q.keepOrder ? [...q.answers] : shuffleArray(q.answers, rng),
  }));

  // Phần III: Tự luận
  const needEssayPick =
    structure?.essayCount != null &&
    structure.essayCount > 0 &&
    structure.essayCount < essayQuestions.length;
  // Khi không truyền shuffleEssay rõ ràng và đang bốc tập con tự luận -> giữ tương thích cũ (trộn để bốc)
  const shouldShuffleEssay =
    shuffleOptions?.shuffleEssay !== undefined
      ? opts.shuffleEssay
      : needEssayPick;
  const orderedEssays = shouldShuffleEssay ? shuffleArray(essayQuestions, rng) : [...essayQuestions];
  const selectedEssays = pickCount(orderedEssays, structure?.essayCount);

  return [...processedMcqs, ...processedTfs, ...selectedEssays];
};

export interface CustomCodeDescriptor {
  code: string;
  displayLabel: string;
}

export const generateVariants = (
  questions: Question[],
  count: number,
  startCode: number,
  step: number,
  seed?: number | string,
  structure?: ExamStructure,
  customCodes?: CustomCodeDescriptor[],
  shuffleOptions?: Partial<ShuffleOptions>
): ExamVariant[] => {
  const safeCount = Math.max(1, Math.floor(count || 1));
  const safeStep = Math.max(1, Math.floor(step || 1));
  const baseSeed =
    seed === undefined || seed === ''
      ? null
      : typeof seed === 'number'
      ? seed
      : seedFromString(String(seed));

  return Array.from({ length: safeCount }).map((_, idx) => {
    const custom = customCodes?.[idx];
    const currentCode = custom ? custom.code : String(startCode + idx * safeStep);
    const displayLabel = custom ? custom.displayLabel : `Mã đề ${currentCode}`;
    const rng = baseSeed === null ? Math.random : mulberry32(baseSeed + idx * 1000003);
    return {
      code: currentCode,
      displayLabel,
      variantIndex: idx + 1,
      sourceBank: 1 as const,
      questions: generateVariant(questions, rng, structure, shuffleOptions),
    };
  });
};

export interface BankPoolInput {
  name?: string;
  questions: Question[];
}

/**
 * Trộn xen kẽ từ N bộ đề gốc độc lập (Đề 1 <- bank[0], Đề 2 <- bank[1], Đề 3 <- bank[2], ..., lặp vòng tròn)
 * trong khi mã đề (đặc biệt là lời bài hát) vẫn nối tiếp liên tục 1 -> 2 -> 3 -> 4...
 */
export const generateMultiBankVariants = (
  banks: BankPoolInput[],
  count: number,
  startCode: number,
  step: number,
  seed?: number | string,
  structure?: ExamStructure,
  customCodes?: CustomCodeDescriptor[],
  shuffleOptions?: Partial<ShuffleOptions>
): ExamVariant[] => {
  const activeBanks = banks
    .map((b, i) => ({
      bankNum: i + 1,
      name: b.name || `Đề gốc ${i + 1}`,
      questions: b.questions || [],
    }))
    .filter(b => b.questions.length > 0);

  if (activeBanks.length === 0) return [];
  if (activeBanks.length === 1) {
    return generateVariants(
      activeBanks[0].questions,
      count,
      startCode,
      step,
      seed,
      structure,
      customCodes,
      shuffleOptions
    ).map(v => ({
      ...v,
      sourceBank: activeBanks[0].bankNum,
      sourceBankName: activeBanks[0].name,
    }));
  }

  const safeCount = Math.max(1, Math.floor(count || 1));
  const safeStep = Math.max(1, Math.floor(step || 1));
  const baseSeed =
    seed === undefined || seed === ''
      ? null
      : typeof seed === 'number'
      ? seed
      : seedFromString(String(seed));

  return Array.from({ length: safeCount }).map((_, idx) => {
    const bank = activeBanks[idx % activeBanks.length];
    const custom = customCodes?.[idx];
    const currentCode = custom ? custom.code : String(startCode + idx * safeStep);
    const displayLabel = custom ? custom.displayLabel : `Mã đề ${currentCode}`;
    const rng = baseSeed === null ? Math.random : mulberry32(baseSeed + idx * 1000003);
    return {
      code: currentCode,
      displayLabel,
      variantIndex: idx + 1,
      sourceBank: bank.bankNum,
      sourceBankName: bank.name,
      questions: generateVariant(bank.questions, rng, structure, shuffleOptions),
    };
  });
};

/** Giữ tương thích ngược cho 2 bộ đề gốc */
export const generateInterleavedVariants = (
  bank1: Question[],
  bank2: Question[],
  count: number,
  startCode: number,
  step: number,
  seed?: number | string,
  structure?: ExamStructure,
  customCodes?: CustomCodeDescriptor[],
  shuffleOptions?: Partial<ShuffleOptions>
): ExamVariant[] =>
  generateMultiBankVariants(
    [
      { name: 'Đề gốc 1', questions: bank1 },
      { name: 'Đề gốc 2', questions: bank2 },
    ],
    count,
    startCode,
    step,
    seed,
    structure,
    customCodes,
    shuffleOptions
  );
