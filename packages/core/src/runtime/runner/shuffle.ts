import type { Test } from '../../types';

// FNV-1a, then mulberry32: small, and the same on every platform.
const createRandom = (key: string): (() => number) => {
  let state = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    state = Math.imul(state ^ key.charCodeAt(i), 0x01000193);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * Orders sibling tests at random, in groups to run one after another.
 * Adjacent concurrent tests stay together as one group.
 */
export const shuffleTests = (tests: Test[], seed: number): Test[][] => {
  const groups: Test[][] = [];
  for (const test of tests) {
    const last = groups.at(-1);
    if (test.concurrent && last?.[0]!.concurrent) {
      last.push(test);
    } else {
      groups.push([test]);
    }
  }

  // The parent names key the order, so it doesn't depend on when concurrent
  // suites start, on file-level hooks, or on where the file is.
  const parentNames = tests[0]?.parentNames ?? [];
  const random = createRandom([seed, ...parentNames].join('\0'));
  for (let i = groups.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [groups[i], groups[j]] = [groups[j]!, groups[i]!];
  }
  return groups;
};
