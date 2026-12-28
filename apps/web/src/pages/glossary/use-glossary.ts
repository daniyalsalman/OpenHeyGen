import { createGlossary } from '@openheygen/studio-core';
import { useMemo } from 'react';
import { termStore } from './terms.ts';

/** A generation or translation uses one snapshot, even if another tab edits a rule mid-job. */
export function useGlossary() {
  const terms = termStore.use();
  return useMemo(() => createGlossary(terms), [terms]);
}

export const currentGlossary = () => createGlossary(typeof localStorage === 'undefined' ? [] : termStore.get());
