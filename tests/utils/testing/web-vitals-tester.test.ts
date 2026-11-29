/**
 * WebVitalsTester, read through the public testing barrel on real temporary
 * projects: the Web Vitals tools a project declares, its vitals tests, its
 * Lighthouse configs and the monitoring its source code does.
 */
import fs from 'fs';
import path from 'path';
import {
  WebVitalsConfiguration,
  WebVitalsPatternMatcher,
  WebVitalsTester,
} from '../../../src/utils/testing';
import { ConfigFileUtils } from '../../../src/utils/config-file-utils';
import { makeTempDir } from '../../helpers/temp-dirs';

function project(files: Record<string, string>): string {
  const root = makeTempDir('roc-web-vitals-');
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

const relative = (root: string, files: readonly string[]): string[] =>
  files.map(file => path.relative(root, file).replace(/\\/g, '/')).sort();

const check = (root: string) =>
  WebVitalsTester.checkWebVitalsTesting(
    root,
    ConfigFileUtils.getMinimalDefaultConfig()
  );

describe('WebVitalsTester.checkWebVitalsTesting', () => {
  it('reports the tools, vitals tests, Lighthouse configs and monitoring code', () => {
    const root = project({
      'package.json': JSON.stringify({
        dependencies: { 'web-vitals': '4.2.0', react: '18.3.1' },
        devDependencies: { lighthouse: '12.0.0' },
      }),
      'perf/core-web-vitals.spec.ts': "test('lcp', () => {});",
      'lighthouserc.js': 'module.exports = { ci: {} };',
      'node_modules/lib/lighthouserc.js': 'module.exports = {};',
      'src/vitals.ts':
        "import { onLCP } from 'web-vitals';\nexport const report = 'getLCP';",
      'src/observer.ts':
        "new PerformanceObserver(list => list).observe({ type: 'paint' });",
      'src/perf.ts': 'export const run = () => runLighthouse();',
      'src/app.test.ts': "import 'web-vitals'; getCLS();",
    });

    const result = check(root);

    expect(result.hasWebVitalsTesting).toBe(true);
    expect(result.tools).toEqual(['web-vitals', 'lighthouse']);
    expect(relative(root, result.testFiles)).toEqual([
      'perf/core-web-vitals.spec.ts',
    ]);
    expect(relative(root, result.lighthouseConfigs)).toEqual([
      'lighthouserc.js',
    ]);
    expect([...result.performanceMetrics].sort()).toEqual([
      'Lighthouse integration detected',
      'Performance Observer API usage detected',
      'Web Vitals monitoring code detected',
    ]);
  });

  it('reports no Web Vitals testing for a project without any of it', () => {
    const root = project({
      'package.json': JSON.stringify({ dependencies: { react: '18.3.1' } }),
      'src/app.ts': 'export const app = () => 1;',
    });

    expect(check(root)).toEqual({
      hasWebVitalsTesting: false,
      tools: [],
      testFiles: [],
      lighthouseConfigs: [],
      performanceMetrics: [],
    });
  });

  it('counts a Lighthouse config alone as Web Vitals testing', () => {
    const root = project({ '.lighthouserc.json': '{}' });

    const result = check(root);

    expect(result.hasWebVitalsTesting).toBe(true);
    expect(result.tools).toEqual([]);
    expect(relative(root, result.lighthouseConfigs)).toEqual([
      '.lighthouserc.json',
    ]);
  });
});

describe('WebVitalsConfiguration.shouldSkipDirectory', () => {
  it('skips dependency and build directories, not source directories', () => {
    expect(WebVitalsConfiguration.shouldSkipDirectory('node_modules')).toBe(
      true
    );
    expect(WebVitalsConfiguration.shouldSkipDirectory('coverage')).toBe(true);
    expect(WebVitalsConfiguration.shouldSkipDirectory('src')).toBe(false);
  });
});

describe('WebVitalsPatternMatcher, from the barrel', () => {
  it('tells monitoring code from a Lighthouse run', () => {
    const code = "import { onCLS } from 'web-vitals';";

    expect(WebVitalsPatternMatcher.hasWebVitalsMonitoring(code)).toBe(true);
    expect(WebVitalsPatternMatcher.hasLighthouseIntegration(code)).toBe(false);
  });
});
