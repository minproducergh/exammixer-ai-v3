import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { generateLyricsCodes, DEFAULT_LYRICS_CONFIG } from '../services/lyricsCodeService';
import { computeInfoRowLayout, generateVariantDocxBlob, HeaderConfig } from '../services/docxService';
import { generateVariants, generateInterleavedVariants, generateMultiBankVariants } from '../services/shuffleService';
import { generateAnswerMatrixBlob } from '../services/excelService';
import { parseTextLocal } from '../services/localParserService';
import { stripInvalidExamChars, cleanTextContent } from '../services/cleanService';
import { Question } from '../types';

function assert(cond: any, msg: string) {
  if (!cond) throw new Error('ASSERT FAIL: ' + msg);
  console.log('OK -', msg);
}

const sampleHeader: HeaderConfig = {
  departmentName: 'SỞ GD & ĐT TP ĐÀ NẴNG',
  schoolName: 'TRƯỜNG THPT TRẦN QUÝ CÁP',
  examName: 'KIỂM TRA GIỮA KỲ II',
  year: '2025 - 2026',
  subject: 'TOÁN - LỚP 10',
  time: '45 Phút',
  officialText: 'ĐỀ CHÍNH THỨC',
  sectionPoints: { mcq: 3.0, tf: 4.0, essay: 3.0 },
};

const sampleQuestions: Question[] = [
  {
    id: 'q1',
    content: 'Giải phương trình $$x^2 - 4 = 0$$ có nghiệm là:',
    questionType: 'MCQ',
    answers: [
      { id: 'a1', content: '$x = 2$', isCorrect: false },
      { id: 'a2', content: '$x = -2$', isCorrect: false },
      { id: 'a3', content: '$x = \\pm 2$', isCorrect: true },
      { id: 'a4', content: 'Vô nghiệm', isCorrect: false },
    ],
  },
  {
    id: 'q2',
    content: '[[INSTRUCTION]]Đọc đoạn tư liệu sau:[[/INSTRUCTION]] "Một ông sao sáng..." [[CITATION]](SGK Mẫu)[[/CITATION]]',
    questionType: 'TF',
    answers: [
      { id: 'b1', content: 'Mệnh đề a', isCorrect: true },
      { id: 'b2', content: 'Mệnh đề b', isCorrect: false },
      { id: 'b3', content: 'Mệnh đề c', isCorrect: true },
      { id: 'b4', content: 'Mệnh đề d', isCorrect: false },
    ],
  },
  {
    id: 'q3',
    content: 'Trình bày cảm nhận của em?',
    questionType: 'ESSAY',
    points: 3,
    answers: [{ id: 'e1', content: 'Gợi ý chấm bài mẫu', isCorrect: true }],
  },
];

