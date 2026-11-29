/**
 * CoverageThresholdReader.blocksFromContent at the edges of a config: a key
 * with no object, an object that never closes, an empty block, and values
 * held in named constants (followed three levels deep, no further).
 */
import { CoverageThresholdReader } from '../../../src/utils/testing/coverage-threshold-reader';

const blocks = (...lines: string[]) =>
  CoverageThresholdReader.blocksFromContent(lines.join('\n'));

describe('CoverageThresholdReader.blocksFromContent', () => {
  it('reads no block from a mention of the key with no object after it', () => {
    expect(
      blocks('module.exports = {};', '// coverageThreshold is set in CI')
    ).toEqual([]);
  });

  it('reads no block from an object that never closes', () => {
    expect(
      blocks('export default { coverageThreshold: { global: { lines: 90 }')
    ).toEqual([]);
  });

  it('reads no block from an empty threshold object', () => {
    expect(blocks('module.exports = { coverageThreshold: {} };')).toEqual([]);
  });

  it('follows a threshold held in constants up to three levels deep', () => {
    expect(
      blocks(
        'const c = { lines: 70 };',
        'const b = { inner: c };',
        'const a = { inner: b };',
        'module.exports = { coverageThreshold: { global: a } };'
      )
    ).toEqual([{ lines: 70 }]);
  });

  it('stops following constants after three levels', () => {
    expect(
      blocks(
        'const d = { lines: 60 };',
        'const c = { inner: d };',
        'const b = { inner: c };',
        'const a = { inner: b };',
        'module.exports = { coverageThreshold: { global: a } };'
      )
    ).toEqual([]);
  });

  it('reads no value from a name it cannot find or that holds no object', () => {
    expect(
      blocks('module.exports = { coverageThreshold: { global: imported } };')
    ).toEqual([]);
    expect(
      blocks(
        'const floor = 80;',
        'module.exports = { coverageThreshold: { global: floor } };'
      )
    ).toEqual([]);
  });
});
