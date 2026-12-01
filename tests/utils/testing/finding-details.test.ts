/**
 * How a finding names its files (#43): `namedFiles` gives the first few and a
 * count, `namedDetails` turns every entry into a detail and keeps the text an
 * entry carries after `file: ` or in `file (…)`.
 */
import {
  namedDetails,
  namedFiles,
} from '../../../src/utils/testing/fixture-isolation';

describe('namedFiles', () => {
  it('names the first five files and counts the rest', () => {
    expect(namedFiles(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toBe(
      'a; b; c; d; e; and 2 more'
    );
  });

  it('names every file when there are no more than shown', () => {
    expect(namedFiles(['a', 'b'], 2)).toBe('a; b');
  });
});

describe('namedDetails', () => {
  it('keeps the text after a file and a colon, or in parentheses', () => {
    expect(
      namedDetails(
        ['src/a.ts: no test imports it', 'src/b.ts (2 shared bindings)'],
        'Unisolated:'
      )
    ).toEqual([
      { file: 'src/a.ts', message: 'Unisolated: no test imports it' },
      { file: 'src/b.ts', message: 'Unisolated: (2 shared bindings)' },
    ]);
  });

  it('takes the whole entry as the file when it carries no text of that shape', () => {
    expect(
      namedDetails(
        ['src/c.ts', 'my notes: about c', ': leading colon'],
        'Seen:'
      )
    ).toEqual([
      { file: 'src/c.ts', message: 'Seen:' },
      { file: 'my notes: about c', message: 'Seen:' },
      { file: ': leading colon', message: 'Seen:' },
    ]);
  });
});
