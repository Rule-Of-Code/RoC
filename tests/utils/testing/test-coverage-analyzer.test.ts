/**
 * TestCoverageAnalyzer, read through the public testing barrel: the mocking
 * issues, edge-case advice and coverage findings Unit Test Quality reports
 * for a test file, and the quality summary over a set of test files.
 *
 * Most cases pass the `reading` (what the parser read of the file) the law
 * builds, so the answer does not depend on the machine; one case lets the
 * analyzer read the file itself.
 */
import fs from 'fs';
import path from 'path';
import {
  TestCoverageAnalyzer,
  TestCoverageAnalyzerConfiguration,
  TestCoverageAnalyzerValidationPatterns,
} from '../../../src/utils/testing';
import * as tsxSource from '../../../src/utils/react/tsx-source';
import type { CodeReading } from '../../../src/utils/testing/test-coverage-analyzer/test-coverage-analyzer-validation-patterns';
import { makeTempDir } from '../../helpers/temp-dirs';

const MOCKING = TestCoverageAnalyzerConfiguration.MOCKING_ISSUE_MESSAGES;
const EDGES =
  TestCoverageAnalyzerConfiguration.EDGE_CASE_RECOMMENDATION_MESSAGES;
const COVERAGE = TestCoverageAnalyzerConfiguration.COVERAGE_MESSAGES;

/** What the parser read of a file whose code is `code`. */
const reading = (
  code: string,
  extra: Partial<CodeReading> = {}
): CodeReading => ({
  code,
  networkClients: [],
  callsWithInput: false,
  runnerResetsMocks: false,
  internalMocks: 0,
  ...extra,
});

describe('TestCoverageAnalyzer.analyzeCoverage', () => {
  it('reads the file itself and reports untested edge cases and an unmocked client', () => {
    const content = [
      "import { parse } from './parser';",
      "import axios from 'axios';",
      "describe('parser', () => {",
      "  it('parses a header', () => {",
      "    expect(parse('a: 1')).toEqual({ a: 1 });",
      '  });',
      '});',
    ].join('\n');

    expect(
      TestCoverageAnalyzer.analyzeCoverage(content, 'parser.test.ts')
    ).toEqual({
      violations: [
        'No edge case testing found in parser.test.ts',
        'Dependencies found but no mocking detected in parser.test.ts (axios)',
      ],
      suggestions: [
        EDGES.NULL_UNDEFINED_TESTS,
        EDGES.ERROR_HANDLING_TESTS,
        EDGES.BOUNDARY_VALUE_TESTS,
        COVERAGE.NO_EDGE_CASES_SUGGESTION,
        COVERAGE.DEPENDENCIES_WITHOUT_MOCKS_SUGGESTION,
      ],
      coverageScore: 80,
    });
  });

  it('does not ask for edge cases of a test that gives the code no input', () => {
    const content =
      "it('exports the parser', () => { expect(typeof parse).toBe('function'); });";

    const result = TestCoverageAnalyzer.analyzeCoverage(
      content,
      'exports.test.ts',
      reading(content, { callsWithInput: false })
    );

    expect(result.violations).toEqual([]);
    expect(result.coverageScore).toBe(100);
  });

  it('accepts a test that calls with input and covers an edge case', () => {
    const content =
      "it('rejects a null header', () => { expect(() => parse(null)).toThrow(); });";

    const result = TestCoverageAnalyzer.analyzeCoverage(
      content,
      'parser.test.ts',
      reading(content, { callsWithInput: true })
    );

    expect(result.violations).toEqual([]);
  });

  it('does not report clients loaded next to a test double', () => {
    const content =
      "import axios from 'axios';\njest.mock('axios');\nit('loads', () => { expect(load(null)).toBeNull(); });";

    const result = TestCoverageAnalyzer.analyzeCoverage(
      content,
      'load.test.ts',
      reading(content, { networkClients: ['axios'] })
    );

    expect(result.violations).toEqual([]);
  });

  it('reads no code-based finding when there is no parser', () => {
    const content =
      "const spy = jest.fn();\nit('fetches the user', () => { fetch('/user'); expect(spy).toBeDefined(); });";

    expect(
      TestCoverageAnalyzer.analyzeCoverage(content, 'user.test.ts', null)
    ).toEqual({
      violations: [],
      suggestions: [
        EDGES.NULL_UNDEFINED_TESTS,
        EDGES.ERROR_HANDLING_TESTS,
        EDGES.BOUNDARY_VALUE_TESTS,
      ],
      coverageScore: 100,
    });
  });
});

