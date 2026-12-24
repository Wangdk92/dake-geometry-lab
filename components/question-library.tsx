import { DEMO_QUESTIONS } from '@/lib/demo-questions';
import type { PhotoPlan } from '@/lib/photo-geometry';

export function QuestionLibrary({ onSelect }: { onSelect: (plan: PhotoPlan) => void }) {
  return <div className="photo-example-list" aria-label="示例题库">
    <div className="question-library-heading"><h3>示例题库</h3></div>
    <p>内置原创几何示例。也可以导入自己的 JSON 模型。</p>
    {Object.entries(DEMO_QUESTIONS).map(([id, q]) =>
      <button key={id} onClick={() => onSelect(structuredClone(q))}>{q.title}</button>)}
  </div>;
}
