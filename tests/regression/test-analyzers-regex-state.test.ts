/**
 * The async and structure test analyzers read every test file of a project
 * one after another with the same pattern objects. Four defects made an
 * answer depend on something other than the file:
 *
 * - The async patterns were global regexes used with `.test()`: a match in
 *   one file left `lastIndex` behind, and the next file was searched from
 *   that offset, so an async test near its start was missed. Unit Test
 *   Quality reads its async findings through this check.
 * - The `let x;` / `var x;` shared-state patterns had the same flag.
 * - `afterEach` was listed among the shared-state patterns, so a file that
 *   cleans up after each test (and has no beforeEach) counted as sharing
 *   state.
 * - The setup pattern `jest.fn()` was turned into a regex as written: `.`
 *   matched any character and `()` an empty group, so `jest.fn` without a
 *   call, or `jestXfn`, counted as a `jest.fn()` setup.
 */
import { UnitTestQualityLaw } from '../../src/checkers/testing-laws/unit-test-quality';
import { FileUtils } from '../../src/utils';
import { AsyncTestAnalyzerConfiguration } from '../../src/utils/testing/async-test-analyzer/async-test-analyzer-configuration';
import { TestStructureAnalyzerConfiguration } from '../../src/utils/testing/test-structure-analyzer/test-structure-analyzer-configuration';
import { project, removeProjects } from '../checkers/toolkit-fixture';

afterAll(removeProjects);

const padding = '// ' + 'x'.repeat(200) + '\n';

describe('Unit Test Quality: a test file is judged on its own code, whatever was read before it', () => {
  it('the second of two test files keeps its async finding', async () => {
    // Code, not a comment: the law reads the code of a test (#424). The
    // async test of the first file sits far into it; the second file is
    // shorter than that offset, and its only async sign is `async (`.
    const filler = `const table = [${'1, '.repeat(120)}];\n`;
    const root = project({
      'package.json': '{"name":"x","version":"1.0.0"}',
      'src/a-first.test.ts': `${filler}it('loads', async () => { await load(); });\n`,
      'src/b-second.test.ts': "it('saves', async () => { save(done()); });\n",
    });

    const result = await UnitTestQualityLaw.check({
      projectRoot: root,
      config: FileUtils.getMinimalDefaultConfig(),
      lawId: 'unit-test-quality-standards',
    });

    // Before the fix the second file was searched from the offset the first
    // file's match left behind, and the list was empty.
    expect(result.violations).toEqual([
      'Mixing async/await with done() callback can cause issues in src/b-second.test.ts',
    ]);
  });
});

describe('test analyzers: an answer depends only on the file read', () => {
  it('an async test is found in a file read after another file with one further in', () => {
    const earlier = `${padding}it('loads', async () => { await load(); });\n`;
    const later = "it('saves', async () => {});\n";

    expect(AsyncTestAnalyzerConfiguration.hasAsyncTests(earlier)).toBe(true);
    expect(AsyncTestAnalyzerConfiguration.hasAsyncTests(later)).toBe(true);
    expect(AsyncTestAnalyzerConfiguration.hasAsyncTests(later)).toBe(true);
  });

  it('a top-level `let x;` is shared state in a file read after another file with one further in', () => {
    const earlier = `${padding}let first;\n`;
    const later = 'let second;\n';

    expect(TestStructureAnalyzerConfiguration.hasSharedState(earlier)).toBe(
      true
    );
    expect(TestStructureAnalyzerConfiguration.hasSharedState(later)).toBe(true);
    expect(TestStructureAnalyzerConfiguration.hasSharedState(later)).toBe(true);
  });

  it('an afterEach hook alone is not shared state', () => {
    const file = [
      "describe('cache', () => {",
      '  afterEach(() => cache.clear());',
      "  it('stores a value', () => {",
      '    expect(cache.set(1)).toBe(true);',
      '  });',
      '});',
      '',
    ].join('\n');

    expect(TestStructureAnalyzerConfiguration.hasSharedState(file)).toBe(false);
  });

  it('`jest.fn()` is counted where it is written, not where a regex reading of it matches', () => {
    const block = 'const a = jest.fn(); const b = jest.fn; const c = jestXfn;';

    expect(
      TestStructureAnalyzerConfiguration.countSetupPatterns(block, 'jest.fn()')
    ).toBe(1);
  });
});