async function main() {
  // 1. User's exact example
  const plan1 = generateLyricsCodes(2, {
    ...DEFAULT_LYRICS_CONFIG,
    lyrics: 'Một ông sao sáng\nHai ông sáng sao',
    prefix: 'Đề:',
  });
  assert(plan1.items.length === 2, 'Tạo đúng 2 mã đề từ 2 dòng lời');
  assert(plan1.items[0].displayLabel === 'Đề: Một ông sao sáng', `Đề 1 đúng mẫu: ${plan1.items[0].displayLabel}`);
  assert(plan1.items[1].displayLabel === 'Đề: Hai ông sáng sao', `Đề 2 đúng mẫu: ${plan1.items[1].displayLabel}`);

  // 2. Single-line lyrics split into 4 codes
  const plan2 = generateLyricsCodes(4, {
    ...DEFAULT_LYRICS_CONFIG,
    lyrics: '[Verse 1]\nMột ông sao sáng, hai ông sáng sao, ba ông sao sáng, bốn ông sáng sao (x2)',
    prefix: 'Đề:',
  });
  assert(plan2.items.length === 4, 'Tách 1 dòng dấu phẩy thành 4 mã đề');
  assert(plan2.items[1].displayLabel === 'Đề: Hai ông sáng sao', `Tự viết hoa chữ đầu: ${plan2.items[1].displayLabel}`);
  assert(!plan2.items[3].displayLabel.includes('x2'), 'Đã bỏ (x2) khỏi lời bài hát');

  // 3. Duplicate chorus disambiguation
  const planDup = generateLyricsCodes(3, {
    ...DEFAULT_LYRICS_CONFIG,
    lyrics: 'Một ông sao sáng\nMột ông sao sáng\nHai ông sáng sao',
    prefix: 'Đề:',
  });
  const uniqueLabels = new Set(planDup.items.map(i => i.displayLabel));
  assert(uniqueLabels.size === 3, 'Mã đề trùng điệp khúc được tự động phân biệt thành duy nhất');

  // 4. Adaptive info row layout calculations
  const layoutNum = computeInfoRowLayout('Mã đề 101');
  assert(layoutNum.mode === 'inline' && layoutNum.rightColDxa === 2088 && layoutNum.leftColDxa === 8352, 'Mã số giữ nguyên tỉ lệ chuẩn gốc 8352/2088');

  const layoutLyric = computeInfoRowLayout('Đề: Một ông sao sáng');
  assert(layoutLyric.mode === 'inline' && layoutLyric.rightColDxa > 2088 && layoutLyric.leftColDxa + layoutLyric.rightColDxa === 10440, `Mã lời bài hát tự mở rộng khung (${layoutLyric.rightColDxa} twips)`);

  const layoutLong = computeInfoRowLayout('Đề: Một con vịt xòe ra hai cái cánh dài thiệt là dài luôn nha bạn ơi');
  assert(layoutLong.mode === 'inline-multiline' && layoutLong.estimatedLines === 2, `Mã dài tự ngắt 2 dòng gọn gàng (${layoutLong.mode})`);

  const layoutUltra = computeInfoRowLayout('Đề: Đây là một đoạn lời bài hát siêu siêu dài vượt quá khả năng chứa của hai dòng trong khung bên phải nên cần tách riêng một hàng');
  assert(layoutUltra.mode === 'stacked', `Mã siêu dài tự tách thành hàng riêng (${layoutUltra.mode})`);

  // 5. Generate real DOCX with lyrics code and inspect XML inside zip
  const variants = generateVariants(
    sampleQuestions,
    2,
    101,
    1,
    'lyrics-test',
    undefined,
    plan1.items.map(i => ({ code: i.rawCode, displayLabel: i.displayLabel }))
  );
  const docxBlob = await generateVariantDocxBlob(variants[0], sampleHeader);
  const docxZip = await JSZip.loadAsync(await docxBlob.arrayBuffer());
  const docXml = await docxZip.file('word/document.xml')!.async('string');
  assert(docXml.includes('Đề: Một ông sao sáng'), 'word/document.xml chứa nhãn "Đề: Một ông sao sáng"');
  assert(docXml.includes('wps:txbx') && docXml.includes('w:txbxContent'), 'Khung Rectangle shape đã được chèn vào word/document.xml');
  const cxMatch = docXml.match(/Rectangle ExamCode[\s\S]*?<a:ext cx="(\d+)"/);
  assert(cxMatch && Number(cxMatch[1]) > 1872 * 635, `Khung mã đề lời bài hát đã được mở rộng hơn chuẩn cũ (${cxMatch?.[1]} EMU)`);
  assert(docXml.includes('<m:oMath>'), 'Công thức $$...$$ đã được chuyển sang OMML <m:oMath>');
  assert(!docXml.includes('$$x^2'), 'Không còn dấu $$ thừa trong file Word');

  const footerFiles = Object.keys(docxZip.files).filter(f => /^word\/footer\d*\.xml$/.test(f));
  assert(footerFiles.length > 0, 'Có file footer trong .docx');
  const footerXml = await docxZip.file(footerFiles[0])!.async('string');
  assert(footerXml.includes('Đề: Một ông sao sáng'), 'Chân trang Word hiển thị đúng "Đề: Một ông sao sáng"');

  // 6. Generate Excel answer matrix and read back
  const xlsxBlob = generateAnswerMatrixBlob(variants);
  const wb = XLSX.read(await xlsxBlob.arrayBuffer(), { type: 'array' });
  assert(wb.SheetNames.includes('Ma Trận Đáp Án'), 'Excel có sheet Ma Trận Đáp Án');
  assert(wb.SheetNames.includes('Danh Sách Mã Đề'), 'Excel có sheet Danh Sách Mã Đề');
  const matrixRows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets['Ma Trận Đáp Án'], { header: 1 });
  assert(matrixRows[0][1] === 'Đề: Một ông sao sáng', `Cột Excel 1 đúng: ${matrixRows[0][1]}`);
  assert(matrixRows[0][2] === 'Đề: Hai ông sáng sao', `Cột Excel 2 đúng: ${matrixRows[0][2]}`);

  // 7. Parser bugfixes: LaTeX at line start & lowercase (nb) tags
  const trickyText = `Câu 1: (nb) Tìm nghiệm phương trình:
$x^2 - 4 = 0$
A. 2
B. -2
C. 2 và -2
D. Vô nghiệm
Đáp án: C`;
  const parsed = parseTextLocal(trickyText);
  assert(parsed.questions.length === 1, 'Phân tích đúng câu hỏi có công thức LaTeX ở đầu dòng');
  assert(parsed.questions[0].content.includes('$x^2 - 4 = 0$'), 'Giữ nguyên công thức LaTeX đầu dòng (không hiểu nhầm cú pháp $)');
  assert(!parsed.questions[0].content.toLowerCase().includes('(nb)'), 'Đã xóa tag (nb) chữ thường');

  // 8. Step = 0 safety guard
  const numVariants = generateVariants(sampleQuestions, 3, 101, 0, '42');
  assert(numVariants.map(v => v.code).join(',') === '101,102,103', 'step=0 tự động bảo vệ thành step=1 (không trùng mã)');

  // 9. Custom code font size slider (16pt & 9.5pt)
  const layoutBig = computeInfoRowLayout('Đề: Một ông sao sáng', 16);
  assert(layoutBig.codeFontHalfPt === 32 && layoutBig.rectHeightEmu > 304800, `Cỡ chữ mã đề 16pt tự tăng chiều cao khung (${layoutBig.rectHeightEmu} EMU)`);
  const layoutSmall = computeInfoRowLayout('Đề: Một ông sao sáng', 9.5);
  assert(layoutSmall.codeFontHalfPt === 19 && layoutSmall.rightColDxa < layoutLyric.rightColDxa, `Cỡ chữ mã đề 9.5pt tự thu gọn bề rộng ô (${layoutSmall.rightColDxa} twips)`);
  const customDocx = await generateVariantDocxBlob(variants[0], {
    ...sampleHeader,
    bodyFontSize: 14,
    pageMargins: { top: 20, bottom: 20, left: 30, right: 15 },
    codeFontSize: 16,
    codeBoxConfig: { widthPercent: 45, heightMm: 16, textAlign: 'left', layoutMode: 'inline' },
  });
  const customZip = await JSZip.loadAsync(await customDocx.arrayBuffer());
  const customXml = await customZip.file('word/document.xml')!.async('string');
  assert(customXml.includes('w:sz w:val="32"'), 'File Word xuất đúng cỡ chữ mã đề tùy chỉnh 16pt (sz=32)');
  assert(customXml.includes('w:sz w:val="28"'), 'File Word xuất đúng cỡ chữ nội dung đề tùy chỉnh 14pt (sz=28)');
  assert(
    customXml.includes('w:top="1134"') && customXml.includes('w:left="1701"') && customXml.includes('w:right="850"'),
    'File Word xuất đúng lề/padding 4 hướng 20/20/30/15mm (1134/1134/1701/850 twips)'
  );
  assert(customXml.includes('<a:spAutoFit/>'), 'Khung Word bật <a:spAutoFit/> để không bao giờ bị khuất chữ');
  assert(customXml.includes('<w:jc w:val="left"/>'), 'Khung Word áp dụng đúng căn lề trái tùy chỉnh');

  // Case từ ảnh chụp người dùng: "Đề: Về người mẹ Việt Nam Anh Hùng"
  const layoutUserCase = computeInfoRowLayout('Đề: Về người mẹ Việt Nam Anh Hùng');
  assert(
    layoutUserCase.codeFontHalfPt <= 24 || layoutUserCase.estimatedLines === 2,
    `Mẫu "Đề: Về người mẹ Việt Nam Anh Hùng" không bị ép 1 dòng chật (${layoutUserCase.mode}, ${layoutUserCase.codeFontHalfPt / 2}pt, ${layoutUserCase.rectHeightEmu} EMU)`
  );

  // 10. Invalid exam character filtering
  const dirtyText = '🔥 Câu hỏi ★ \u200B\uFEFF\uE001 kiểm tra Ａ１？ Giá trị $x^2 + \\alpha \\le 5$ với 30°C ± 1 → đúng ____ ... ~~~~ ✅';
  const cleanedStr = cleanTextContent(dirtyText);
  assert(!/[🔥★✅\u200B\uFEFF\uE001~]/.test(cleanedStr), `Đã lọc sạch emoji, ký tự ẩn, lỗi font PDF và ký tự trang trí: "${cleanedStr}"`);
  assert(cleanedStr.includes('A1?'), 'Đã chuẩn hóa ký tự fullwidth Ａ１？ -> A1?');
  assert(cleanedStr.includes('$x^2 + \\alpha \\le 5$'), 'Giữ nguyên toàn vẹn công thức LaTeX');
  assert(cleanedStr.includes('30°C ± 1 → đúng ____ ...'), 'Giữ nguyên ký hiệu khoa học/toán học, chỗ trống ____ và dấu ...');

  // 11. No-shuffle (form-only) mode & optional "ĐỀ CHÍNH THỨC"
  const multiPool: Question[] = [
    ...sampleQuestions,
    {
      id: 'q4',
      content: 'Câu hỏi trắc nghiệm số 2?',
      questionType: 'MCQ',
      answers: [
        { id: 'c1', content: 'Đáp án 1', isCorrect: true },
        { id: 'c2', content: 'Đáp án 2', isCorrect: false },
        { id: 'c3', content: 'Đáp án 3', isCorrect: false },
        { id: 'c4', content: 'Đáp án 4', isCorrect: false },
      ],
    },
  ];
  const noShuffleVariants = generateVariants(
    multiPool,
    2,
    101,
    1,
    '999',
    undefined,
    undefined,
    { shuffleMcq: false, shuffleTf: false, shuffleEssay: false }
  );
  assert(
    noShuffleVariants[0].questions.map(q => q.id).join(',') === 'q1,q4,q2,q3',
    'Chế độ không trộn giữ nguyên thứ tự câu hỏi gốc'
  );
  assert(
    noShuffleVariants[0].questions[0].answers.map(a => a.id).join(',') === 'a1,a2,a3,a4' &&
      noShuffleVariants[0].questions[2].answers.map(a => a.id).join(',') === 'b1,b2,b3,b4',
    'Chế độ không trộn giữ nguyên thứ tự đáp án gốc ở cả TN và Đ/S'
  );

  const noOfficialDocx = await generateVariantDocxBlob(noShuffleVariants[0], {
    ...sampleHeader,
    officialText: '',
  });
  const noOfficialZip = await JSZip.loadAsync(await noOfficialDocx.arrayBuffer());
  const noOfficialXml = await noOfficialZip.file('word/document.xml')!.async('string');
  assert(!noOfficialXml.includes('ĐỀ CHÍNH THỨC'), 'Tắt "ĐỀ CHÍNH THỨC" đã ẩn hoàn toàn dòng này trong file Word');

  // 12. Regression: Đoạn trích có chứa a., b., c. bên trong dấu ngoặc kép “...” không bị nhầm thành đáp án TF
  const quoteWithAbcText = `II/ TRẮC NGHIỆM ĐÚNG SAI
Câu 2: Đọc đoạn tư liệu sau đây:
“Vậy nhiệm vụ cơ bản của cách mạng Việt Nam là gì? là:
a. Đánh đuổi bọn đế quốc xâm lược, làm cho Việt Nam hoàn toàn thống nhất và độc lập (phản đế);
b. Xoá bỏ những di tích phong kiến và nửa phong kiến, làm cho người cày có ruộng, phát triển chế độ dân chủ nhân dân (phản phong kiến);
c. Gây dựng cơ sở cho chủ nghĩa xã hội”. (Đảng Cộng sản Việt Nam, Văn kiện Đảng toàn tập, tập 12, NXB Chính trị quốc gia, 2001, tr.75; SGK Lịch sử 12, tr.40)
a) Đoạn trích nêu ba nhiệm vụ cơ bản của cách mạng Việt Nam. (Đúng)
b) Nhiệm vụ “phản đế” nhằm xoá bỏ di tích phong kiến và làm cho người cày có ruộng. (Sai)
c) Việc nêu nhiệm vụ gây dựng cơ sở cho chủ nghĩa xã hội cho thấy cách mạng dân tộc dân chủ nhân dân hướng tới chủ nghĩa xã hội. (Đúng)
d) Việc Quốc hội thông qua Luật Cải cách ruộng đất và quyết định tiến hành ở vùng tự do là biện pháp thực hiện nhiệm vụ phản phong kiến nêu trong đoạn trích. (Đúng)`;
  const quoteParsed = parseTextLocal(quoteWithAbcText);
  assert(quoteParsed.questions.length === 1 && quoteParsed.questions[0].questionType === 'TF', 'Nhận đúng 1 câu Đúng/Sai có đoạn trích chứa a. b. c.');
  assert(quoteParsed.questions[0].content.includes('a. Đánh đuổi bọn đế quốc xâm lược'), 'Giữ nguyên mục a. b. c. trong đoạn trích ở phần đề bài');
  assert(quoteParsed.questions[0].answers.length === 4, 'Tách đủ đúng 4 mệnh đề a) b) c) d) bên ngoài đoạn trích');
  assert(
    quoteParsed.questions[0].answers[0].content.startsWith('Đoạn trích nêu ba nhiệm vụ cơ bản'),
    `Mệnh đề a đúng là đáp án thật: "${quoteParsed.questions[0].answers[0].content}"`
  );
  assert(
    quoteParsed.questions[0].content.includes('[[CITATION]](Đảng Cộng sản Việt Nam'),
    'Tách đúng nguồn trích dẫn nằm cùng dòng sau dấu ngoặc kép đóng thành [[CITATION]]'
  );
  const citeDocx = await generateVariantDocxBlob({ code: '101', questions: quoteParsed.questions }, sampleHeader);
  const citeZip = await JSZip.loadAsync(await citeDocx.arrayBuffer());
  const citeXml = await citeZip.file('word/document.xml')!.async('string');
  const citeParaMatch = citeXml.match(/<w:p>(?:(?!<\/w:p>)[\s\S])*?Đảng Cộng sản Việt Nam[\s\S]*?<\/w:p>/);
  assert(
    citeParaMatch && citeParaMatch[0].includes('<w:jc w:val="right"/>') && citeParaMatch[0].includes('<w:i/>'),
    'Nguồn trích dẫn trong Word luôn được in nghiêng (<w:i/>) và căn lề phải (<w:jc w:val="right"/>)'
  );

  // 13. Dual-bank interleaving with continuous lyrics (2 bạn cùng bàn khác đề gốc, lời bài hát liên tục)
  const bank1: Question[] = [
    {
      id: 'b1-q1',
      content: 'Câu hỏi thuộc Đề gốc 1?',
      questionType: 'MCQ',
      answers: [
        { id: 'b1a1', content: 'A1', isCorrect: true },
        { id: 'b1a2', content: 'B1', isCorrect: false },
        { id: 'b1a3', content: 'C1', isCorrect: false },
        { id: 'b1a4', content: 'D1', isCorrect: false },
      ],
    },
  ];
  const bank2: Question[] = [
    {
      id: 'b2-q1',
      content: 'Câu hỏi thuộc Đề gốc 2?',
      questionType: 'MCQ',
      answers: [
        { id: 'b2a1', content: 'A2', isCorrect: false },
        { id: 'b2a2', content: 'B2', isCorrect: true },
        { id: 'b2a3', content: 'C2', isCorrect: false },
        { id: 'b2a4', content: 'D2', isCorrect: false },
      ],
    },
  ];
  const dualLyricsPlan = generateLyricsCodes(4, {
    ...DEFAULT_LYRICS_CONFIG,
    lyrics:
      'Mọi người kể những câu chuyện xưa\nĐã trở thành huyền thoại\nVề một vùng đất nắng gió\nNơi tuổi thơ tôi lớn lên',
    prefix: 'Đề:',
    maxChars: 40,
  });
  const dualVariants = generateInterleavedVariants(
    bank1,
    bank2,
    4,
    101,
    1,
    'dual-seed',
    undefined,
    dualLyricsPlan.items.map(i => ({ code: i.rawCode, displayLabel: i.displayLabel }))
  );
  assert(
    dualVariants.map(v => v.sourceBank).join(',') === '1,2,1,2',
    'Trộn xen kẽ đúng thứ tự nguồn đề: 1, 2, 1, 2'
  );
  assert(
    dualVariants[0].questions[0].id === 'b1-q1' &&
      dualVariants[1].questions[0].id === 'b2-q1' &&
      dualVariants[2].questions[0].id === 'b1-q1' &&
      dualVariants[3].questions[0].id === 'b2-q1',
    'Đề 1 & 3 lấy từ Đề gốc 1, Đề 2 & 4 lấy từ Đề gốc 2'
  );
  assert(
    dualVariants[0].displayLabel === 'Đề: Mọi người kể những câu chuyện xưa' &&
      dualVariants[1].displayLabel === 'Đề: Đã trở thành huyền thoại',
    'Lời bài hát chạy liên tục giữa Đề 1 và Đề 2 cho 2 bạn cùng bàn'
  );
  const dualXlsx = generateAnswerMatrixBlob(dualVariants);
  const dualWb = XLSX.read(await dualXlsx.arrayBuffer(), { type: 'array' });
  const listSheet = XLSX.utils.sheet_to_json<any[]>(dualWb.Sheets['Danh Sách Mã Đề'], { header: 1 });
  assert(
    listSheet[0][1] === 'Nguồn đề' && listSheet[1][1] === 'Đề gốc 1' && listSheet[2][1] === 'Đề gốc 2',
    'Sheet Danh Sách Mã Đề trong Excel ghi rõ cột Nguồn đề (Đề gốc 1 / Đề gốc 2)'
  );

  // 14. Citation bọc trong *...* hoặc đứng dòng cuối chưa có tag [[CITATION]] vẫn in nghiêng & căn phải trong Word (cả mix 2 đề)
  const italicInlineQ: Question = {
    id: 'cite-star',
    content: '[[INSTRUCTION]]Đọc đoạn tư liệu sau:[[/INSTRUCTION]] “Đoạn trích mẫu”. *(Đảng Cộng sản Việt Nam, Văn kiện, tr.40)*',
    questionType: 'TF',
    answers: [
      { id: 'cs1', content: 'Ý a', isCorrect: true },
      { id: 'cs2', content: 'Ý b', isCorrect: false },
    ],
  };
  const starCiteDocx = await generateVariantDocxBlob({ code: '102', questions: [italicInlineQ] }, sampleHeader);
  const starCiteZip = await JSZip.loadAsync(await starCiteDocx.arrayBuffer());
  const starCiteXml = await starCiteZip.file('word/document.xml')!.async('string');
  const starPara = starCiteXml.match(/<w:p>(?:(?!<\/w:p>)[\s\S])*?Đảng Cộng sản Việt Nam[\s\S]*?<\/w:p>/);
  assert(
    starPara && starPara[0].includes('<w:jc w:val="right"/>') && starPara[0].includes('<w:i/>'),
    'Nguồn trích dẫn bọc trong *...* ngay sau ngoặc kép đóng cũng được tách xuống dòng, in nghiêng và căn lề phải'
  );

  // 15. Multi-bank interleaving với 3 bộ đề gốc (1 -> 2 -> 3 -> 1 -> 2 -> 3)
  const bank3: Question[] = [
    {
      id: 'b3-q1',
      content: 'Câu hỏi thuộc Đề gốc 3?',
      questionType: 'MCQ',
      answers: [
        { id: 'b3a1', content: 'A3', isCorrect: false },
        { id: 'b3a2', content: 'B3', isCorrect: false },
        { id: 'b3a3', content: 'C3', isCorrect: true },
        { id: 'b3a4', content: 'D3', isCorrect: false },
      ],
    },
  ];
  const triLyrics = generateLyricsCodes(6, {
    ...DEFAULT_LYRICS_CONFIG,
    lyrics: 'Một ông sao sáng\nHai ông sáng sao\nBa ông sao sáng\nBốn ông sáng sao\nNăm ông sao sáng\nSáu ông sáng sao',
    prefix: 'Đề:',
  });
  const triVariants = generateMultiBankVariants(
    [
      { name: 'De_A', questions: bank1 },
      { name: 'De_B', questions: bank2 },
      { name: 'De_C', questions: bank3 },
    ],
    6,
    101,
    1,
    'tri-seed',
    undefined,
    triLyrics.items.map(i => ({ code: i.rawCode, displayLabel: i.displayLabel }))
  );
  assert(
    triVariants.map(v => v.sourceBank).join(',') === '1,2,3,1,2,3',
    'Trộn xen kẽ 3 đề gốc đúng vòng tròn: 1, 2, 3, 1, 2, 3'
  );
  assert(
    triVariants.map(v => v.sourceBankName).join(',') === 'De_A,De_B,De_C,De_A,De_B,De_C',
    'Giữ đúng tên từng bộ đề gốc (De_A, De_B, De_C)'
  );
  const triXlsx = generateAnswerMatrixBlob(triVariants);
  const triWb = XLSX.read(await triXlsx.arrayBuffer(), { type: 'array' });
  const triList = XLSX.utils.sheet_to_json<any[]>(triWb.Sheets['Danh Sách Mã Đề'], { header: 1 });
  assert(
    triList[1][1] === 'De_A' && triList[2][1] === 'De_B' && triList[3][1] === 'De_C',
    'Sheet Danh Sách Mã Đề trong Excel hiển thị đúng tên 3 đề gốc De_A, De_B, De_C'
  );

  console.log('\nALL LYRICS & BUGFIX TESTS PASSED!');
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
