/**
 * TestStructureAnalyzer, read through the public testing barrel on real test
 * files: describe blocks, test names, assertions, repeated setup, teardown and
 * shared state. Unit Test Quality calls `analyzeTestFile` on every test file.
 *
 * The shared-state fixture declares both a `let` and a `var` at the top, so
 * its answer does not depend on an earlier call (the patterns are global
 * regexes that keep a `lastIndex` between calls).
 */
import fs from 'fs';
import path from 'path';
import {
  TestStructureAnalyzer,
  TestStructureAnalyzerConfiguration,
  TestStructureAnalyzerValidationPatterns,
} from '../../../src/utils/testing';
import { makeTempDir } from '../../helpers/temp-dirs';

const root = makeTempDir('roc-structure-');

function testFile(name: string, lines: string[]): string {
  const file = path.join(root, name);
  fs.writeFileSync(file, lines.join('\n'));
  return file;
}

describe('TestStructureAnalyzer.analyzeTestFile', () => {
  it('reports a well organised file as organised, named and asserted', async () => {
    const file = testFile('cart.test.ts', [
      "describe('cart', () => {",
      "  it('adds an item to the cart', () => {",
      '    expect(add(1)).toBe(1);',
      '  });',
      "  it('removes an item from the cart', () => {",
      "    expect(remove('a {')).toBe(0);",
      '  });',
      '});',
    ]);

    await expect(TestStructureAnalyzer.analyzeTestFile(file)).resolves.toEqual({
      hasDescribeBlocks: true,
      hasDescribeableTestNames: true,
      testsWithoutAssertions: 0,
      hasRepeatedSetup: false,
      needsTeardown: false,
      hasSharedState: false,
      poorTestNames: 0,
    });
  });

  it('reports poor names, missing assertions, repeated setup, teardown and shared state', async () => {
    const file = testFile('widget.test.ts', [
      'let counter;',
      'var total;',
      "it('test1', () => {",
      '  const a = new Widget();',
      "  window.addEventListener('resize', a.onResize);",
      '});',
      "it('ok', () => {",
      '  const b = new Widget();',
      '  const c = new Widget();',
      '});',
      "it('adds', () => {",
      '  const d = new Widget();',
      '  expect(d.size).toBe(1);',
      '});',
      "it('renders the widget title', () => {",
      '  const e = new Widget();',
      "  expect(e.title).toBe('x');",
      '});',
    ]);

    await expect(TestStructureAnalyzer.analyzeTestFile(file)).resolves.toEqual({
      hasDescribeBlocks: false,
      hasDescribeableTestNames: false,
      testsWithoutAssertions: 2,
      hasRepeatedSetup: true,
      needsTeardown: true,
      hasSharedState: true,
      poorTestNames: 3,
    });
  });

  it('needs no teardown when an afterEach hook is present, and no shared state with beforeEach', async () => {
    const file = testFile('timer.test.ts', [
      "describe('timer', () => {",
      '  beforeEach(() => { timer = setInterval(tick, 10); });',
      '  afterEach(() => clearInterval(timer));',
      "  it('ticks on every interval', () => {",
      '    expect(ticks()).toBeGreaterThan(0);',
      '  });',
      '});',
    ]);

    const result = await TestStructureAnalyzer.analyzeTestFile(file);

    expect(result.needsTeardown).toBe(false);
    expect(result.hasSharedState).toBe(false);
  });

  it('reports the default result for a file that does not exist', async () => {
    await expect(
      TestStructureAnalyzer.analyzeTestFile(path.join(root, 'missing.test.ts'))
    ).resolves.toEqual(
      TestStructureAnalyzerConfiguration.getDefaultAnalysisResult()
    );
  });
});

describe('TestStructureAnalyzerValidationPatterns', () => {
  it('does not call setup repeated in a file with fewer than two tests', () => {
    expect(
      TestStructureAnalyzerValidationPatterns.hasRepeatedSetup(
        "it('builds one widget', () => { const a = new Widget(); const b = new Widget(); });"
      )
    ).toBe(false);
  });

  it('counts a test without any assertion', () => {
    expect(
      TestStructureAnalyzerValidationPatterns.countTestsWithoutAssertions(
        "it('runs the job', () => { run(); });\nit('checks the job', () => { expect(run()).toBe(true); });"
      )
    ).toBe(1);
  });

  it('counts a generic name and a too-short name once each', () => {
    expect(
      TestStructureAnalyzerValidationPatterns.countPoorTestNames(
        "it('works', () => {});\nit('ab', () => {});\nit('parses the header', () => {});"
      )
    ).toBe(2);
  });
});

describe('TestStructureAnalyzer.getTestStructureRecommendations', () => {
  it('returns the recommendations as a copy the caller may change', () => {
    const first = TestStructureAnalyzer.getTestStructureRecommendations();
    first.length = 0;

    expect(TestStructureAnalyzer.getTestStructureRecommendations()).toEqual([
      ...TestStructureAnalyzerConfiguration.TEST_STRUCTURE_RECOMMENDATIONS,
    ]);
  });
});
