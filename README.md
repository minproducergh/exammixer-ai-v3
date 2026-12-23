<div align="center">

# ⚡ EXAMMIXER AI v3

### Trộn đề như một nghệ sĩ — Xuất Word chuẩn từng milimét

[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind](https://img.shields.io/badge/Tailwind-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Google Gemini](https://img.shields.io/badge/Gemini-AI-4285F4?style=for-the-badge&logo=google&logoColor=white)](https://deepmind.google/technologies/gemini/)

**Biến một đề gốc thành hàng chục mã đề khác nhau trong vài giây — không cần server, không cần tài khoản, không cần API Key cho luồng xử lý chính.**

</div>

---

## 🚀 Vì sao ExamMixer AI v3?

| 🔥 Khả năng | 💎 Giá trị |
|---|---|
| **Local-first, 100% trên trình duyệt** | Không backend, không upload đề lên server. Nhập Word, xử lý văn bản và trộn đề hoạt động hoàn toàn cục bộ, không cần API Key. |
| **Trộn đề thông minh** | Đảo thứ tự câu hỏi và đáp án, xáo trộn mệnh đề Đúng/Sai, trộn cả phần tự luận — mỗi mã đề là một phiên bản thực sự khác biệt. |
| **Mã đề "lời bài hát"** | Không chỉ là số 101, 102… Bạn có thể dùng chính lời bài hát làm mã đề, chia theo dòng, chia đều hoặc tự động, tự viết hoa và chỉnh tay từng mã. |
| **Xuất Word & Excel chuẩn thi thật** | Xuất hàng loạt `.docx` chuẩn layout (header Sở/Trường, thời gian, điểm từng phần, khung mã đề auto-fit) kèm bảng đáp án `Bang_Dap_An.xlsx`. |
| **AI là trợ thủ, không phải điều kiện** | AI chỉ thức dậy khi bạn cần: đọc đề từ ảnh, soát lỗi câu hỏi hoặc chuẩn hóa đề. Phần còn lại chạy mượt bằng thuật toán local. |
| **Hỗ trợ công thức Toán học** | Đọc công thức OMML từ Word, chuyển LaTeX → hiển thị KaTeX sắc nét và xuất lại đúng chuẩn trong file DOCX. |

---

## 🧩 Bộ tính năng "full combo"

### 📥 Nhập & làm sạch đề
- Dán văn bản trực tiếp hoặc kéo thả **nhiều file `.docx`** cùng lúc — mỗi file có thể là một đề gốc riêng.
- Import đề từ **ảnh** bằng AI (Gemini) hoặc mở file **JSON** đã lưu.
- Tự nhận diện đáp án đúng được **tô đỏ** trong Word.
- Hỗ trợ cú pháp nhập nhanh: `#` cho câu hỏi, `$` cho đáp án, `*` cho đáp án đúng.
- Tùy chọn làm sạch:
  - Bỏ tiêu đề `Bài 1:`, `Chương…`
  - Bỏ mục "Đáp án tự luận" / hướng dẫn chấm cuối file
  - Bỏ tag mức độ nhận thức `[NB]`, `[TH]`, `[VD]`, `[VDC]`…
  - Lọc emoji, ký tự ẩn, ký tự trang trí và lỗi font PDF

### 🧠 Phân tích & quản lý câu hỏi
- Hỗ trợ đủ 3 phần: **Trắc nghiệm nhiều lựa chọn**, **Đúng/Sai**, **Tự luận**.
- Bộ parse local mạnh mẽ, không cần mạng; AI chỉ dùng khi bạn chọn.
- Xem trước, biên tập, kiểm tra lỗi và **review câu hỏi bằng AI**.
- Quản lý nhiều **đề gốc**, thêm nối tiếp, thay thế hoặc tạo mới; sao lưu/khôi phục toàn bộ bằng JSON.

### 🔀 Trộn đề & xuất file
- Tạo tới **60 mã đề** từ một hoặc nhiều đề gốc.
- Trộn linh hoạt từng phần:
  - Phần I: đảo câu hỏi & đáp án A/B/C/D
  - Phần II: đảo câu hỏi & mệnh đề a/b/c/d
  - Phần III: đảo thứ tự câu tự luận
- **Seed trộn** cố định để tái tạo đúng kết quả.
- Chế độ **chỉ căn chỉnh form**: giữ nguyên nội dung gốc, chỉ chuẩn hóa layout và mã đề.
- Chế độ mã đề:
  - Số tuần tự: `101`, `102`, `103`…
  - Lyrics code: tự động / theo dòng / chia đều, có tiền tố, viết hoa đầu câu, chỉnh tay từng mã.
- Tùy biến header & layout:
  - Sở/Phòng GD, tên trường, thời gian làm bài, dòng "ĐỀ CHÍNH THỨC"
  - Điểm từng phần, cỡ chữ, lề trang
  - Khung mã đề với bề rộng, chiều cao, tự co giãn (`AutoFit`)
- Xuất **ZIP** gồm đầy đủ file `.docx` cho từng mã đề + **bảng đáp án Excel** `Bang_Dap_An.xlsx`.

### 🧹 Standardize Studio
- Kéo thả **nhiều file Word** để chuẩn hóa hàng loạt về cùng một template.
- Tùy chỉnh khung mã đề, tiền tố, bước nhảy, header, cỡ chữ…
- Chế độ **Chuẩn hóa độc lập** — xử lý gọn từng file, xuất ZIP chỉ với một cú click.

---

## ⚡ Quy trình 3 bước

```mermaid
flowchart LR
    A["📥 1. Nhập & biên tập<br/>Text • DOCX • Ảnh • JSON"] --> B["🔀 2. Trộn đề & xuất file<br/>Word + Excel + ZIP"]
    B --> C["🧹 3. Chuẩn hóa đề<br/>Hàng loạt • Đồng bộ layout"]
    style A fill:#ede9fe,stroke:#7c3aed,color:#1e1b4b
    style B fill:#dbeafe,stroke:#2563eb,color:#0f172a
    style C fill:#dcfce7,stroke:#16a34a,color:#052e16
```

1. **Nhập & biên tập** — Dán đề, thả file Word hoặc chụp ảnh đề; làm sạch và kiểm tra câu hỏi.
2. **Trộn đề & xuất file** — Chọn số mã đề, kiểu mã, cấu hình header và xuất ZIP Word + Excel.
3. **Chuẩn hóa đề** — Đưa các đề lẻ về cùng một chuẩn trình bày chuyên nghiệp.

---

## 🛠️ Cài đặt & chạy

**Yêu cầu:** Node.js 18+ (khuyến nghị Node.js 20+)

```bash
# 1. Clone repo
git clone git@github.com-minproducergh:minproducergh/exammixer-ai-v3.git
cd exammixer-ai-v3

# 2. Cài dependencies
npm install

# 3. Tạo file .env.local (nếu muốn dùng tính năng AI)
#    GEMINI_API_KEY=your_gemini_api_key

# 4. Chạy dev server
npm run dev
```

Mở trình duyệt tại địa chỉ Vite hiển thị (mặc định `http://localhost:5173`).

### 🏗️ Build production

```bash
npm run build
npm run preview
```

> 💡 **Không có API Key vẫn dùng được ngay:** nhập Word, nhập văn bản, làm sạch câu hỏi, trộn đề và xuất file hoạt động 100% cục bộ. API Key chỉ cần khi nhận diện đề từ ảnh, AI review câu hỏi hoặc AI chuẩn hóa. Bạn có thể nhập key trong **Cài đặt** — key được lưu cục bộ trên trình duyệt của bạn.

---

## 🧰 Công nghệ sử dụng

| Thành phần | Công nghệ |
|---|---|
| **Frontend** | React 19, TypeScript 5.8, Vite 6, Tailwind CSS |
| **AI** | Google Gemini (`@google/genai`) |
| **Xử lý tài liệu** | `docx`, `mammoth`, `jszip`, `file-saver`, `xlsx` |
| **Toán học** | OMML → LaTeX, KaTeX, `react-markdown`, `remark-math`, `rehype-katex` |
| **UI/UX** | Lucide React, thiết kế responsive, hỗ trợ dark mode |

---

## 📁 Cấu trúc thư mục

```text
exammixer-ai-v3/
├─ components/               # Giao diện các studio & preview
│  ├─ InputSection.tsx       # Nhập đề: văn bản, Word, ảnh, JSON
│  ├─ PreviewSection.tsx     # Xem trước & quản lý câu hỏi
│  ├─ MixExportStudio.tsx    # Trộn đề & xuất Word/Excel
│  ├─ StandardizeStudio.tsx  # Chuẩn hóa đề hàng loạt
│  ├─ SettingsModal.tsx      # Cấu hình AI & tùy chọn
│  └─ ...
├─ services/                 # Lõi xử lý
│  ├─ docxReaderService.ts   # Đọc DOCX, nhận diện màu đáp án
│  ├─ localParserService.ts  # Parser đề local không cần AI
│  ├─ geminiService.ts       # AI parse ảnh, review, standardize
│  ├─ shuffleService.ts      # Trộn đề theo seed & nhiều nguồn
│  ├─ lyricsCodeService.ts   # Sinh mã đề từ lời bài hát
│  ├─ docxService.ts         # Sinh file Word chuẩn layout
│  ├─ excelService.ts        # Xuất bảng đáp án Excel
│  ├─ exportService.ts       # Đóng gói ZIP xuất hàng loạt
│  ├─ ommlService.ts         # Chuyển công thức OMML → LaTeX
│  └─ ...
├─ test/                     # Script kiểm tra parser & xuất đề
├─ App.tsx                   # Điều phối luồng ứng dụng
├─ types.ts                  # Kiểu dữ liệu đề thi
└─ ...
```

---

## 🎯 Dành cho ai?

- **Giáo viên & tổ bộ môn** cần tạo nhanh nhiều mã đề từ một đề gốc, mỗi mã đề thực sự khác biệt.
- **Trung tâm luyện thi** muốn chuẩn hóa hàng trăm file Word về cùng một format chuyên nghiệp.
- **Người ra đề** muốn kiểm soát mã đề độc đáo, header, thang điểm và bảng đáp án chỉ trong vài click.

---

## ⚠️ Lưu ý bảo mật

- `.env.local` và mọi file `*.local` đã được `.gitignore` — **không bao giờ commit API Key**.
- API Key nhập trong ứng dụng chỉ lưu trên trình duyệt của bạn.
- File đề được xử lý cục bộ; dữ liệu chỉ rời máy khi bạn chủ động gọi tính năng AI.

---

<div align="center">

### ⚡ ExamMixer AI v3 — Ra đề chuẩn. Trộn đề chất. Xuất file đỉnh.

Made with ❤️ và một chút bá khí bởi **minproducergh**

</div>
