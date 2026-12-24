import { describe, it, expect } from 'vitest';
import { DEMO_QUESTIONS } from './demo-questions';
import { initialDocument } from './geometry';
import { parsePhotoPlan, preparePhotoPlan } from './photo-geometry';
describe('original demo catalogue', () => {
  for (const [id, demo] of Object.entries(DEMO_QUESTIONS)) it(id, () => {
    expect(preparePhotoPlan(parsePhotoPlan(demo), initialDocument()).document.activeTool).toBe('nets');
  });
});
