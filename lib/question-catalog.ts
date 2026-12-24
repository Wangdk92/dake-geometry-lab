import { DEMO_QUESTIONS } from './demo-questions';
import type { PhotoPlan } from './photo-geometry';

export interface QuestionSummary { id: string; title: string; createdAt: string; }
export interface QuestionPage { questions: QuestionSummary[]; cursor?: string; }
export const questionIdValid = (id: string) => /^[a-z0-9][a-z0-9-]{0,79}$/.test(id);

/** Public edition: examples are bundled locally; no account, server or private question library. */
export async function loadQuestion(id: string, signal?: AbortSignal): Promise<PhotoPlan> {
  signal?.throwIfAborted();
  if (!questionIdValid(id) || !Object.hasOwn(DEMO_QUESTIONS, id))
    throw new Error('未找到内置示例。请从 JSON 文件导入自己的模型。');
  return structuredClone(DEMO_QUESTIONS[id]);
}
export async function loadQuestionPage(_cursor?: string, signal?: AbortSignal): Promise<QuestionPage> {
  signal?.throwIfAborted();
  return { questions: Object.entries(DEMO_QUESTIONS).map(([id, q]) => ({ id, title: q.title, createdAt: '' })) };
}
