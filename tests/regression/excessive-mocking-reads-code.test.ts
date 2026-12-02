/**
 * Unit Test Quality's two "excessive mocking" checks read the raw text of a
 * test file, so a test that keeps `jest.fn()` or `jest.mock('../x')` inside
 * fixture strings (the input of a detector) was told it mocks too much. Both
 * now read the code: the mock-to-test ratio from the code with its strings
 * blanked, the internal mocks from the syntax tree (the module path is a
 * string). What they count is unchanged.
 */
import fs from 'fs';
import path from 'path';
import * as ts from 'typescript';

import { UnitTestQualityLaw } from '../../src/checkers/testing-laws/unit-test-quality';
import { FileUtils } from '../../src/utils';
import { TestFileReading } from '../../src/utils/testing/test-coverage-analyzer/test-file-reading';
import { project, removeProjects } from '../checkers/toolkit-fixture';

afterAll(removeProjects);

const REPO = path.resolve(__dirname, '..', '..');
const EXCESSIVE = /^Excessive mocking/;

const excessive = async (files: Record<string, string>): Promise<string[]> => {
  const result = await UnitTestQualityLaw.check({
    projectRoot: project({
      'package.json': '{"name":"x","version":"1.0.0"}',
      ...files,
    }),
    config: FileUtils.getMinimalDefaultConfig(),
    lawId: 'unit-test-quality-standards',
  });
  return (result.violations ?? []).filter(v => EXCESSIVE.test(v));
};

describe('Unit Test Quality: excessive mocking is read from the code', () => {
  it('mocks written inside fixture strings are not the test mocking', async () => {
    const fixture = [
      "import { detect } from './detector';",
      "it('reads a mock-heavy file', () => {",
      '  const input = [',
      '    "jest.mock(\'../a\');",',
      '    "jest.mock(\'../b\');",',
      '    "jest.mock(\'../c\');",',
      '    "jest.mock(\'../d\');",',
      "    'const f = jest.fn(); const g = jest.fn(); const h = jest.fn();',",
      "  ].join('\\n');",
      '  expect(detect(input)).toBe(true);',
      '});',
      '',
    ].join('\n');

    expect(await excessive({ 'src/detector.test.ts': fixture })).toEqual([]);
  });

  it('four real jest.mock calls of parent-directory modules are still a finding', async () => {
    const file = [
      "jest.mock('../a');",
      "jest.mock('../b');",
      "jest.mock('../c');",
      "jest.mock('../d');",
      "import { run } from '../run';",
      "it('runs', () => {",
      '  expect(run(1)).toBe(1);',
      '});',
      '',
    ].join('\n');

    expect(await excessive({ 'src/run.test.ts': file })).toEqual([
      'Excessive mocking of internal modules may indicate tight coupling in src/run.test.ts',
    ]);
  });

  it('many real jest.fn() for one test are still a finding', async () => {
    const file = [
      "import { run } from './run';",
      "it('runs', () => {",
      '  const a = jest.fn();',
      '  const b = jest.fn();',
      '  const c = jest.fn();',
      '  expect(run(a, b, c)).toBe(1);',
      '});',
      '',
    ].join('\n');

    expect(await excessive({ 'src/run.test.ts': file })).toEqual([
      'Excessive mocking detected - consider integration testing approach in src/run.test.ts',
    ]);
  });

  it("this repository's coverage analyzer test, whose fixtures hold such mocks, gives no finding", async () => {
    const rel = 'tests/utils/testing/test-coverage-analyzer.test.ts';
    const content = fs.readFileSync(path.join(REPO, rel), 'utf8');

    expect(await excessive({ [rel]: content })).toEqual([]);
  });
});

describe('TestFileReading.internalMocks: the forms the text pattern counted', () => {
  const count = (code: string): number =>
    TestFileReading.internalMocks(ts, code, 'x.test.ts');

  it.each([
    ["jest.mock('../x');", 1],
    ['jest.mock("../x");', 1],
    ["jest.mock('../x', () => ({ a: 1 }));", 0],
    ["jest.mock('../x', () => mod('y'));", 0],
    ['jest.mock(`../x`);', 0],
    ["jest.mock('./x');", 0],
    ['const s = "jest.mock(\'../x\')";', 0],
  ])('%s → %i', (code, expected) => {
    expect(count(code)).toBe(expected);
  });
});