describe('TestCoverageAnalyzerValidationPatterns.detectMockingIssues', () => {
  it('reports mocks without cleanup and more mocks than twice the tests', () => {
    const code = [
      'const a = jest.fn();',
      'const b = jest.fn();',
      'const c = jest.fn();',
      "it('sends the order', () => { expect(send(a, b, c)).toBe(true); });",
    ].join('\n');

    expect(
      TestCoverageAnalyzerValidationPatterns.detectMockingIssues(
        code,
        reading(code)
      )
    ).toEqual([MOCKING.MOCKS_WITHOUT_CLEANUP, MOCKING.EXCESSIVE_MOCKING]);
  });

  it('reports an HTTP call the test makes with no double', () => {
    const code =
      "it('sends the order', () => { fetch('/order'); expect(sent()).toBe(true); });";

    expect(
      TestCoverageAnalyzerValidationPatterns.detectMockingIssues(
        code,
        reading(code)
      )
    ).toEqual([MOCKING.UNMOCKED_HTTP_CALLS]);
  });

  it('excuses mocks without cleanup when the runner resets mocks', () => {
    const code =
      "const a = jest.fn();\nit('calls back', () => { expect(a).toBeDefined(); });";

    expect(
      TestCoverageAnalyzerValidationPatterns.detectMockingIssues(
        code,
        reading(code, { runnerResetsMocks: true })
      )
    ).toEqual([]);
  });

  it('reports more than three mocked internal modules, not one', () => {
    const many = [
      "jest.mock('../a');",
      "jest.mock('../b');",
      "jest.mock('../c');",
      "jest.mock('../d');",
      "it('one', () => {}); it('two', () => {});",
    ].join('\n');
    const one = "jest.mock('../a');\nit('one', () => {});";

    // The count is what the parser read of the file (TestFileReading).
    expect(
      TestCoverageAnalyzerValidationPatterns.detectMockingIssues(
        many,
        reading(many, { internalMocks: 4 })
      )
    ).toEqual([MOCKING.EXCESSIVE_INTERNAL_MOCKING]);
    expect(
      TestCoverageAnalyzerValidationPatterns.detectMockingIssues(
        one,
        reading(one, { internalMocks: 1 })
      )
    ).toEqual([]);
  });

  it('reads the code itself when no reading is given', () => {
    expect(
      TestCoverageAnalyzerValidationPatterns.detectMockingIssues(
        "it('posts the form', () => { axios.post('/form', 1); expect(sent()).toBe(1); });"
      )
    ).toEqual([MOCKING.UNMOCKED_HTTP_CALLS]);
  });
});

describe('TestCoverageAnalyzerValidationPatterns.read', () => {
  it('reads nothing when no TypeScript parser can be loaded', () => {
    // No fixture can make RoC's own `typescript` unresolvable, so the loader
    // is made to answer as it does on a machine without one.
    const spy = jest.spyOn(tsxSource, 'loadTypeScript').mockReturnValue(null);
    try {
      expect(
        TestCoverageAnalyzerValidationPatterns.read("it('a', () => {});")
      ).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('TestCoverageAnalyzer.analyzeCoverageAndEdgeCases', () => {
  it('reports mocks in use, the edge cases tested and the advice still open', () => {
    const content = [
      "import { sum } from './sum';",
      'const log = sinon.stub();',
      "it('returns zero for an empty array', () => { expect(sum([])).toBe(0); });",
      "it('joins a string list', () => { expect(sum(['a'])).toBe('a'); });",
    ].join('\n');

    expect(TestCoverageAnalyzer.analyzeCoverageAndEdgeCases(content)).toEqual({
      testsEdgeCases: true,
      unmockedClients: [],
      usesMocks: true,
      mockingIssues: [],
      edgeCaseRecommendations: [
        EDGES.NULL_UNDEFINED_TESTS,
        EDGES.ERROR_HANDLING_TESTS,
        EDGES.BOUNDARY_VALUE_TESTS,
      ],
    });
  });

  it('advises empty arrays and empty strings where they are used but not tested', () => {
    expect(
      TestCoverageAnalyzerValidationPatterns.generateEdgeCaseRecommendations(
        "it('maps an Array of String values at the limit', () => { expect(map(null)).toThrow(); });"
      )
    ).toEqual([EDGES.EMPTY_ARRAY_TESTS, EDGES.EMPTY_STRING_TESTS]);
  });
});

describe('TestCoverageAnalyzer.calculateOverallQuality', () => {
  const root = makeTempDir('roc-coverage-quality-');
  const write = (name: string, lines: string[]): string => {
    const file = path.join(root, name);
    fs.writeFileSync(file, lines.join('\n'));
    return file;
  };

  it('averages tests over the files that have tests and scores their quality', () => {
    const full = write('full.test.ts', [
      "describe('parser', () => {",
      "  it('throws on a null input', () => {",
      '    const onError = jest.fn();',
      '    expect(() => parse(null, onError)).toThrow();',
      '  });',
      "  it('parses a header', () => { expect(parse('a')).toBe('a'); });",
      '});',
    ]);
    const plain = write('plain.test.ts', [
      "it('adds two numbers', () => { expect(add(1, 2)).toBe(3); });",
    ]);
    const helper = write('helper.ts', ['export const helper = 1;']);
    const missing = path.join(root, 'missing.test.ts');

    expect(
      TestCoverageAnalyzer.calculateOverallQuality([
        full,
        plain,
        helper,
        missing,
      ])
    ).toEqual({
      totalTests: 3,
      averageTestsPerFile: 1.5,
      filesWithoutTests: 2,
      qualityScore: 65,
    });
  });

  it('scores no files as zero', () => {
    expect(TestCoverageAnalyzer.calculateOverallQuality([])).toEqual({
      totalTests: 0,
      averageTestsPerFile: 0,
      filesWithoutTests: 0,
      qualityScore: 0,
    });
  });
});

describe('TestCoverageAnalyzer guidance', () => {
  it('returns the recommendations and practices as copies the caller may change', () => {
    const recommendations =
      TestCoverageAnalyzer.getTestCoverageRecommendations();
    const practices = TestCoverageAnalyzer.getMockingBestPractices();
    recommendations.length = 0;
    practices.good.length = 0;

    expect(TestCoverageAnalyzer.getTestCoverageRecommendations()).toEqual([
      ...TestCoverageAnalyzerConfiguration.TEST_COVERAGE_RECOMMENDATIONS,
    ]);
    expect(TestCoverageAnalyzer.getMockingBestPractices()).toEqual({
      good: [...TestCoverageAnalyzerConfiguration.MOCKING_BEST_PRACTICES.good],
      bad: [...TestCoverageAnalyzerConfiguration.MOCKING_BEST_PRACTICES.bad],
    });
  });
});
