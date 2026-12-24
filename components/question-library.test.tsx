// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QuestionLibrary } from './question-library';
import { DEMO_QUESTIONS } from '@/lib/demo-questions';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('public example library', () => {
  it('opens built-in examples offline, without any network request', () => {
    const select = vi.fn(); const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<QuestionLibrary onSelect={select}/>);
    for (const q of Object.values(DEMO_QUESTIONS)) {
      fireEvent.click(screen.getByRole('button', { name: q.title }));
      expect(select).toHaveBeenLastCalledWith(q);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
});
