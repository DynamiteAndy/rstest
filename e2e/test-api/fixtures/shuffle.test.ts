import { afterAll, describe, it } from '@rstest/core';

// One letter per test. Concurrent tests also log their end, in upper case.
const declaredOrder = '12345abcdefghijklmnopqPQrstST';
let order = '';

const log = (event: string) => {
  order += event;
  if (order.length === declaredOrder.length) {
    console.log(`SHUFFLE_ORDER:${order}`);
  }
};

const addTests = (names: string) => {
  for (const name of names) {
    it(name, () => log(name));
  }
};

// Each test waits until the last one has started, so they have to overlap.
const addConcurrentTests = (names: string) => {
  let onLastStart: () => void;
  const allStarted = new Promise<void>((resolve) => {
    onLastStart = resolve;
  });
  for (const name of names) {
    it.concurrent(name, async () => {
      log(name);
      if (name === names.at(-1)) onLastStart();
      await allStarted;
      log(name.toUpperCase());
    });
  }
};

if (process.env.FILE_HOOK) {
  afterAll(() => {});
}

addTests('12345');

const shuffle = new Map([
  ['on', true],
  ['off', false],
]).get(process.env.SUITE_SHUFFLE!);

describe('suite', { shuffle }, () => {
  addTests('abcde');
  describe('inherits', () => addTests('fghij'));
  describe('overrides', { shuffle: shuffle === false }, () =>
    addTests('klmno'),
  );
});

describe('concurrent', () => {
  addConcurrentTests('pq');
  addTests('r');
  addConcurrentTests('st');
});
