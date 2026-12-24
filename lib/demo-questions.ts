import { PHOTO_DEMO, CUT_CORNER_DEMO } from './photo-examples';
import type { PhotoPlan } from './photo-geometry';

/** Independently constructed mathematical demonstrations, not textbook reproductions. */
export const DEMO_QUESTIONS: Record<string, PhotoPlan> = {
  dice: PHOTO_DEMO,
  'cut-corner': CUT_CORNER_DEMO,
};
