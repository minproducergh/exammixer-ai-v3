import { generateVariants } from '../services/shuffleService';
import { validateQuestions } from '../services/validationService';
const qs:any[]=[{id:'1',content:'Q1',questionType:'MCQ',answers:[{id:'a',content:'1',isCorrect:true},{id:'b',content:'2',isCorrect:false},{id:'c',content:'3',isCorrect:false},{id:'d',content:'4',isCorrect:false}]},{id:'2',content:'Q2',questionType:'MCQ',keepOrder:true,answers:[{id:'a',content:'1',isCorrect:true},{id:'b',content:'2',isCorrect:false},{id:'c',content:'3',isCorrect:false},{id:'d',content:'4',isCorrect:false}]}];
const v1=generateVariants(qs,2,101,1,42); const v2=generateVariants(qs,2,101,1,42);
console.log('seed deterministic:', JSON.stringify(v1)===JSON.stringify(v2));
console.log('keepOrder preserved:', v1[0].questions.find((q:any)=>q.id==='2')?.answers.map((a:any)=>a.id).join(','));
console.log('validation:', validateQuestions([{id:'x',content:'',questionType:'MCQ',answers:[]} as any]));
