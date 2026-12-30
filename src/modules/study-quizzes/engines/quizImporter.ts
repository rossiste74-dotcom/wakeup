import { z } from 'zod';
import type { QuizQuestion } from '../../../types/domain';

const importedQuestionSchema = z.object({
  questionId: z.string().min(1).optional(),
  subjectId: z.string().min(1),
  schoolType: z.enum(['ALL', 'CLASSICO', 'SCIENTIFICO']).default('ALL'),
  examSection: z.enum(['PRELIMINARE', 'DIDATTICA']).default('PRELIMINARE'),
  text: z.string().min(3),
  options: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1), z.string().min(1)]),
  correctIndex: z.number().int().min(0).max(3),
  explanationStatic: z.string().default(''),
  difficultyLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  topic: z.string().optional(),
  year: z.number().int().optional(),
});

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * RF-06: Parser client-side per banche dati in formato JSON o CSV delimitato.
 * Formato CSV atteso (con intestazione):
 * questionId,subjectId,schoolType,examSection,text,optionA,optionB,optionC,optionD,correctIndex,explanationStatic,topic,year
 */
export function parseQuizBankFile(rawText: string, filename: string): QuizQuestion[] {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Il file selezionato è vuoto.');
  }

  const isJson = filename.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{');

  if (isJson) {
    const parsed = JSON.parse(trimmed) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { questions?: unknown }).questions)
        ? (parsed as { questions: unknown[] }).questions
        : null;

    if (!arr) {
      throw new Error('Il JSON deve contenere un array di quesiti o un oggetto { "questions": [...] }.');
    }

    return arr.map((item, idx) => {
      const valid = importedQuestionSchema.parse(item);
      return {
        ...valid,
        questionId: valid.questionId ?? `IMP_${Date.now()}_${idx}`,
      };
    });
  }

  // CSV parsing (supports comma or semicolon)
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('Il file CSV deve contenere intestazione e almeno una riga di quesito.');
  }

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());

  const idxOf = (name: string, fallback: number) => {
    const found = headers.indexOf(name.toLowerCase());
    return found >= 0 ? found : fallback;
  };

  const out: QuizQuestion[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    if (cols.length < 9) continue;

    const rawObj = {
      questionId: cols[idxOf('questionid', 0)] || `CSV_${Date.now()}_${i}`,
      subjectId: (cols[idxOf('subjectid', 1)] || 'LOGICA').toUpperCase(),
      schoolType: ((cols[idxOf('schooltype', 2)] || 'ALL').toUpperCase()) as 'ALL' | 'CLASSICO' | 'SCIENTIFICO',
      examSection: ((cols[idxOf('examsection', 3)] || 'PRELIMINARE').toUpperCase()) as 'PRELIMINARE' | 'DIDATTICA',
      text: cols[idxOf('text', 4)] || '',
      options: [
        cols[idxOf('optiona', 5)] || '',
        cols[idxOf('optionb', 6)] || '',
        cols[idxOf('optionc', 7)] || '',
        cols[idxOf('optiond', 8)] || '',
      ] as [string, string, string, string],
      correctIndex: Number(cols[idxOf('correctindex', 9)] ?? 0),
      explanationStatic: cols[idxOf('explanationstatic', 10)] || '',
      difficultyLevel: 2 as const,
      topic: cols[idxOf('topic', 11)] || undefined,
      year: Number(cols[idxOf('year', 12)]) || undefined,
    };

    const valid = importedQuestionSchema.parse(rawObj);
    out.push({
      ...valid,
      questionId: valid.questionId ?? `CSV_${Date.now()}_${i}`,
    });
  }

  if (out.length === 0) {
    throw new Error('Nessun quesito valido trovato nel file CSV.');
  }

  return out;
}
