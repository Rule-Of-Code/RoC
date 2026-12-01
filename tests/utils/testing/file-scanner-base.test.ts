/**
 * FileScannerBase: the recursive searches its scanners share, read through a
 * subclass that makes the protected statics callable, on a real directory
 * tree. Dependency and build directories are never entered.
 */
import fs from 'fs';
import path from 'path';
import { FileScannerBase } from '../../../src/utils/testing/file-scanner-base';
import { makeTempDir } from '../../helpers/temp-dirs';

class Scanner extends FileScannerBase {
  static byName(directory: string, names: string[]): string[] {
    const results: string[] = [];
    this.searchFilesRecursivelyByString(directory, names, results);
    return results;
  }

  static byPattern(directory: string, patterns: RegExp[]): string[] {
    const results: string[] = [];
    this.searchFilesRecursivelyByRegex(directory, patterns, results);
    return results;
  }

  static scan(
    directory: string
  ): ReturnType<typeof Scanner.initializeDirectoryScan> {
    return this.initializeDirectoryScan(directory);
  }
}

const root = makeTempDir('roc-scanner-base-');
for (const [name, content] of Object.entries({
  'k6.config.js': 'export default {};',
  'load/smoke.load.js': 'export default () => {};',
  'load/deep/k6.config.js': 'export default {};',
  'load/deep/notes.txt': 'notes',
  'node_modules/k6/k6.config.js': 'module.exports = {};',
  'dist/smoke.load.js': 'built',
})) {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const relative = (files: readonly string[]): string[] =>
  files.map(file => path.relative(root, file).replace(/\\/g, '/')).sort();

describe('FileScannerBase recursive searches', () => {
  it('finds files by exact name at every depth, skipping node_modules', () => {
    expect(relative(Scanner.byName(root, ['k6.config.js']))).toEqual([
      'k6.config.js',
      'load/deep/k6.config.js',
    ]);
  });

  it('finds files by pattern at every depth, skipping build output', () => {
    expect(relative(Scanner.byPattern(root, [/\.load\.js$/]))).toEqual([
      'load/smoke.load.js',
    ]);
  });
});

describe('FileScannerBase.initializeDirectoryScan', () => {
  it('returns the entries of a readable directory', () => {
    const { entries } = Scanner.scan(path.join(root, 'load'));

    expect(entries?.map(entry => entry.name).sort()).toEqual([
      'deep',
      'smoke.load.js',
    ]);
  });

  it('returns no entries for a directory that does not exist', () => {
    expect(Scanner.scan(path.join(root, 'absent')).entries).toEqual([]);
  });
});
