/**
 * The project inspectors of the testing barrel, read on real temporary
 * projects: which API, monitoring, performance and bundle-size tooling a
 * project declares and keeps on disk.
 */
import fs from 'fs';
import path from 'path';
import {
  APITestingFrameworkInspector,
  BundleSizeAnalyzer,
  BundleSizeValidationConfiguration,
  PerformanceMonitoringInspector,
  PerformanceTestFileScanner,
} from '../../../src/utils/testing';
import { makeTempDir } from '../../helpers/temp-dirs';

/** A temp project; keys are relative paths, nested directories are created. */
function project(files: Record<string, string>): string {
  const root = makeTempDir('roc-inspectors-');
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

const manifest = (dependencies: Record<string, string>): string =>
  JSON.stringify({ name: 'fixture', version: '1.0.0', dependencies });

/** Paths relative to the root, with forward slashes, sorted. */
const relative = (root: string, files: readonly string[]): string[] =>
  files.map(file => path.relative(root, file).replace(/\\/g, '/')).sort();

describe('APITestingFrameworkInspector.checkAPITestingFramework', () => {
  it('lists the declared API test libraries and the server frameworks', () => {
    const root = project({
      'package.json': manifest({
        supertest: '7.0.0',
        jest: '29.7.0',
        '@nestjs/testing': '10.0.0',
        express: '4.19.0',
        fastify: '4.28.0',
      }),
    });

    const result = APITestingFrameworkInspector.checkAPITestingFramework(root);

    expect(result.hasFramework).toBe(true);
    expect(result.frameworks).toEqual([
      'supertest',
      'jest',
      'NestJS Testing',
      'Express (potential API framework)',
      'Fastify (potential API framework)',
    ]);
  });

  it('finds framework config files in nested directories but not under node_modules', () => {
    const root = project({
      'package.json': manifest({ mocha: '10.0.0' }),
      'jest.config.ts': 'export default {};',
      'api/contract/dredd.yml': 'language: nodejs',
      'node_modules/some-lib/jest.config.js': 'module.exports = {};',
      'api/readme.md': '# api',
    });

    const result = APITestingFrameworkInspector.checkAPITestingFramework(root);

    expect(result.frameworks).toEqual(['mocha']);
    expect(relative(root, result.configFiles)).toEqual([
      'api/contract/dredd.yml',
      'jest.config.ts',
    ]);
  });

  it('reports no framework for a project without a manifest or configs', () => {
    const root = project({ 'src/app.ts': 'export const a = 1;' });

    expect(APITestingFrameworkInspector.checkAPITestingFramework(root)).toEqual(
      { hasFramework: false, frameworks: [], configFiles: [] }
    );
  });
});

describe('PerformanceMonitoringInspector.checkPerformanceMonitoringIntegration', () => {
  it('reports declared tools, integration files, configs and a CI step', () => {
    const root = project({
      'package.json': manifest({ sentry: '1.0.0', bugsnag: '1.0.0' }),
      'src/monitoring.ts': 'export {};',
      'src/tracking.ts': 'export {};',
      'sentry.config.js': 'module.exports = {};',
      '.github/workflows/ci.yml':
        'jobs:\n  perf:\n    name: performance budget\n',
    });

    expect(
      PerformanceMonitoringInspector.checkPerformanceMonitoringIntegration(root)
    ).toEqual({
      hasPerformanceMonitoring: true,
      tools: ['sentry', 'bugsnag'],
      integrationFiles: ['monitoring.ts', 'tracking.ts'],
      configFiles: ['sentry.config.js'],
      ciIntegration: true,
    });
  });

  it('counts an integration file alone as monitoring', () => {
    const root = project({
      'package.json': manifest({ lodash: '4.17.21' }),
      'src/analytics.ts': 'export {};',
      '.gitlab-ci.yml': 'test:\n  script: npm test\n',
    });

    expect(
      PerformanceMonitoringInspector.checkPerformanceMonitoringIntegration(root)
    ).toEqual({
      hasPerformanceMonitoring: true,
      tools: [],
      integrationFiles: ['analytics.ts'],
      configFiles: [],
      ciIntegration: false,
    });
  });

  it('reports nothing for a project without monitoring', () => {
    const root = project({ 'package.json': manifest({}) });

    expect(
      PerformanceMonitoringInspector.checkPerformanceMonitoringIntegration(root)
    ).toEqual({
      hasPerformanceMonitoring: false,
      tools: [],
      integrationFiles: [],
      configFiles: [],
      ciIntegration: false,
    });
  });
});

describe('PerformanceTestFileScanner', () => {
  it('finds performance, load and benchmark test files at the project root', () => {
    const root = project({
      'load.test.ts': 'test("load", () => {});',
      'api.benchmark.js': 'bench();',
      'checkout.performance.spec.ts': 'test("p", () => {});',
      'README.md': '# perf',
      'src/app.ts': 'export {};',
    });

    expect(
      relative(root, PerformanceTestFileScanner.findPerformanceTestFiles(root))
    ).toEqual([
      'api.benchmark.js',
      'checkout.performance.spec.ts',
      'load.test.ts',
    ]);
  });

  it('finds source files recursively, without tests, specs or node_modules', () => {
    const root = project({
      'src/a.ts': 'export {};',
      'src/ui/b.tsx': 'export {};',
      'src/ui/c.jsx': 'export {};',
      'src/a.test.ts': 'test("a", () => {});',
      'src/ui/b.spec.js': 'test("b", () => {});',
      'node_modules/lib/index.js': 'module.exports = {};',
      'docs/guide.md': '# guide',
    });

    expect(
      relative(root, PerformanceTestFileScanner.findSourceFilesSync(root))
    ).toEqual(['src/a.ts', 'src/ui/b.tsx', 'src/ui/c.jsx']);
  });
});

describe('BundleSizeAnalyzer.checkBundleSizeTests', () => {
  it('collects tools, config files, size tests and CI metrics once each', () => {
    const root = project({
      'package.json': manifest({
        'webpack-bundle-analyzer': '4.10.0',
        'size-limit': '11.0.0',
        react: '18.3.1',
      }),
      '.bundlesizerc': '{}',
      'tests/bundle-size.test.ts': 'test("size", () => {});',
      'src/nested/size.test.js': 'test("size", () => {});',
      'src/app.ts': 'export {};',
      '.github/workflows/ci.yml':
        'steps:\n  - run: bundle size check\n  - run: lighthouse performance\n  - run: bundlesize && bundlewatch\n',
      '.gitlab-ci.yml': 'script: bundle size again\n',
      'bitbucket-pipelines.yml': '',
    });

    const result = BundleSizeAnalyzer.checkBundleSizeTests(root);

    expect(result.hasBundleSizeTests).toBe(true);
    expect(result.tools).toEqual(['webpack-bundle-analyzer', 'size-limit']);
    expect(relative(root, result.configFiles)).toEqual(['.bundlesizerc']);
    expect(relative(root, result.testFiles)).toEqual([
      'src/nested/size.test.js',
      'tests/bundle-size.test.ts',
    ]);
    expect(result.metrics).toEqual([
      'Bundle size tracking in CI',
      'Performance monitoring in CI',
      'Bundle size enforcement in CI',
    ]);
  });

  it('counts a bundle size config file alone as bundle size testing', () => {
    const root = project({
      'package.json': manifest({}),
      '.bundlewatch.config.js': 'module.exports = {};',
    });

    const result = BundleSizeAnalyzer.checkBundleSizeTests(root);

    expect(result.hasBundleSizeTests).toBe(true);
    expect(result.tools).toEqual([]);
    expect(relative(root, result.configFiles)).toEqual([
      '.bundlewatch.config.js',
    ]);
  });

  it('reports no bundle size testing for a project without any of it', () => {
    const root = project({
      'package.json': manifest({ react: '18.3.1' }),
      'src/app.ts': 'export {};',
    });

    expect(BundleSizeAnalyzer.checkBundleSizeTests(root)).toEqual({
      hasBundleSizeTests: false,
      tools: [],
      configFiles: [],
      testFiles: [],
      metrics: [],
    });
  });
});

describe('BundleSizeValidationConfiguration.analyzeMetricsInContent', () => {
  it('names a metric only when every keyword of it is present', () => {
    expect(
      BundleSizeValidationConfiguration.analyzeMetricsInContent(
        'run lighthouse for performance; bundle only'
      )
    ).toEqual(['Performance monitoring in CI']);
  });
});
