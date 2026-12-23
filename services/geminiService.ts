import { GoogleGenAI, Type } from "@google/genai";
import OpenAI from "openai";
import { Question, ReviewResult } from "../types";

const safeStorageGet = (key: string): string => {
  try {
    return typeof localStorage !== 'undefined' ? (localStorage.getItem(key) || '') : '';
  } catch {
    return '';
  }
};

const getGeminiKey = () =>
  safeStorageGet('GEMINI_API_KEY') ||
  (typeof process !== 'undefined' ? (process.env?.GEMINI_API_KEY || process.env?.API_KEY || '') : '') ||
  (import.meta as any).env?.VITE_GEMINI_API_KEY ||
  '';

const getOpenAIKey = () =>
  safeStorageGet('OPENAI_API_KEY') ||
  (import.meta as any).env?.VITE_OPENAI_API_KEY ||
  '';

const getProvider = () => safeStorageGet('AI_PROVIDER') || 'gemini';
const getGeminiModel = (fallback = 'gemini-2.5-flash') => safeStorageGet('GEMINI_MODEL') || fallback;
const getOpenAIModel = (fallback = 'gpt-4o') => safeStorageGet('OPENAI_MODEL') || fallback;

const getAIClient = () => {
  const provider = getProvider();
  if (provider === 'openai') {
    const key = getOpenAIKey();
    if (!key) throw new Error("Thiếu OpenAI API Key. Vui lòng nhập trong Cài đặt API.");
    return { provider: 'openai' as const, client: new OpenAI({ apiKey: key, dangerouslyAllowBrowser: true }) };
  } else {
    const key = getGeminiKey();
    if (!key) throw new Error("Thiếu Gemini API Key. Vui lòng nhập trong Cài đặt API.");
    return { provider: 'gemini' as const, client: new GoogleGenAI({ apiKey: key }) };
  }
};

