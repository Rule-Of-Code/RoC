/**
 * The two secret laws (Environment Variables Policy, and No Secrets in Code,
 * exported through src/checkers/security-laws/index.ts) name the file, the
 * line and the kind of pattern in a finding, not the matched text. Each match
 * is judged on its own, and the result does not depend on the order in which
 * files are read.
 */
import * as fs from 'fs';
import * as path from 'path';

import { EnvironmentVariablesLaw } from '../../src/checkers/security-laws/environment-variables';
import { NoSecretsInCodeLaw } from '../../src/checkers/security-laws/no-secrets-in-code';
import type { LawCheckContext } from '../../src/types/law.types';
import { makeTempDir } from '../helpers/temp-dirs';

/** Invented for this test: matches the assignment patterns, resembles no real key. */
const INVENTED = 'qz-invented-value-0042-xx';

function project(files: Record<string, string>): string {
  const root = makeTempDir('roc-secret-kind-');
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ name: 'secret-kind', version: '1.0.0' })
  );
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return root;
}

const context = (root: string): LawCheckContext =>
  ({
    projectRoot: root,
    config: {
      project: { name: 'secret-kind', root, type: 'node' },
      ignores: { global: [], tests: [], build: [], design: [] },
      laws: { paretoMode: false, severity: {} },
      includes: { global: [] },
    },
  }) as unknown as LawCheckContext;

const secretLines = (violations: string[] = []): string[] =>
  violations.filter(v => v.startsWith('Potential secret'));

describe('Environment Variables Policy: a finding names file, line and kind', () => {
  it('names config.ts, the line and the kind, and no part of the value', () => {
    const root = project({
      'config.ts': `export const config = {\n  apiKey: "${INVENTED}",\n};\n`,
      '.env.example': 'API_KEY=\n',
    });
    const found = secretLines(
      EnvironmentVariablesLaw.check(context(root)).violations
    );
    expect(found).toEqual([
      'Potential secret found in config.ts:2: api key assignment — the matched text is not shown',
    ]);
    expect(found.join('\n')).not.toContain('invented');
  });

  it('each match is judged on its own: a value on another line is a finding', () => {
    const root = project({
      'config.ts': [
        'export const config = {',
        '  apiKey: "YOUR_API_KEY_HERE",',
        `  api_key: "${INVENTED}",`,
        '};',
        '',
      ].join('\n'),
      '.env.example': 'API_KEY=\n',
    });
    expect(
      secretLines(EnvironmentVariablesLaw.check(context(root)).violations)
    ).toEqual([
      'Potential secret found in config.ts:3: api key assignment — the matched text is not shown',
    ]);
  });

  it('a file of placeholders only has no finding (control)', () => {
    const root = project({
      'config.ts':
        'export const config = {\n  apiKey: "YOUR_API_KEY_HERE",\n  secret: "YOUR_SECRET_VALUE",\n};\n',
      '.env.example': 'API_KEY=\n',
    });
    expect(
      secretLines(EnvironmentVariablesLaw.check(context(root)).violations)
    ).toEqual([]);
  });
});

describe('No Secrets in Code: a finding names file, line and kind', () => {
  it('names the file, the line and the kind, and no part of the value', () => {
    const root = project({
      'src/client.ts': `export const client = {\n  password: "${INVENTED}",\n};\n`,
    });
    const found = secretLines(
      NoSecretsInCodeLaw.check(context(root)).violations
    );
    expect(found).toEqual([
      'Potential secret in src/client.ts:2: password assignment — the matched text is not shown',
    ]);
    expect(found.join('\n')).not.toContain('invented');
  });

  it('each match is judged on its own: a value on another line is a finding', () => {
    const root = project({
      'src/client.ts': [
        'export const client = {',
        '  password: "test_password_here",',
        '};',
        `export const other = { password: "${INVENTED}" };`,
        '',
      ].join('\n'),
    });
    expect(
      secretLines(NoSecretsInCodeLaw.check(context(root)).violations)
    ).toEqual([
      'Potential secret in src/client.ts:4: password assignment — the matched text is not shown',
    ]);
  });

  it('the same placeholders in several files are excused in every file, whatever the order', () => {
    const placeholder =
      'export const c = {\n  password: "test_password_here",\n};\n';
    const root = project({
      'src/a.ts': placeholder,
      'src/b.ts': placeholder,
      'src/c.ts': placeholder,
    });
    expect(
      secretLines(NoSecretsInCodeLaw.check(context(root)).violations)
    ).toEqual([]);
  });
});
