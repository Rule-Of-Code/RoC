/**
 * The scanners and helpers the public testing barrel exports, each read on a
 * real temporary project through that barrel.
 */
import fs from 'fs';
import path from 'path';
import {
  APITestFileScanner,
  BundleSizeTestingConfiguration,
  BundleSizeValidationPatterns,
  FileSystemSearcher,
  LoadTestingChecker,
  TestFilesExistenceChecker,
  TestingPatternUtils,
} from '../../../src/utils/testing';
import { ConfigFileUtils } from '../../../src/utils/config-file-utils';
import { makeTempDir } from '../../helpers/temp-dirs';

function project(files: Record<string, string>): string {
  const root = makeTempDir('roc-barrel-');
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

const relative = (root: string, files: readonly string[]): string[] =>
  files.map(file => path.relative(root, file).replace(/\\/g, '/')).sort();

describe('APITestFileScanner.findAPITestFiles', () => {
  it('keeps every API test when no global ignore is configured', () => {
    const root = project({
      'users.api.spec.ts': "it('lists users', () => {});",
      'src/app.ts': 'export const app = 1;',
    });
    const config = {
      ...ConfigFileUtils.getMinimalDefaultConfig(),
      ignores: { global: [], tests: [], build: [], design: [] },
    };

    expect(
      relative(root, APITestFileScanner.findAPITestFiles(root, config))
    ).toEqual(['users.api.spec.ts']);
  });
});

describe('LoadTestingChecker.checkLoadTestingSetup', () => {
  it('finds load test configs and scripts in nested directories', () => {
    const root = project({
      'package.json': JSON.stringify({ devDependencies: { k6: '0.50.0' } }),
      'perf/config/performance.config.js': 'module.exports = {};',
      'perf/scripts/deep/stress-test.js': 'export default () => {};',
      'perf/scripts/readme.md': '# scripts',
    });

    const result = LoadTestingChecker.checkLoadTestingSetup(root);

    expect(result.hasLoadTesting).toBe(true);
    expect(result.tools).toEqual(['k6']);
    expect(relative(root, result.configFiles)).toEqual([
      'perf/config/performance.config.js',
    ]);
    expect(relative(root, result.scriptFiles)).toEqual([
      'perf/scripts/deep/stress-test.js',
    ]);
  });
});

describe('FileSystemSearcher.searchFilesRecursively', () => {
  it('collects matching files below the root and skips the directories it is told to', () => {
    const root = project({
      'src/a.vitals.ts': 'a',
      'src/deep/b.vitals.ts': 'b',
      'vendor/c.vitals.ts': 'c',
      'src/d.ts': 'd',
    });
    const found: string[] = [];

    FileSystemSearcher.searchFilesRecursively(
      root,
      name => FileSystemSearcher.matchesPatterns(name, [/\.vitals\.ts$/]),
      dir => dir === 'vendor',
      found,
      ConfigFileUtils.getMinimalDefaultConfig()
    );

    expect(relative(root, found)).toEqual([
      'src/a.vitals.ts',
      'src/deep/b.vitals.ts',
    ]);
  });
});

describe('BundleSizeValidationPatterns.validateBundleConfigFiles', () => {
  it('lists each bundle size config the project root holds', () => {
    const root = project({
      '.bundlesize.json': '[]',
      'size-limit.config.js': 'module.exports = [];',
    });
    const found: string[] = [];

    BundleSizeValidationPatterns.validateBundleConfigFiles(root, found);

    expect(relative(root, found)).toEqual([
      '.bundlesize.json',
      'size-limit.config.js',
    ]);
  });
});

describe('BundleSizeTestingConfiguration.BUNDLE_TEST_PATTERNS', () => {
  it('accepts bundle size test names and rejects other tests', () => {
    const isSizeTest = (name: string): boolean =>
      BundleSizeTestingConfiguration.BUNDLE_TEST_PATTERNS.some(pattern =>
        pattern.test(name)
      );

    expect(isSizeTest('main.bundle.size.spec.ts')).toBe(true);
    expect(isSizeTest('performance-bundle.test.js')).toBe(true);
    expect(isSizeTest('cart.spec.ts')).toBe(false);
  });
});

describe('TestingPatternUtils.isTestFile', () => {
  it('tells a test file from a source file by its name', () => {
    expect(TestingPatternUtils.isTestFile('src/cart.spec.ts')).toBe(true);
    expect(TestingPatternUtils.isTestFile('src/cart.ts')).toBe(false);
  });
});

describe('TestFilesExistenceChecker.checkTestFilesExistence', () => {
  it('names five counted test files and how many more on a low ratio', () => {
    const files: Record<string, string> = {};
    for (let i = 1; i <= 20; i++) {
      files[`src/module${i}.ts`] = `export const value${i} = ${i};`;
    }
    for (let i = 1; i <= 6; i++) {
      files[`src/module${i}.test.ts`] = `it('reads value ${i}', () => {});`;
    }
    const root = project(files);

    const result = TestFilesExistenceChecker.checkTestFilesExistence(
      root,
      ConfigFileUtils.getMinimalDefaultConfig()
    );

    expect(result.violations).toContain(
      'Low test coverage ratio: 30.0% (6 tests for 20 source files, minimum 50%)'
    );
    expect(result.suggestions).toContainEqual(
      expect.stringMatching(/^Counted these test files: .+ \(\+1 more\)\./)
    );
  });
});
