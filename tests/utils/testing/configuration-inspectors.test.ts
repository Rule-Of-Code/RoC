/**
 * The test and coverage configuration inspectors of the testing barrel, read
 * on real temporary projects: which findings and advice a project's Jest
 * setup, scripts and dependencies earn.
 */
import fs from 'fs';
import path from 'path';
import {
  CoverageConfigurationInspector,
  TestConfigurationInspector,
} from '../../../src/utils/testing';
import { makeTempDir } from '../../helpers/temp-dirs';

function project(files: Record<string, string>): string {
  const root = makeTempDir('roc-config-inspectors-');
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

const json = (value: unknown): string => JSON.stringify(value, null, 2);

const NO_THRESHOLDS = 'Set coverage thresholds (e.g., 80% for all metrics)';
const NO_REPORTING = 'Configure coverage reporting (HTML, LCOV, text)';
const NO_COLLECTION = 'Configure coverage collection from source files';

describe('CoverageConfigurationInspector.checkCoverageConfiguration', () => {
  it('reports a project with no coverage setup at all', () => {
    const root = project({ 'package.json': json({ name: 'app' }) });

    expect(
      CoverageConfigurationInspector.checkCoverageConfiguration(root)
    ).toEqual({
      violations: ['No test coverage configuration found'],
      suggestions: [
        'Configure test coverage thresholds in Jest or other testing framework',
        NO_THRESHOLDS,
        NO_REPORTING,
        NO_COLLECTION,
      ],
    });
  });

  it('reads coverage from the package.json jest key and names the low thresholds', () => {
    const root = project({
      'package.json': json({
        name: 'app',
        jest: {
          collectCoverage: true,
          coverageThreshold: { global: { lines: 70, branches: 90 } },
          coverageReporters: ['lcov', 'text'],
          collectCoverageFrom: ['src/**/*.ts'],
        },
      }),
    });

    expect(
      CoverageConfigurationInspector.checkCoverageConfiguration(root)
    ).toEqual({
      violations: [],
      suggestions: ['Consider raising coverage thresholds for: lines (70%)'],
    });
  });

  it('reads coverage from a jest config file when package.json has no coverage keys', () => {
    const root = project({
      'package.json': json({ name: 'app', jest: { testEnvironment: 'node' } }),
      'jest.config.js': [
        'module.exports = {',
        "  coverageReporters: ['html'],",
        "  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts'],",
        '  coverageThreshold: {',
        '    global: { branches: 90, functions: 90, lines: 90, statements: 90 },',
        '  },',
        '};',
      ].join('\n'),
    });

    expect(
      CoverageConfigurationInspector.checkCoverageConfiguration(root)
    ).toEqual({ violations: [], suggestions: [] });
  });

  it('asks for reporting and collection that a config names but does not spell out', () => {
    const root = project({
      'package.json': json({ name: 'app', jest: null }),
      'jest.config.js': '',
      'jest.config.ts': [
        "import { reporters, srcGlob } from './coverage';",
        'export default {',
        '  coverageReporters: reporters,',
        '  collectCoverageFrom: [srcGlob],',
        '};',
      ].join('\n'),
    });

    expect(
      CoverageConfigurationInspector.checkCoverageConfiguration(root)
    ).toEqual({
      violations: [],
      suggestions: [NO_THRESHOLDS, NO_REPORTING, NO_COLLECTION],
    });
  });

  it('asks for collection when collectCoverageFrom is an empty list', () => {
    const root = project({
      'jest.config.js':
        "module.exports = { collectCoverageFrom: [], coverageReporters: ['json'] };",
    });

    expect(
      CoverageConfigurationInspector.checkCoverageConfiguration(root)
        .suggestions
    ).toEqual([NO_THRESHOLDS, NO_COLLECTION]);
  });
});

describe('TestConfigurationInspector.checkTestConfiguration', () => {
  it('reports a project with no Jest config, test script or framework', () => {
    const root = project({ 'src/app.ts': 'export const app = 1;' });

    expect(TestConfigurationInspector.checkTestConfiguration(root)).toEqual({
      violations: [
        'No Jest configuration found',
        'No test script found in package.json',
        'No testing framework dependencies found',
      ],
      suggestions: [
        'Add jest.config.js or package.json jest configuration',
        'Add "test" script to package.json',
        'Install testing framework (Jest, Mocha, Jasmine, etc.)',
      ],
    });
  });

  it('accepts a package.json jest key, a test script and a declared framework', () => {
    const root = project({
      'package.json': json({
        name: 'app',
        jest: { testEnvironment: 'node' },
        scripts: { lint: 'eslint .', 'test:coverage': 'jest --coverage' },
        dependencies: { mocha: '10.0.0' },
        devDependencies: { jest: '29.7.0' },
      }),
    });

    expect(TestConfigurationInspector.checkTestConfiguration(root)).toEqual({
      violations: [],
      suggestions: [],
    });
  });

  it('finds an app jest config in a workspace but no script in a scripts string', () => {
    const root = project({
      'package.json': json({
        name: 'workspace',
        scripts: 'jest',
        devDependencies: { vitest: '2.0.0' },
      }),
      'apps/web/jest.config.ts': 'export default {};',
    });

    expect(TestConfigurationInspector.checkTestConfiguration(root)).toEqual({
      violations: ['No test script found in package.json'],
      suggestions: ['Add "test" script to package.json'],
    });
  });
});
