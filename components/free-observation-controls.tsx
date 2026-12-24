'use client';

import { useLayoutEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { type OrthographicCamera, type PerspectiveCamera, type Vector3 } from 'three';
import { createFreeObservationControls, readObservationTarget, type ObservationControls } from '@/lib/observation-controls';

export function FreeObservationControls({ camera, target, maxDistance, twoFingerRoll = false, onReady }: {
  camera: OrthographicCamera | PerspectiveCamera;
  target: Vector3;
  maxDistance: number;
  twoFingerRoll?: boolean;
  onReady: (controls: ObservationControls | null) => void;
}) {
  const { gl, get, set, invalidate } = useThree();
  const active = useRef<ReturnType<typeof createFreeObservationControls> | null>(null);
  const limit = useRef(maxDistance); limit.current = maxDistance;
  useLayoutEffect(() => {
    const controls = createFreeObservationControls(camera, gl.domElement, target, limit.current);
    active.current = controls;
    const previous = get().controls;
    // R3F types describe OrbitControls, while Drei drag/transform tools only
    // require the shared `enabled` property to suspend camera input.
    set({ controls: controls as unknown as typeof previous });
    onReady(controls);
    const change = () => { readObservationTarget(controls, target); invalidate(); };
    controls.addEventListener('change', change);
    return () => {
      controls.removeEventListener('change', change);
      controls.dispose(); active.current = null; onReady(null);
      set({ controls: previous });
    };
  }, [camera, gl, get, set, invalidate, target, onReady]);
  useLayoutEffect(() => { if (active.current) active.current.maxDistance = maxDistance; }, [maxDistance]);
  useLayoutEffect(() => { if (active.current) active.current.twoFingerRoll = twoFingerRoll; }, [camera, twoFingerRoll]);
  return null;
}
