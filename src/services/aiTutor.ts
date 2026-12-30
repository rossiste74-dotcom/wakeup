import { z } from 'zod';
import type {
  AiTutorExplanation,
  PromptsConfig,
  QuizQuestion,
  SchoolConfig,
  StudyTrack,
} from '../types/domain';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

const aiTutorSchema = z.object({
  reasoning: z.string(),
  elimination: z.string(),
  ruleOrConcept: z.string(),
  mnemonic: z.string(),
});

function buildOfflineExplanation(
  question: QuizQuestion,
  userSelectedIndex: number | null,
): AiTutorExplanation {
  const letters = ['A', 'B', 'C', 'D'];
  const correctLetter = letters[question.correctIndex] ?? 'A';
  const correctText = question.options[question.correctIndex] ?? '';
  const wrongOptions = question.options
    .map((opt, idx) => ({ letter: letters[idx], opt, idx }))
    .filter((o) => o.idx !== question.correctIndex);

  const userMistakeNote =
    userSelectedIndex !== null && userSelectedIndex !== question.correctIndex
      ? `Hai selezionato ${letters[userSelectedIndex]} ("${question.options[userSelectedIndex]}"), che funge da distrattore.`
      : 'Rivedi con attenzione la parola chiave della traccia.';

  return {
    reasoning:
      question.explanationStatic ||
      `La risposta esatta è ${correctLetter} ("${correctText}"). ${userMistakeNote}`,
    elimination: `Esclusione distrattori: ${wrongOptions
      .map((w) => `${w.letter}) "${w.opt}" non soddisfa il criterio richiesto`)
      .join(' · ')}.`,
    ruleOrConcept: `Materia: ${question.subjectId}${question.topic ? ` — Argomento: ${question.topic}` : ''}. Fissa il concetto chiave prima di procedere al ripasso SM-2.`,
    mnemonic: `Associa "${correctText}" al quesito "${question.text.slice(0, 64)}..." e inseriscilo nel ripasso critico.`,
    source: 'offline_expert',
  };
}

/**
 * RF-09: Tutor didattico AI BYOK su Gemini 2.5 Flash usando i template di prompts.json.
 * Fallback deterministico offline se la API key manca o la rete è assente.
 */
export async function explainQuestionWithAi(params: {
  question: QuizQuestion;
  userSelectedIndex: number | null;
  school: SchoolConfig;
  track: StudyTrack;
  prompts: PromptsConfig;
  apiKey: string;
}): Promise<AiTutorExplanation> {
  const { question, userSelectedIndex, school, track, prompts, apiKey } = params;
  const trimmedKey = apiKey.trim();

  if (!trimmedKey) {
    return buildOfflineExplanation(question, userSelectedIndex);
  }

  const letters = ['A', 'B', 'C', 'D'];
  const optionsText = question.options
    .map((opt, i) => `${letters[i]}) ${opt}`)
    .join('\n');
  const correctOption = `${letters[question.correctIndex]}) ${question.options[question.correctIndex]}`;
  const userOption =
    userSelectedIndex !== null
      ? `${letters[userSelectedIndex]}) ${question.options[userSelectedIndex]}`
      : 'Non risposta';

  const userPrompt = prompts.quizTutorUserTemplate
    .replace('{{subject}}', question.subjectId)
    .replace('{{school}}', school.name)
    .replace('{{track}}', track)
    .replace('{{question}}', question.text)
    .replace('{{options}}', optionsText)
    .replace('{{correctOption}}', correctOption)
    .replace('{{userOption}}', userOption);

  try {
    const res = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: prompts.quizTutorSystem }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      return buildOfflineExplanation(question, userSelectedIndex);
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return buildOfflineExplanation(question, userSelectedIndex);
    }

    const parsed = aiTutorSchema.parse(JSON.parse(rawText));
    return {
      ...parsed,
      source: 'gemini',
    };
  } catch {
    return buildOfflineExplanation(question, userSelectedIndex);
  }
}
