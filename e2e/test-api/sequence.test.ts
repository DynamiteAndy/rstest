import { describe, expect, it } from '@rstest/core';
import { runRstestCli } from '../scripts';

it.each(['default', 'stack', 'list', 'parallel'])(
  'runs hooks in %s order',
  async (hooks) => {
    const { cli, expectExecSuccess } = await runRstestCli({
      command: 'rstest',
      args: ['run', '-c', 'rstest.sequence.config.mts'],
      options: {
        nodeOptions: { cwd: __dirname, env: { HOOK_ORDER: hooks } },
      },
    });

    await expectExecSuccess();
    expect(cli.stdout).toContain(
      `HOOK_ORDER_OK:${hooks === 'default' ? 'stack' : hooks}`,
    );
  },
);

it.each(['beforeAll', 'beforeEach', 'afterEach', 'afterAll', 'timeout'])(
  'waits for all parallel %s hooks and reports each failure',
  async (failure) => {
    const { cli } = await runRstestCli({
      command: 'rstest',
      args: ['run', '-c', 'rstest.sequence.config.mts'],
      options: {
        nodeOptions: {
          cwd: __dirname,
          env: { HOOK_ORDER: 'parallel', HOOK_FAILURE: failure },
        },
      },
    });
    await cli.exec;
    expect(cli.exec.exitCode).toBe(1);
    expect(cli.stderr).toContain(
      failure === 'timeout'
        ? 'beforeEach hook timed out in 1000ms'
        : `PARALLEL_FAILURE:${failure}:1`,
    );
    expect(cli.stderr).toContain(`PARALLEL_FAILURE:${failure}:2`);
    expect(cli.stdout).toContain(`PARALLEL_FAILURE_DRAINED:${failure}`);
  },
);

it('runs parallel hooks serially when maxConcurrency is one', async () => {
  const { cli, expectExecSuccess } = await runRstestCli({
    command: 'rstest',
    args: ['run', '-c', 'rstest.sequence.config.mts'],
    options: {
      nodeOptions: {
        cwd: __dirname,
        env: { HOOK_ORDER: 'parallel', HOOK_CONCURRENCY: '1' },
      },
    },
  });
  await expectExecSuccess();
  expect(cli.stdout).toContain('HOOK_ORDER_OK:parallel');
});

it('rejects fixture cycles across parallel hook dependency walks', async () => {
  const { cli } = await runRstestCli({
    command: 'rstest',
    args: ['run', '-c', 'rstest.sequence.config.mts'],
    options: {
      nodeOptions: {
        cwd: __dirname,
        env: { HOOK_ORDER: 'parallel', HOOK_FAILURE: 'cycle' },
      },
    },
  });
  await cli.exec;
  expect(cli.exec.exitCode).toBe(1);
  expect(cli.stderr).toContain('Circular fixture dependency');
  expect(cli.stderr).not.toContain('hook timed out');
  expect(cli.stdout).toContain('PARALLEL_CYCLE_REJECTED');
});

it.each(['fixture-error', 'fixture-timeout'])(
  'preserves sibling hooks after parallel %s',
  async (failure) => {
    const { cli } = await runRstestCli({
      command: 'rstest',
      args: ['run', '-c', 'rstest.sequence.config.mts'],
      options: {
        nodeOptions: {
          cwd: __dirname,
          env: { HOOK_ORDER: 'parallel', HOOK_FAILURE: failure },
        },
      },
    });
    await cli.exec;
    expect(cli.exec.exitCode).toBe(1);
    for (const hook of ['beforeEach', 'afterEach']) {
      expect(cli.stderr).toContain(
        failure === 'fixture-error'
          ? `FIXTURE_SETUP_FAILED:${hook}:unrelated`
          : `${hook} hook timed out in 50ms`,
      );
      for (const scope of failure === 'fixture-timeout'
        ? ['unrelated', 'shared']
        : ['unrelated']) {
        expect(cli.stderr).toContain(`SIBLING_HOOK_FAILED:${hook}:${scope}`);
        expect(cli.stdout).toContain(
          `PARALLEL_FIXTURES_DRAINED:${hook}:${scope}`,
        );
      }
    }
  },
);

describe('shuffle', () => {
  const declaredOrder = '12345abcdefghijklmnopqPQrstST';

  const runShuffle = async (args: string[], env?: Record<string, string>) => {
    const { cli, expectExecSuccess } = await runRstestCli({
      command: 'rstest',
      args: ['run', 'fixtures/shuffle.test.ts', ...args],
      options: { nodeOptions: { cwd: __dirname, env } },
    });
    await expectExecSuccess();
    return {
      order: cli.stdout.match(/SHUFFLE_ORDER:(\w+)/)![1]!,
      seed: cli.stdout.match(/Seed (.+)/)?.[1],
    };
  };

  it.each([
    { when: 'by default', args: [] },
    { when: 'with only a seed', args: ['--sequence.seed=7'] },
  ])('keeps the declared order and prints no seed $when', async ({ args }) => {
    expect(await runShuffle(args)).toEqual({
      order: declaredOrder,
      seed: undefined,
    });
  });

  it.each([
    {
      config: true,
      suite: 'unset',
      ordered: ['klmno'],
      shuffled: ['12345', 'abcde', 'fghij'],
    },
    {
      config: true,
      suite: 'off',
      ordered: ['abcde', 'fghij'],
      shuffled: ['12345', 'klmno'],
    },
    {
      config: false,
      suite: 'on',
      ordered: ['12345', 'klmno', 'pqPQrstST'],
      shuffled: ['abcde', 'fghij'],
    },
  ])(
    'orders suites with sequence.shuffle $config and the suite $suite',
    async ({ config, suite, ordered, shuffled }) => {
      const { order, seed } = await runShuffle(
        [`--sequence.shuffle=${config}`, '--sequence.seed=7'],
        { SUITE_SHUFFLE: suite },
      );
      expect([...order].sort()).toEqual([...declaredOrder].sort());
      for (const tests of ordered) expect(order).toContain(tests);
      for (const tests of shuffled) expect(order).not.toContain(tests);
      expect(seed).toBe('7');
    },
  );

  it('repeats the order of an earlier run with the seed it printed', async () => {
    const first = await runShuffle(['--sequence.shuffle']);
    expect(
      await runShuffle(['--sequence.shuffle', `--sequence.seed=${first.seed}`]),
    ).toEqual(first);
  });

  it('gives each seed its own order, with or without file-level hooks', async () => {
    const seed7 = ['--sequence.shuffle', '--sequence.seed=7'];
    // The same on every platform, and in the browser. Adjacent concurrent tests
    // (`pq`, `st`) move together, and the two groups still run in turn when
    // they end up side by side.
    const expected = { order: '4cdegfjihklmnoab123stSTpqPQr5', seed: '7' };
    expect(await runShuffle(seed7)).toEqual(expected);
    expect(await runShuffle(seed7, { FILE_HOOK: 'true' })).toEqual(expected);

    const other = await runShuffle(['--sequence.shuffle', '--sequence.seed=8']);
    expect(other.order).not.toBe(expected.order);
  });

  it('rejects a seed that is not a number', async () => {
    const { cli } = await runRstestCli({
      command: 'rstest',
      args: ['run', 'fixtures/shuffle.test.ts', '--sequence.seed=abc'],
      options: { nodeOptions: { cwd: __dirname } },
    });
    await cli.exec;
    expect(cli.exec.exitCode).toBe(1);
    expect(cli.stderr).toContain(
      '`sequence.seed` must be a finite number. Received: abc.',
    );
  });
});
