import { Question } from '../types';
export interface ValidationWarning { questionIndex: number; questionId?: string; message: string; }
export const validateQuestions = (questions: Question[]): ValidationWarning[] => {
  const out: ValidationWarning[] = [];
  questions.forEach((q, i) => {
    const idx = i + 1;
    if (!q.content || !q.content.trim()) out.push({ questionIndex: idx, questionId: q.id, message: `Câu ${idx}: nội dung rỗng.` });
    const type = q.questionType || 'MCQ';
    if (type === 'MCQ') {
      if (!q.answers || q.answers.length !== 4) out.push({ questionIndex: idx, questionId: q.id, message: `Câu ${idx} (MCQ): có ${q.answers?.length ?? 0} đáp án, thường là 4.` });
      const correct = (q.answers || []).filter(a => a.isCorrect).length;
      if (correct === 0) out.push({ questionIndex: idx, questionId: q.id, message: `Câu ${idx} (MCQ): chưa có đáp án đúng.` });
      if (correct > 1) out.push({ questionIndex: idx, questionId: q.id, message: `Câu ${idx} (MCQ): có ${correct} đáp án đúng, cần đúng 1.` });
      (q.answers || []).forEach((a, j) => { if (!a.content.trim()) out.push({ questionIndex: idx, questionId: q.id, message: `Câu ${idx}: đáp án ${String.fromCharCode(65+j)} rỗng.` }); });
    } else if (type === 'TF') {
      if (!q.answers || q.answers.length !== 4) out.push({ questionIndex: idx, questionId: q.id, message: `Câu ${idx} (Đúng/Sai): có ${q.answers?.length ?? 0} mệnh đề, thường là 4.` });
      if ((q.answers || []).length && !(q.answers || []).some(a => a.isCorrect)) out.push({ questionIndex: idx, questionId: q.id, message: `Câu ${idx} (Đúng/Sai): chưa có mệnh đề nào Đúng — kiểm tra lại nếu đề gốc cũng vậy.` });
    } else if (type === 'ESSAY') {
      // essay: content required only
    }
  });
  return out;
};
export default validateQuestions;