export const parseTextExamAI = async (text: string): Promise<Question[]> => {
  const { provider, client } = getAIClient();

  const systemInstruction = `
    You are an expert exam parser specialized in converting raw text from Word documents into structured JSON.
    
    ### Input Format Indicators
    - **[[RED]]...[[/RED]]**: Indicates text that was colored RED. In MCQ, this is the correct answer. In True/False questions, this usually indicates the statement is TRUE.
    - **[[BOLD]]...[[/BOLD]]**: Indicates text that was bold in the source.
    - **$**: Typically marks the start of an answer choice/proposition.
    
    ### Question Types Detection
    1. **Multiple Choice (MCQ)**: Standard format. Select 1 correct answer out of 4 (A, B, C, D).
    2. **True/False (TF)**: The question asks to evaluate 4 statements (a, b, c, d). Each statement is independently True or False.
    3. **Essay (ESSAY)**: A question that requires a written response, without multiple choice options.

    ### Formatting Rules (Apply to ALL types):
    
    1. **Clean Content**: 
       - **REMOVE** any "Câu X:", "Question X:", "Bài X:" prefix from the content. The system generates the numbering automatically.
       - **IGNORE** and **REMOVE** irrelevant titles, headers, footers, lesson titles, or irrelevant notes (e.g., "ĐỀ THI THỬ", "Trang 1/4", "Mã đề 101", "Bài 1: ...", "Chương 2: ...").
       - Preserve LaTeX math equations.
    
    2. **Emphasis Handling**: 
       - Since the final exam output renders questions in **BOLD**, any specific word inside the question text that needs emphasis (e.g., "không", "sai", "NOT", "incorrect") OR was originally marked with \`[[BOLD]]\` inside the text should be converted to Markdown italics \`*word*\`. 
       - *Example*: "Chọn phát biểu [[BOLD]]sai[[/BOLD]]" -> "Chọn phát biểu *sai*"
    
    3. **Reading Passages / Source Material**:
       - If a question starts with an instruction to read a passage (e.g., "Đọc đoạn tư liệu sau:", "Dựa vào thông tin:"), wrap that instruction in \`[[INSTRUCTION]]...[[/INSTRUCTION]]\`.
       - The actual passage content MUST be enclosed in double quotes \`"..."\`.
    
    4. **Citations**: 
       - If there is a source/citation at the end (e.g., "Nguồn: ...", "Theo ..."), wrap the ENTIRE citation line in \`[[CITATION]]...[[/CITATION]]\`.
       - Inside the citation tag, wrap Author Names, Work Titles, or Publishers in \`*...*\` to mark them for italics. Keep page numbers/years as normal text.
    
    *Example Output Content string:* 
    "[[INSTRUCTION]]Đọc đoạn tư liệu sau:[[/INSTRUCTION]] "Cuộc cách mạng công nghiệp lần thứ 4..." [[CITATION]]Theo *Sách Giáo Khoa Lịch Sử 10*, NXB *Giáo Dục*[[/CITATION]]"

    ### Your Task
    1. **Identify Questions**: Separate individual questions. Ignore irrelevant text.
    2. **Classify Type**: Determine if it is 'MCQ', 'TF', or 'ESSAY'.
    3. **Extract Answers**: 
       - Parse the content. 
       - For **MCQ**: Identify the SINGLE correct answer.
       - For **TF**: Identify the truth value of EACH statement.
       - For **ESSAY**: If an answer or rubric is provided, include it as a single item in the answers array with \`isCorrect: true\`. Otherwise, return an empty array.
    4. **Clean Content**: Apply the formatting tags described above.

    ### Output Format
    Return a strictly valid JSON object with a 'questions' array containing the parsed questions.
  `;

  let jsonText = "";

  if (provider === 'openai') {
    const openai = client as OpenAI;
    const response = await openai.chat.completions.create({
      model: getOpenAIModel("gpt-4o"),
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: `Parse this exam text into a structured JSON format. \n\nRAW INPUT:\n${text}` }
      ],
      response_format: { type: "json_object" }
    });
    const resContent = response.choices[0].message.content;
    if (!resContent) throw new Error("No data received from OpenAI");
    try {
      const parsed = JSON.parse(resContent);
      jsonText = JSON.stringify(parsed.questions || parsed);
    } catch (e) {
      jsonText = resContent;
    }
  } else {
    const genAI = client as GoogleGenAI;
    const response = await genAI.models.generateContent({
      model: getGeminiModel('gemini-2.5-flash'),
      contents: {
        parts: [{ text: `Parse this exam text into a structured JSON format. \n\nRAW INPUT:\n${text}` }]
      },
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              content: { type: Type.STRING, description: "The question text with formatting tags." },
              questionType: { type: Type.STRING, enum: ["MCQ", "TF", "ESSAY"], description: "Type of question" },
              answers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    content: { type: Type.STRING, description: "Answer content." },
                    isCorrect: { type: Type.BOOLEAN, description: "MCQ: Is this the choice? TF: Is this statement True?" }
                  },
                  required: ["content", "isCorrect"]
                }
              }
            },
            required: ["content", "answers", "questionType"]
          }
        }
      }
    });
    jsonText = response.text || "";
  }

  if (!jsonText) throw new Error("No data received from AI");

  try {
    const rawData = JSON.parse(jsonText);
    const questionsArray = Array.isArray(rawData) ? rawData : (rawData.questions || []);
    return questionsArray.map((q: any, qIdx: number) => ({
      id: `q-${Date.now()}-${qIdx}`,
      content: q.content,
      questionType: q.questionType || 'MCQ',
      answers: (q.answers || []).map((a: any, aIdx: number) => ({
        id: `a-${Date.now()}-${qIdx}-${aIdx}`,
        content: a.content,
        isCorrect: a.isCorrect
      }))
    }));
  } catch (e) {
    console.error("Failed to parse JSON", e);
    throw new Error("Failed to parse AI response");
  }
};

