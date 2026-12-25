import { shuffleTests } from '../../../src/runtime/runner/shuffle';
import type { Test } from '../../../src/types';

/** Shuffles one test per letter, where upper case marks a concurrent test. */
const shuffle = (
  names: string,
  seed: number,
  parentNames: string[] = [],
): string[] => {
  const tests = [...names].map(
    (name) =>
      ({
        name,
        parentNames,
        concurrent: name === name.toUpperCase(),
      }) as Test,
  );
  return shuffleTests(tests, seed).map((group) =>
    group.map((test) => test.name).join(''),
  );
};

const seeds = Array.from({ length: 600 }, (_, seed) => seed);

describe('shuffleTests', () => {
  it('repeats the order for a seed and changes it for another', () => {
    expect(shuffle('abcdef', 1)).toEqual(shuffle('abcdef', 1));
    expect(shuffle('abcdef', 1)).not.toEqual(shuffle('abcdef', 2));
  });

  it('gives every order about the same chance', () => {
    const counts: Record<string, number> = {};
    for (const seed of seeds) {
      const order = shuffle('abc', seed).join('');
      counts[order] = (counts[order] ?? 0) + 1;
    }

    expect(Object.keys(counts).sort()).toEqual([
      'abc',
      'acb',
      'bac',
      'bca',
      'cab',
      'cba',
    ]);
    for (const count of Object.values(counts)) {
      expect(count).toBeGreaterThan(70);
      expect(count).toBeLessThan(130);
    }
  });

  it('keeps adjacent concurrent tests together and never merges groups', () => {
    for (const seed of seeds) {
      expect(shuffle('aBCdEF', seed).sort()).toEqual(['BC', 'EF', 'a', 'd']);
    }
  });

  it('orders suites with different names differently', () => {
    const order = shuffle('abcdef', 1, ['outer', 'inner']);
    expect(order).toEqual(shuffle('abcdef', 1, ['outer', 'inner']));
    expect(order).not.toEqual(shuffle('abcdef', 1, ['outer', 'other']));
    expect(order).not.toEqual(shuffle('abcdef', 1, ['outer inner']));
  });

  it('accepts a suite without tests', () => {
    expect(shuffle('', 1)).toEqual([]);
  });
});
