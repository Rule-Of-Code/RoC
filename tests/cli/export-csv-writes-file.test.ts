/**
 * `audit --export csv` failed with "res.details?.replace is not a function"
 * on every run where a law returned its details as a list, and wrote no file.
 * A passing audit now exits 0 and writes the CSV. Spawns the built
 * dist/cli.js (run `npm run build` first).
 */
import fs from 'fs';
import path from 'path';

import { spawnSync } from '../../src/utils/child-process';
import { builtCli } from '../helpers/built-cli';
import { makeTempDir } from '../helpers/temp-dirs';

describe('audit --export csv writes the file', () => {
  it('a passing audit exits 0 and writes ruleofcode-report.csv with a row per law', () => {
    const cli = builtCli();
    const dir = makeTempDir('roc-csv-');
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'csv-export', version: '1.0.0' })
    );
    fs.writeFileSync(
      path.join(dir, 'config.ts'),
      'export const config = { apiUrl: process.env.API_URL };\n'
    );
    fs.writeFileSync(path.join(dir, '.env.example'), 'API_URL=\n');
    fs.writeFileSync(
      path.join(dir, 'ruleofcode.config.json'),
      JSON.stringify({
        laws: { enabled: { 'Environment Variables Policy': true } },
      })
    );

    const run = spawnSync(
      process.execPath,
      [cli, 'audit', '--mode', 'full', '--export', 'csv'],
      { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
    );

    expect(`${run.stdout}${run.stderr}`).not.toContain('Audit failed');
    expect(run.status).toBe(0);
    const csv = fs.readFileSync(
      path.join(dir, 'ruleofcode-report.csv'),
      'utf8'
    );
    const lines = csv.split('\n');
    expect(lines[0]).toBe('Law ID,Status,Message,Details');
    expect(lines.length).toBeGreaterThan(1);
  }, 180000);
});