export const parseImageExamAI = async (base64Image: string, mimeType: string): Promise<Question[]> => {
  const { provider, client } = getAIClient();

  const systemInstruction = `
    You are an expert exam parser specialized in converting images of exams into structured JSON.
    
    ### Input Format Indicators
    - Look for questions and their corresponding answers (A, B, C, D or True/False statements).
    - Identify the correct answer if it's marked (e.g., circled, ticked, highlighted, or colored).
    
    ### Question Types Detection
    1. **Multiple Choice (MCQ)**: Standard format. Select 1 correct answer out of 4 (A, B, C, D).
    2. **True/False (TF)**: The question asks to evaluate 4 statements (a, b, c, d). Each statement is independently True or False.
    3. **Essay (ESSAY)**: A question that requires a written response, without multiple choice options.

    ### Formatting Rules (Apply to ALL types):
    
    1. **Clean Content**: 
       - **REMOVE** any "Câu X:", "Question X:", "Bài X:" prefix from the content. The system generates the numbering automatically.
       - **IGNORE** and **REMOVE** irrelevant titles, headers, footers, lesson titles, or irrelevant notes.
       - Preserve LaTeX math equations. Use $...$ for inline math and $$...$$ for block math.
    
    2. **Emphasis Handling**: 
       - Convert any bold text or emphasized text to Markdown italics \`*word*\`.
    
    3. **Reading Passages / Source Material**:
       - If a question starts with an instruction to read a passage, wrap that instruction in \`[[INSTRUCTION]]...[[/INSTRUCTION]]\`.
       - The actual passage content MUST be enclosed in double quotes \`"..."\`.

    ### Your Task
    1. **Identify Questions**: Extract individual questions from the image. Ignore irrelevant text.
    2. **Classify Type**: Determine if it is 'MCQ', 'TF', or 'ESSAY'.
    3. **Extract Answers**: 
       - Parse the content. 
       - For **MCQ**: Identify the SINGLE correct answer if marked. If not marked, set isCorrect to false for all.
       - For **TF**: Identify the truth value of EACH statement if marked. If not marked, set isCorrect to false.
       - For **ESSAY**: If an answer or rubric is provided, include it as a single item in the answers array with \`isCorrect: true\`. Otherwise, return an empty array.
    4. **Clean Content**: Apply the formatting tags described above.

    ### Output Format
    Return a strictly valid JSON object with a 'questions' array containing the parsed questions.
  `;

  let jsonText = "";

  if (provider === 'openai') {
    const openai = client as OpenAI;
    const response = await openai.chat.completions.create({
      model: getOpenAIModel("gpt-4o"),
      messages: [
        { role: "system", content: systemInstruction },
        { 
          role: "user", 
          content: [
            { type: "text", text: "Parse this exam image into a structured JSON format." },
            { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Image}` } }
          ]
        }
      ],
      response_format: { type: "json_object" }
    });
    const resContent = response.choices[0].message.content;
    if (!resContent) throw new Error("No data received from OpenAI");
    try {
      const parsed = JSON.parse(resContent);
      jsonText = JSON.stringify(parsed.questions || parsed);
    } catch (e) {
      jsonText = resContent;
    }
  } else {
    const genAI = client as GoogleGenAI;
    const response = await genAI.models.generateContent({
      model: getGeminiModel('gemini-2.5-flash'),
      contents: {
        parts: [
          { text: "Parse this exam image into a structured JSON format." },
          { inlineData: { data: base64Image, mimeType: mimeType } }
        ]
      },
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              content: { type: Type.STRING, description: "The question text with formatting tags." },
              questionType: { type: Type.STRING, enum: ["MCQ", "TF", "ESSAY"], description: "Type of question" },
              answers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    content: { type: Type.STRING, description: "Answer content." },
                    isCorrect: { type: Type.BOOLEAN, description: "MCQ: Is this the choice? TF: Is this statement True?" }
                  },
                  required: ["content", "isCorrect"]
                }
              }
            },
            required: ["content", "answers", "questionType"]
          }
        }
      }
    });
    jsonText = response.text || "";
  }

  if (!jsonText) throw new Error("No data received from AI");

  try {
    const rawData = JSON.parse(jsonText);
    const questionsArray = Array.isArray(rawData) ? rawData : (rawData.questions || []);
    return questionsArray.map((q: any, qIdx: number) => ({
      id: `q-${Date.now()}-${qIdx}`,
      content: q.content,
      questionType: q.questionType || 'MCQ',
      answers: (q.answers || []).map((a: any, aIdx: number) => ({
        id: `a-${Date.now()}-${qIdx}-${aIdx}`,
        content: a.content,
        isCorrect: a.isCorrect
      }))
    }));
  } catch (e) {
    console.error("Failed to parse JSON", e);
    throw new Error("Failed to parse AI response");
  }
};

export const reviewQuestionsAI = async (questions: Question[]): Promise<ReviewResult[]> => {
    const { provider, client } = getAIClient();

    const minimalQuestions = questions.map((q, idx) => ({
        id: q.id,
        type: q.questionType,
        text: q.content,
        options: q.answers.map(a => a.content)
    }));

    const systemInstruction = `
        You are a strict academic examiner. Verify the answers for the provided questions.
        
        ### Logic:
        1. **MCQ (Multiple Choice)**: Find the SINGLE correct option index (0-3).
        2. **TF (True/False)**: Evaluate EACH option independently. Return an array of booleans [true, false, ...] where true means the statement is scientifically/factually CORRECT.
        3. **ESSAY**: Do not review essay questions. Just return the questionId and an empty explanation.
        
        ### Context Handling:
        If a True/False question provides a citation/quote/context, read it carefully to validate the propositions.

        Return a strictly valid JSON object with a 'results' array containing the review results.
    `;

    let jsonText = "";

    if (provider === 'openai') {
      const openai = client as OpenAI;
      const response = await openai.chat.completions.create({
        model: getOpenAIModel("gpt-4o"),
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: `Review these questions:\n${JSON.stringify(minimalQuestions)}` }
        ],
        response_format: { type: "json_object" }
      });
      const resContent = response.choices[0].message.content;
      if (!resContent) throw new Error("No data received from OpenAI Review");
      try {
        const parsed = JSON.parse(resContent);
        jsonText = JSON.stringify(parsed.results || parsed);
      } catch (e) {
        jsonText = resContent;
      }
    } else {
      const genAI = client as GoogleGenAI;
      const response = await genAI.models.generateContent({
          model: getGeminiModel('gemini-2.5-flash'),
          contents: {
              parts: [{ text: `Review these questions:\n${JSON.stringify(minimalQuestions)}` }]
          },
          config: {
              systemInstruction: systemInstruction,
              responseMimeType: "application/json",
              responseSchema: {
                  type: Type.ARRAY,
                  items: {
                      type: Type.OBJECT,
                      properties: {
                          questionId: { type: Type.STRING },
                          suggestedAnswerIndex: { type: Type.INTEGER, description: "For MCQ: 0-based index. Ignore for TF." },
                          suggestedTruths: { type: Type.ARRAY, items: { type: Type.BOOLEAN }, description: "For TF: Array of booleans matching options." },
                          explanation: { type: Type.STRING }
                      },
                      required: ["questionId", "explanation"]
                  }
              }
          }
      });
      jsonText = response.text || "";
    }

    if (!jsonText) throw new Error("No data received from AI Review");

    try {
        const rawResults = JSON.parse(jsonText);
        const resultsArray = Array.isArray(rawResults) ? rawResults : (rawResults.results || []);
        
        return resultsArray.map((res: any) => {
            const originalQ = questions.find(q => q.id === res.questionId);
            let isMatch = false;

            if (originalQ) {
                if (originalQ.questionType === 'TF' && res.suggestedTruths) {
                    // Check if every boolean matches
                    isMatch = originalQ.answers.every((a, idx) => a.isCorrect === res.suggestedTruths[idx]);
                } else if (!originalQ.questionType || originalQ.questionType === 'MCQ') {
                    // MCQ Check
                    const userCorrectIndex = originalQ.answers.findIndex(a => a.isCorrect);
                    isMatch = userCorrectIndex === res.suggestedAnswerIndex;
                } else {
                    // ESSAY
                    isMatch = true;
                }
            }

            return {
                questionId: res.questionId,
                suggestedAnswerIndex: res.suggestedAnswerIndex,
                suggestedTruths: res.suggestedTruths,
                explanation: res.explanation || "No explanation",
                isMatch: isMatch
            };
        });
    } catch (e) {
        console.error("Failed to parse Review JSON", e);
        throw new Error("Failed to parse AI Review response");
    }
}

export const standardizeQuestionsAI = async (questions: Question[]): Promise<Question[]> => {
  const { provider, client } = getAIClient();

  const inputData = questions.map(q => ({
    id: q.id,
    content: q.content,
    answers: q.answers.map(a => ({ id: a.id, content: a.content }))
  }));

  const systemInstruction = `
    You are a professional Vietnamese editor. Standardize format and spell-check.

    ### CRITICAL SAFETY RULES:
    1. **NO DUPLICATES**: Ensure answers are unique (unless it's a True/False question where options might look similar structurally, but meaning must be preserved).
    2. **PRESERVE MEANING**: Do NOT change semantics.
    3. **PRESERVE TAGS**: Do NOT remove [[INSTRUCTION]], [[CITATION]] or *...* formatting tags.

    ### EDITING RULES:
    1. **Spelling**: Fix Vietnamese spelling errors. Keep LaTeX/Terms intact.
    2. **Punctuation**: Ensure answers end with a period (unless formula).
    3. **Capitalization**:
       - If Question ends with "?", Capitalize first letter of answers.
       - If NOT, Lowercase first letter (except Proper Nouns).

    ### OUTPUT:
    Return strictly valid JSON object with a 'questions' array containing the updated questions.
  `;

  let jsonText = "";

  if (provider === 'openai') {
    const openai = client as OpenAI;
    const response = await openai.chat.completions.create({
      model: getOpenAIModel("gpt-4o"),
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: `Standardize:\n${JSON.stringify(inputData)}` }
      ],
      response_format: { type: "json_object" }
    });
    const resContent = response.choices[0].message.content;
    if (!resContent) throw new Error("No data received from OpenAI Standardization");
    try {
      const parsed = JSON.parse(resContent);
      jsonText = JSON.stringify(parsed.questions || parsed);
    } catch (e) {
      jsonText = resContent;
    }
  } else {
    const genAI = client as GoogleGenAI;
    const response = await genAI.models.generateContent({
      model: getGeminiModel('gemini-2.5-flash'),
      contents: {
        parts: [{ text: `Standardize:\n${JSON.stringify(inputData)}` }]
      },
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              content: { type: Type.STRING },
              answers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    content: { type: Type.STRING }
                  },
                  required: ["id", "content"]
                }
              }
            },
            required: ["id", "content", "answers"]
          }
        }
      }
    });
    jsonText = response.text || "";
  }

  if (!jsonText) throw new Error("No data received from AI Standardization");

  try {
    const rawData = JSON.parse(jsonText);
    const processedData = Array.isArray(rawData) ? rawData : (rawData.questions || []);
    
    return questions.map(originalQ => {
      const processedQ = processedData.find((p: any) => p.id === originalQ.id);
      if (!processedQ) return originalQ;

      const newAnswers = originalQ.answers.map(originalA => {
        const processedA = processedQ.answers ? processedQ.answers.find((pA: any) => pA.id === originalA.id) : null;
        return {
          ...originalA,
          content: processedA ? processedA.content : originalA.content
        };
      });

      // Simple Duplication Check for safety
      if (originalQ.questionType !== 'TF' && originalQ.questionType !== 'ESSAY') {
          const originalContents = originalQ.answers.map(a => a.content.trim().toLowerCase());
          const originalUnique = new Set(originalContents).size === originalContents.length;
          const newContents = newAnswers.map(a => a.content.trim().toLowerCase());
          const newUnique = new Set(newContents).size === newContents.length;

          if (originalUnique && !newUnique) {
              return originalQ;
          }
      }

      return {
        ...originalQ,
        content: processedQ.content,
        answers: newAnswers
      };
    });
  } catch (e) {
    console.error("Failed to parse Standardize JSON", e);
    throw new Error("Failed to parse AI response");
  }
};