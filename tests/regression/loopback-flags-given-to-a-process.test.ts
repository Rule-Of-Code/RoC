/**
 * Test Server Loopback Address Match read a command-line flag
 * (`--host 127.0.0.1`) anywhere in a JS/TS file: in a comment, in the title
 * of a test, in a fixture line. RoC's own regression test for the law was
 * reported against RoC. In JS/TS a flag is now a bind only where its string
 * is given to a process: a `command`-like property, a call argument (not a
 * test title), a `cmd`-like variable. Other files are read as before.
 */
import fs from 'fs';
import path from 'path';

import { TestServerLoopbackAddressMatchLaw } from '../../src/checkers/measurement-laws/test-server-loopback-address-match';
import * as tsxSource from '../../src/utils/react/tsx-source';
import { ctx, project, removeProjects } from '../checkers/toolkit-fixture';

afterAll(removeProjects);

const REPO = path.resolve(__dirname, '..', '..');
const FLAG = '--host 127.0.0.1 --port 8000';
const CLIENT = {
  'e2e/env.ts': "export const api = 'http://localhost:8000';\n",
};

const run = (files: Record<string, string>) =>
  TestServerLoopbackAddressMatchLaw.check(
    ctx(project({ ...CLIENT, ...files }))
  );

describe('Test Server Loopback: a flag in JS/TS is a bind only where a process is given it', () => {
  it.each([
    [
      'a JSDoc comment',
      `/**\n * Start it with ${FLAG}.\n */\nexport const a = 1;\n`,
    ],
    ['a line comment', `// uvicorn app:app ${FLAG}\nexport const a = 1;\n`],
    [
      'the title of a test',
      `it('reads ${FLAG} as a flag', () => {\n  expect(1).toBe(1);\n});\n`,
    ],
    [
      'a line of a fixture array',
      `const lines = [\n  'uvicorn app:app ${FLAG}',\n];\nexport { lines };\n`,
    ],
    [
      'a fixture file under a path key',
      `const files = {\n  'e2e/run.sh': 'uvicorn app:app ${FLAG}',\n};\nexport { files };\n`,
    ],
    [
      'an it.each table',
      `it.each([['uvicorn app:app ${FLAG}']])('runs %s', cmd => {\n  expect(cmd).toBeDefined();\n});\n`,
    ],
  ])('not in %s', (_where, source) => {
    expect(run({ 'e2e/fixture.ts': source }).violations).toEqual([]);
  });

  // The law judges the call by its name; an import line is not part of the
  // verdict, so the fixtures leave it out.
  it.each([
    [
      "Playwright's webServer.command, as a template literal",
      `export default defineConfig({\n  webServer: { command: \`uvicorn app:app ${FLAG}\` },\n});\n`,
    ],
    ['an execSync argument', `execSync('uvicorn app:app ${FLAG}');\n`],
    [
      'a spawn argument list',
      `spawn('sh', ['-c', 'uvicorn app:app ${FLAG}']);\n`,
    ],
    [
      'a cmd variable built with +',
      `const serverCmd = 'uvicorn app:app ' +\n  '${FLAG}';\nexport { serverCmd };\n`,
    ],
    [
      'a scripts object',
      `module.exports = {\n  scripts: {\n    e2e: 'uvicorn app:app ${FLAG}',\n  },\n};\n`,
    ],
  ])('in %s', (_where, source) => {
    expect(run({ 'e2e/serve.ts': source }).violations).toEqual([
      expect.stringMatching(/^e2e\/serve\.ts:\d+: .* on port 8000/),
    ]);
  });

  it('a flag in a shell script is read wherever it is, as before', () => {
    const result = run({ 'e2e/run.sh': `# start: uvicorn app:app ${FLAG}\n` });
    expect(result.violations).toEqual([
      expect.stringMatching(/^e2e\/run\.sh:1: .* on port 8000/),
    ]);
  });

  it('without TypeScript, a JS/TS file with a flag is listed as not read, not judged', () => {
    const spy = jest.spyOn(tsxSource, 'loadTypeScript').mockReturnValue(null);
    try {
      const result = run({
        'e2e/serve.ts': `execSync('uvicorn app:app ${FLAG}');\n`,
      });
      expect(result.violations).toEqual([]);
      expect(result.notRead).toEqual([
        expect.stringMatching(/^e2e\/serve\.ts: .*NOT read/),
      ]);
    } finally {
      spy.mockRestore();
    }
  });

  it("control: this repository's loopback tests give no finding", () => {
    const own = [
      'tests/regression/loopback-binds-read-from-code.test.ts',
      'tests/regression/loopback-flags-given-to-a-process.test.ts',
      'tests/regression/violation-details-remaining-43.test.ts',
      'tests/checkers/measurement-laws/test-server-loopback-address-match.test.ts',
    ];
    const files = Object.fromEntries(
      own.map(rel => [rel, fs.readFileSync(path.join(REPO, rel), 'utf8')])
    );
    expect(
      TestServerLoopbackAddressMatchLaw.check(ctx(project(files))).violations
    ).toEqual([]);
  });
});
