/**
 * TestSources — what the test-integrity laws share — on real temporary
 * projects: which files are tests, which of them Playwright runs, and
 * whether a parsed file loads a module.
 */
import path from 'path';
import type { TsxSource } from '../../../src/utils/react/tsx-source';
import { TestSources } from '../../../src/utils/testing/test-sources';
import {
  ctx,
  manifest,
  project,
  removeProjects,
} from '../../checkers/toolkit-fixture';

afterAll(removeProjects);

const RUNNER = "import { test, expect } from '@playwright/test';";

/** Paths relative to the project root, with forward slashes, sorted. */
const relative = (root: string, files: readonly string[]): string[] =>
  files.map(file => path.relative(root, file).replace(/\\/g, '/')).sort();

/** The one parsed source of `content`, written as `name` in a fresh project. */
function sourceOf(content: string, name = 'src/a.ts'): TsxSource {
  const root = project({ [name]: content });
  const context = ctx(root);
  const { sources, unread } = TestSources.parse(context, [
    path.join(root, name),
  ]);
  const [source] = sources;
  if (!source) throw new Error(`fixture not parsed: ${unread.join('; ')}`);
  return source;
}

describe('TestSources.isTestFile', () => {
  it.each([
    'src/cart.spec.ts',
    'src/cart.test.jsx',
    'cypress/home.cy.js',
    'e2e/home.e2e-spec.ts',
    'src\\__tests__\\cart.ts',
  ])('reads %s as a test file', file => {
    expect(TestSources.isTestFile(file)).toBe(true);
  });

  it.each(['src/cart.ts', 'src/spec-helpers.ts', 'src/tests-data.ts'])(
    'does not read %s as a test file',
    file => {
      expect(TestSources.isTestFile(file)).toBe(false);
    }
  );
});

describe('TestSources.codeFiles and testFiles', () => {
  it('lists code files without declarations, and the tests among them', () => {
    const root = project({
      'src/cart.ts': 'export const cart = [];',
      'src/types.d.ts': 'export type Id = string;',
      'src/cart.test.ts': "it('has a cart', () => {});",
      'src/__tests__/total.ts': "it('totals', () => {});",
      'README.md': '# readme',
    });
    const context = ctx(root);

    expect(relative(root, TestSources.codeFiles(context))).toEqual([
      'src/__tests__/total.ts',
      'src/cart.test.ts',
      'src/cart.ts',
    ]);
    expect(relative(root, TestSources.testFiles(context))).toEqual([
      'src/__tests__/total.ts',
      'src/cart.test.ts',
    ]);
  });
});

describe('TestSources.importsAny', () => {
  const PLAYWRIGHT = ['@playwright/test', 'playwright'];

  it.each([
    ['an import', RUNNER],
    ['a re-export', "export { expect } from '@playwright/test';"],
    ['a require', "const pw = require('playwright');"],
    ['a dynamic import', "export const load = () => import('playwright');"],
  ])('finds the module loaded by %s', (_form, content) => {
    expect(TestSources.importsAny(sourceOf(content), PLAYWRIGHT)).toBe(true);
  });

  it('does not find it in local exports, other modules or computed names', () => {
    const content = [
      "export * from './local';",
      'const value = 1;',
      'export { value };',
      "const name = 'playwright';",
      'const pw = require(name);',
      "export const other = () => import('./other');",
      'run(value);',
    ].join('\n');

    expect(TestSources.importsAny(sourceOf(content), PLAYWRIGHT)).toBe(false);
  });
});

describe('TestSources.playwrightFiles', () => {
  it('reads the files under the config testDir and the runner-importing tests elsewhere', () => {
    const root = project({
      'package.json': manifest({ '@playwright/test': '1.62.1' }),
      'playwright.config.ts':
        "import { defineConfig } from '@playwright/test';\nexport default defineConfig({ retries: 1, testDir: './e2e' });",
      'e2e/home.spec.ts': `${RUNNER}\ntest('home', async () => {});`,
      'e2e/support/tap.ts': `${RUNNER}\nexport const tap = () => test;`,
      'e2e/plain.spec.ts': "it('plain', () => {});",
      'e2e/notes.ts': 'export const notes = 1;',
      'tests/other.spec.ts': `${RUNNER}\ntest('other', async () => {});`,
      'src/unit.test.ts': "it('unit', () => {});",
      'e2e/broken.spec.ts': "test('broken', () => {",
    });

    const result = TestSources.playwrightFiles(ctx(root));

    expect(
      relative(
        root,
        result.sources.map(source => source.fileName)
      )
    ).toEqual([
      'e2e/home.spec.ts',
      'e2e/plain.spec.ts',
      'e2e/support/tap.ts',
      'tests/other.spec.ts',
    ]);
    expect(result.configs).toEqual(['playwright.config.ts']);
    expect(result.found).toBe(true);
    expect(result.unread).toEqual([
      expect.stringMatching(/^e2e\/broken\.spec\.ts: could not be parsed/),
    ]);
  });

  it('takes the config directory as testDir when testDir is absent or not a literal', () => {
    const root = project({
      'playwright.config.ts': 'export default { use: {} };',
      'smoke.spec.ts': "it('smoke', () => {});",
      'web/playwright.config.ts':
        "const dir = './suite';\nexport default { testDir: dir };",
      'web/flow.spec.ts': "it('flow', () => {});",
      'web/suite/deep.spec.ts': "it('deep', () => {});",
    });

    const result = TestSources.playwrightFiles(ctx(root));

    expect(
      relative(
        root,
        result.sources.map(source => source.fileName)
      )
    ).toEqual(['smoke.spec.ts', 'web/flow.spec.ts', 'web/suite/deep.spec.ts']);
    expect(result.configs.sort()).toEqual([
      'playwright.config.ts',
      'web/playwright.config.ts',
    ]);
  });

  it('finds the suite without a config when a test imports the runner', () => {
    const root = project({
      'specs/login.spec.ts': `${RUNNER}\ntest('login', async () => {});`,
    });

    const result = TestSources.playwrightFiles(ctx(root));

    expect(result.found).toBe(true);
    expect(result.configs).toEqual([]);
    expect(
      relative(
        root,
        result.sources.map(s => s.fileName)
      )
    ).toEqual(['specs/login.spec.ts']);
  });

  it('reports nothing found without a config or a runner import', () => {
    const root = project({
      'src/unit.test.ts': "it('unit', () => {});",
      'src/app.ts': 'export const app = 1;',
    });

    expect(TestSources.playwrightFiles(ctx(root))).toEqual({
      sources: [],
      unread: [],
      configs: [],
      found: false,
    });
  });
});
