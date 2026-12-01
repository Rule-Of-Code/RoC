/**
 * TestImportReader on real temporary projects: which project file an import
 * of a test resolves to when the resolver lands on a declaration, outside the
 * project, in node_modules, or under a tsconfig it cannot read.
 */
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import {
  TestImportReader,
  canonicalPath,
} from '../../../src/utils/testing/test-import-reader';
import { makeTempDir } from '../../helpers/temp-dirs';

function write(root: string, files: Record<string, string>): void {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

/** The project files the given tests import, relative to the root, sorted. */
function importedBy(root: string, tests: string[]): string[] {
  const reader = new TestImportReader(ts, root);
  const imported = reader.importedBy(tests.map(test => path.join(root, test)));
  const base = canonicalPath(root);
  return [...imported].map(file => path.posix.relative(base, file)).sort();
}

describe('TestImportReader.importedBy', () => {
  it('counts the JavaScript file a declaration stands beside', () => {
    const root = makeTempDir('roc-imports-dts-');
    write(root, {
      'lib/slug.d.ts': 'export declare function slug(s: string): string;',
      'lib/slug.js': 'exports.slug = s => s.toLowerCase();',
      'tests/slug.test.ts': "import { slug } from '../lib/slug';\nslug('A');",
    });

    expect(importedBy(root, ['tests/slug.test.ts'])).toEqual(['lib/slug.js']);
  });

  it('counts no file for a declaration with no JavaScript beside it', () => {
    const root = makeTempDir('roc-imports-dts-only-');
    write(root, {
      'lib/types.d.ts': 'export interface Shape { id: string }',
      'tests/types.test.ts':
        "import type { Shape } from '../lib/types';\nconst s: Shape = { id: 'a' };",
    });

    expect(importedBy(root, ['tests/types.test.ts'])).toEqual([]);
  });

  it('counts no file outside the project or inside node_modules', () => {
    const outer = makeTempDir('roc-imports-outer-');
    write(outer, {
      'shared/util.ts': 'export const util = 1;',
      'app/src/cart.ts': 'export const cart = 1;',
      'app/node_modules/local-lib/index.ts': 'export const lib = 1;',
      'app/tests/cart.test.ts': [
        "import { util } from '../../shared/util';",
        "import { lib } from '../node_modules/local-lib/index';",
        "import { cart } from '../src/cart';",
      ].join('\n'),
    });
    const root = path.join(outer, 'app');

    expect(importedBy(root, ['tests/cart.test.ts'])).toEqual(['src/cart.ts']);
  });

  it('reads nothing from a test file that cannot be read', () => {
    const root = makeTempDir('roc-imports-missing-');

    expect(importedBy(root, ['tests/missing.test.ts'])).toEqual([]);
  });

  it('resolves tests in different directories under the same tsconfig', () => {
    const root = makeTempDir('roc-imports-shared-config-');
    write(root, {
      'tsconfig.json': JSON.stringify({
        compilerOptions: { baseUrl: '.', paths: { '@app/*': ['src/*'] } },
      }),
      'src/a.ts': 'export const a = 1;',
      'src/b.ts': 'export const b = 2;',
      'tests/unit/a.test.ts': "import { a } from '@app/a';",
      'tests/e2e/b.test.ts': "import { b } from '@app/b';",
    });

    expect(
      importedBy(root, ['tests/unit/a.test.ts', 'tests/e2e/b.test.ts'])
    ).toEqual(['src/a.ts', 'src/b.ts']);
  });

  it('still resolves relative imports when the tsconfig cannot be parsed', () => {
    const root = makeTempDir('roc-imports-bad-config-');
    write(root, {
      'tsconfig.json': '{ "compilerOptions": { "baseUrl": ',
      'src/a.ts': 'export const a = 1;',
      'tests/a.test.ts': "import { a } from '../src/a';",
    });

    expect(importedBy(root, ['tests/a.test.ts'])).toEqual(['src/a.ts']);
  });
});
