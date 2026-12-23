import * as XLSX from 'xlsx';
import { Question } from '../types';

export interface MatrixVariantInput {
  code: string;
  displayLabel?: string;
  variantIndex?: number;
  sourceBank?: number;
  sourceBankName?: string;
  questions: Question[];
}

export const generateAnswerMatrixBlob = (variants: MatrixVariantInput[]): Blob => {
  if (variants.length === 0) return new Blob([]);

  const getMcqs = (v: MatrixVariantInput) => v.questions.filter(q => q.questionType === 'MCQ' || !q.questionType);
  const getTfs = (v: MatrixVariantInput) => v.questions.filter(q => q.questionType === 'TF');
  const getEssays = (v: MatrixVariantInput) => v.questions.filter(q => q.questionType === 'ESSAY');

  const maxMcq = Math.max(0, ...variants.map(v => getMcqs(v).length));
  const maxTf = Math.max(0, ...variants.map(v => getTfs(v).length));

  const colHeaders = variants.map(v => v.displayLabel || `Mã ${v.code}`);
  const header = ['Câu', ...colHeaders];
  const data: any[][] = [header];

  for (let i = 0; i < maxMcq; i++) {
    const row: any[] = [`${i + 1}`];
    variants.forEach(variant => {
      const qs = getMcqs(variant);
      const question = qs[i];
      if (!question) {
        row.push('');
        return;
      }
      const correctIndex = question.answers.findIndex(a => a.isCorrect);
      row.push(correctIndex >= 0 ? String.fromCharCode(65 + correctIndex) : 'X');
    });
    data.push(row);
  }

  for (let i = 0; i < maxTf; i++) {
    const maxAnsCount = Math.max(
      0,
      ...variants.map(v => getTfs(v)[i]?.answers?.length ?? 0)
    );
    for (let j = 0; j < maxAnsCount; j++) {
      const row: any[] = [`${i + 1}${String.fromCharCode(97 + j)}`];
      variants.forEach(variant => {
        const qs = getTfs(variant);
        const question = qs[i];
        const answer = question?.answers?.[j];
        row.push(answer ? (answer.isCorrect ? 'Đ' : 'S') : '');
      });
      data.push(row);
    }
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [
    { wch: 10 },
    ...colHeaders.map(h => ({ wch: Math.max(18, Math.min(42, h.length + 4)) })),
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Ma Trận Đáp Án');

  // Sheet danh sách mã đề (đặc biệt hữu ích cho mã đề lời bài hát & trộn xen kẽ nhiều đề nguồn)
  const uniqueBanks = new Set(variants.map(v => v.sourceBank ?? 1));
  const hasMultipleBanks = uniqueBanks.size > 1;
  const listRows: any[][] = [
    hasMultipleBanks
      ? ['STT', 'Nguồn đề', 'Mã đề hiển thị', 'Tên mã gọn', 'Số câu TN', 'Số câu Đ/S', 'Số câu TL']
      : ['STT', 'Mã đề hiển thị', 'Tên mã gọn', 'Số câu TN', 'Số câu Đ/S', 'Số câu TL'],
  ];
  variants.forEach((v, idx) => {
    const baseRow = [
      v.displayLabel || `Mã đề ${v.code}`,
      v.code,
      getMcqs(v).length,
      getTfs(v).length,
      getEssays(v).length,
    ];
    listRows.push(
      hasMultipleBanks
        ? [idx + 1, v.sourceBankName || `Đề gốc ${v.sourceBank ?? 1}`, ...baseRow]
        : [idx + 1, ...baseRow]
    );
  });
  const listWs = XLSX.utils.aoa_to_sheet(listRows);
  const maxBankNameLen = Math.max(
    14,
    ...variants.map(v => (v.sourceBankName || `Đề gốc ${v.sourceBank ?? 1}`).length + 3)
  );
  listWs['!cols'] = hasMultipleBanks
    ? [
        { wch: 8 },
        { wch: Math.min(30, maxBankNameLen) },
        { wch: Math.max(24, ...colHeaders.map(h => h.length + 4)) },
        { wch: Math.max(18, ...variants.map(v => v.code.length + 4)) },
        { wch: 12 },
        { wch: 12 },
        { wch: 12 },
      ]
    : [
        { wch: 8 },
        { wch: Math.max(24, ...colHeaders.map(h => h.length + 4)) },
        { wch: Math.max(18, ...variants.map(v => v.code.length + 4)) },
        { wch: 12 },
        { wch: 12 },
        { wch: 12 },
      ];
  XLSX.utils.book_append_sheet(wb, listWs, 'Danh Sách Mã Đề');

  // Sheet đáp án tự luận (hỗ trợ cả trường hợp mỗi mã đề bốc câu tự luận khác nhau)
  const allVariantEssays = variants.map(v => ({
    label: v.displayLabel || `Mã ${v.code}`,
    essays: getEssays(v).filter(q => q.answers && q.answers.length && q.answers.some(a => a.content.trim())),
  }));
  const anyEssaysWithAns = allVariantEssays.some(x => x.essays.length > 0);
  if (anyEssaysWithAns) {
    const firstKey = JSON.stringify(allVariantEssays[0].essays.map(q => q.id));
    const allSame = allVariantEssays.every(x => JSON.stringify(x.essays.map(q => q.id)) === firstKey);

    if (allSame) {
      const edata: any[][] = [['Câu', 'Đáp án mẫu / Gợi ý']];
      allVariantEssays[0].essays.forEach((q, i) => {
        edata.push([`${i + 1}`, q.answers.map(a => a.content).join('\n')]);
      });
      const ews = XLSX.utils.aoa_to_sheet(edata);
      ews['!cols'] = [{ wch: 10 }, { wch: 100 }];
      XLSX.utils.book_append_sheet(wb, ews, 'Đáp án tự luận');
    } else {
      const edata: any[][] = [['Mã đề', 'Câu', 'Nội dung câu hỏi', 'Đáp án mẫu / Gợi ý']];
      allVariantEssays.forEach(entry => {
        entry.essays.forEach((q, i) => {
          edata.push([entry.label, `${i + 1}`, q.content.slice(0, 120), q.answers.map(a => a.content).join('\n')]);
        });
      });
      const ews = XLSX.utils.aoa_to_sheet(edata);
      ews['!cols'] = [{ wch: 26 }, { wch: 8 }, { wch: 45 }, { wch: 80 }];
      XLSX.utils.book_append_sheet(wb, ews, 'Đáp án tự luận');
    }
  }

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/octet-stream' });
};
