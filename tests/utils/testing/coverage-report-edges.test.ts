/**
 * CoverageReportReader at the edges of a report: a configured path that is
 * the project directory itself, a report that is neither JSON nor lcov, and
 * lcov records the reader skips.
 */
import fs from 'fs';
import path from 'path';
import { CoverageReportReader } from '../../../src/utils/testing/coverage-report-reader';
import { makeTempDir } from '../../helpers/temp-dirs';

describe('CoverageReportReader.find', () => {
  it('names the configured path as given when it is the project directory', () => {
    const root = makeTempDir('roc-report-dir-');

    expect(CoverageReportReader.find(root, '.')).toEqual({
      kind: 'unread',
      note: expect.stringContaining(
        'names ., which could not be read, so no coverage report was read'
      ),
    });
  });

  it('says a configured non-JSON file that holds no lcov record is not lcov', () => {
    const root = makeTempDir('roc-report-garbage-');
    fs.mkdirSync(path.join(root, 'coverage'));
    fs.writeFileSync(path.join(root, 'coverage', 'lcov.info'), 'not a report');

    expect(CoverageReportReader.find(root, 'coverage/lcov.info')).toEqual({
      kind: 'unread',
      note: 'coverage report coverage/lcov.info is not a lcov report, not read',
    });
  });
});

describe('CoverageReportReader.parseLcov', () => {
  it('skips an end_of_record with no open record and lines it does not count', () => {
    const text = [
      'end_of_record',
      'TN:',
      'SF:src/a.ts',
      'FN:1,run',
      'DA:1,1',
      'DA:2,0',
      'end_of_record',
    ].join('\n');

    expect(CoverageReportReader.parseLcov(text)).toEqual([
      ['src/a.ts', { covered: 1, total: 2 }],
    ]);
  });
});
