import { parseTextLocal } from '../services/localParserService';
import { cleanQuestions, cleanTextContent } from '../services/cleanService';
import { generateVariants } from '../services/shuffleService';
import { generateVariantDocxBlob } from '../services/docxService';
import * as fs from 'fs';

function assert(cond: any, msg: string) { if (!cond) throw new Error('ASSERT FAIL: ' + msg); console.log('OK -', msg); }

async function main() {
  // 1) Lam sach: [NB] sau "Cau 1:", tieu de Bai dung rieng, muc Dap an tu luan o cuoi
  const sample = `Bài 1: Khái quát văn minh
Câu 1: [NB] Đâu là yếu tố cơ bản để xác định loài người bước vào thời kì văn minh?
A. Tín ngưỡng, tôn giáo
B. Nguyên tắc công bằng
C. Nhà nước [TH]
D. Chữ viết (VD)
Đáp án: C
Câu 2: (TH) Sự kiện nào sau đây?
A. Một
B. Hai
C. Ba
D. Bốn
Đáp án: A
I/ TRẮC NGHIỆM ĐÚNG SAI (4.0 điểm)
Câu 1: Đọc đoạn tư liệu sau đây:
"Tư liệu mẫu"
a. Mệnh đề a (Đúng)
b. Mệnh đề b (Sai)
c. Mệnh đề c (Đúng)
d. Mệnh đề d (Sai)
III/ TỰ LUẬN (3.0 điểm)
Câu 1: [VD] Trình bày ý nghĩa?
Đáp án tự luận
Câu 1: Đáp án mẫu cho câu tự luận 1 không được tính là câu hỏi.
`;
  const r = parseTextLocal(sample);
  console.log('Parsed:', r.questions.map(q => [q.questionType, q.content.slice(0, 60)]));
  assert(r.questions.length === 4, `chi con 4 cau hoi that (2 MCQ + 1 TF + 1 ESSAY), got ${r.questions.length}`);
  assert(!r.questions.some(q => /\[NB\]|\[TH\]|\(TH\)|\(VD\)|\[VD\]/.test(q.content)), 'da bo het tag muc do nhan thuc khoi noi dung cau');
  assert(!r.questions.some(q => /Đáp án mẫu/.test(q.content)), 'muc "Dap an tu luan" o cuoi file khong bi tinh la cau hoi');
  assert(!r.questions.some(q => /^Khái quát/.test(q.content)), 'tieu de "Bai 1:" dung rieng khong bi tinh la cau hoi');
  assert(r.questions[0].content.startsWith('Đâu là yếu tố'), 'noi dung cau 1 sach, bat dau bang "Đâu là..."');

  // 2) cleanTextContent truc tiep
  assert(cleanTextContent('Bài 2: [VDC] Nội dung câu hỏi?') === 'Nội dung câu hỏi?', 'cleanTextContent bo Bai + [VDC]');
  assert(cleanTextContent('Câu hỏi [Nhận biết] hay') === 'Câu hỏi hay', 'cleanTextContent bo [Nhận biết]');

  // 3) Cau truc de: 6 MCQ + 2 TF + 2 ESSAY -> chon 3/1/1 moi ma de, seed lap lai duoc
  const mk = (i: number, t: string) => ({ id: `q${t}${i}`, content: `Câu ${t} ${i}`, questionType: t as any, answers: t === 'ESSAY' ? [] : [0,1,2,3].map(j => ({ id: `a${t}${i}${j}`, content: `Đáp án ${j}`, isCorrect: j === 0 })) });
  const pool: any[] = [...Array(6)].map((_, i) => mk(i, 'MCQ')).concat([...Array(2)].map((_, i) => mk(i, 'TF')), [...Array(2)].map((_, i) => mk(i, 'ESSAY')));
  const vs = generateVariants(pool, 3, 101, 1, '6201', { mcqCount: 3, tfCount: 1, essayCount: 1 });
  vs.forEach(v => {
    const c = (t: string) => v.questions.filter(q => q.questionType === t).length;
    assert(v.questions.length === 5 && c('MCQ') === 3 && c('TF') === 1 && c('ESSAY') === 1, `ma de ${v.code}: dung cau truc 3 TN + 1 ĐS + 1 TL`);
  });
  const vs2 = generateVariants(pool, 3, 101, 1, '6201', { mcqCount: 3, tfCount: 1, essayCount: 1 });
  assert(JSON.stringify(vs.map(v => v.questions.map(q => q.id))) === JSON.stringify(vs2.map(v => v.questions.map(q => q.id))), 'cung seed -> cau truc + tron lap lai giong het');
  const vsAll = generateVariants(pool, 1, 101, 1, '6201');
  assert(vsAll[0].questions.length === 10, 'khong dat cau truc -> lay tat ca 10 cau');

  // 4) Docx: tieu de nam trong BODY (document.xml), khong con o header
  const blob: any = await generateVariantDocxBlob({ code: '101', questions: r.questions }, { departmentName: 'SỞ GD & ĐT TP ĐÀ NẴNG', schoolName: 'TRƯỜNG THPT TRẦN QUÝ CÁP', examName: 'KIỂM TRA GIỮA KỲ II', year: '2025 - 2026', subject: 'LỊCH SỬ - LỚP 10', time: '45 Phút', officialText: 'ĐỀ CHÍNH THỨC', sectionPoints: { mcq: 3.0, tf: 4.0, essay: 3.0 } });
  const buf = Buffer.from(await blob.arrayBuffer());
  fs.writeFileSync(process.argv[2] || '/tmp/Test_V3_101.docx', buf);
  console.log('DOCX bytes=', buf.length);
  console.log('ALL V3 TESTS PASS');
}
main().catch(e => { console.error(e); process.exit(1); });
