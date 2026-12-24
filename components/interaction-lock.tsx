'use client';
import { createContext, useCallback, useRef, useState } from 'react';

export const InteractionLockContext = createContext<(owner: string, busy: boolean) => void>(() => {});

/** A transient UI lock, never persisted into the child's saved construction. */
export function useInteractionLocks() {
  const owners = useRef(new Set<string>());
  const [locked, setLocked] = useState(false);
  const report = useCallback((owner: string, busy: boolean) => {
    if (busy) owners.current.add(owner); else owners.current.delete(owner);
    setLocked(owners.current.size > 0);
  }, []);
  const isLocked = useCallback(() => owners.current.size > 0, []);
  return { locked, report, isLocked };
}
