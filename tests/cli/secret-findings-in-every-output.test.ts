/**
 * A secret finding names the file, the line and the kind of pattern in every
 * output of an audit: the terminal text, --json, the json/html/csv exports
 * and the audit cache. An invented value is written to a fixture and must not
 * appear in any of them, while the finding itself does. Spawns the built
 * dist/cli.js (run `npm run build` first).
 */
import fs from 'fs';
import path from 'path';

import { spawnSync } from '../../src/utils/child-process';
import { builtCli } from '../helpers/built-cli';
import { makeTempDir } from '../helpers/temp-dirs';

/** Invented for this test: matches the api key assignment pattern, resembles no real key. */
const INVENTED = 'qz-invented-value-0042-xx';
const FRAGMENT = 'invented-value';
const FINDING =
  'Potential secret found in config.ts:2: api key assignment — the matched text is not shown';

describe('a secret finding in every output names the place, not the value', () => {
  let dir: string;
  let cli: string;
  const outputs: Record<string, string> = {};

  beforeAll(() => {
    cli = builtCli();
    dir = makeTempDir('roc-secret-out-');
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'secret-out', version: '1.0.0' })
    );
    fs.writeFileSync(
      path.join(dir, 'config.ts'),
      `export const config = {\n  apiKey: "${INVENTED}",\n};\n`
    );
    fs.writeFileSync(path.join(dir, '.env.example'), 'API_KEY=\n');
    fs.writeFileSync(
      path.join(dir, 'ruleofcode.config.json'),
      JSON.stringify({
        laws: { enabled: { 'Environment Variables Policy': true } },
        performance: { cache: true },
      })
    );
    const audit = (args: string[]): string => {
      const run = spawnSync(process.execPath, [cli, 'audit', ...args], {
        cwd: dir,
        encoding: 'utf8',
        maxBuffer: 256 * 1024 * 1024,
      });
      return `${run.stdout}\n${run.stderr}`;
    };
    outputs.text = audit(['--mode', 'full', '--verbose']);
    outputs.json = audit(['--mode', 'full', '--json', '--export', 'json']);
    outputs.html = audit(['--mode', 'full', '--export', 'html']);
    outputs.csv = audit(['--mode', 'full', '--export', 'csv']);
    for (const name of [
      'ruleofcode-report.json',
      'ruleofcode-report.html',
      'ruleofcode-report.csv',
      path.join('.ruleofcode-cache', 'audit-results.json'),
    ]) {
      outputs[name] = fs.readFileSync(path.join(dir, name), 'utf8');
    }
  }, 300000);

  // The HTML export lists each law's message, not its violations, so the
  // finding is not looked for there; the value is (below).
  it('the finding is in the terminal text, --json, the json/csv exports and the cache', () => {
    for (const name of [
      'text',
      'json',
      'ruleofcode-report.json',
      'ruleofcode-report.csv',
      path.join('.ruleofcode-cache', 'audit-results.json'),
    ]) {
      expect({ name, found: outputs[name]?.includes('config.ts:2') }).toEqual({
        name,
        found: true,
      });
    }
    expect(outputs.text).toContain(FINDING);
  });

  it('no output holds any part of the invented value', () => {
    const holding = Object.entries(outputs)
      .filter(([, text]) => text.includes(FRAGMENT))
      .map(([name]) => name);
    expect(holding).toEqual([]);
  });
});
