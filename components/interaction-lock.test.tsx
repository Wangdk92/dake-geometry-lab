// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useInteractionLocks } from './interaction-lock';

afterEach(cleanup);
describe('global editing lock',()=>{
  it('locks synchronously for shortcuts and releases only when all motions finish',()=>{
    const {result}=renderHook(()=>useInteractionLocks());
    act(()=>{result.current.report('cubes',true);expect(result.current.isLocked()).toBe(true);});
    act(()=>{result.current.report('camera',true);result.current.report('cubes',false);});
    expect(result.current.locked).toBe(true);
    act(()=>result.current.report('camera',false));
    expect(result.current.locked).toBe(false);
    expect(result.current.isLocked()).toBe(false);
  });
});
