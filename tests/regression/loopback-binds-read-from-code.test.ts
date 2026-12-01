/**
 * Test Server Loopback Address Match read a `.listen(port, '127.0.0.1')`
 * inside a string literal — a fixture that holds source code as text — as a
 * server bind. In JS/TS files a call form (`.listen(…)`, `host: …`, a
 * `((host, port))` tuple) is a bind only where the call is code: it is still
 * on its line once the TypeScript parser has blanked the string literals
 * (CodeText.codeOnly). A command-line flag (`--host 127.0.0.1`) lives in a
 * string by nature and is read as before, and so are the localhost URLs.
 */
import fs from 'fs';
import path from 'path';

import { TestServerLoopbackAddressMatchLaw } from '../../src/checkers/measurement-laws/test-server-loopback-address-match';
import { CodeText } from '../../src/utils/code-text';
import * as tsxSource from '../../src/utils/react/tsx-source';
import { ctx, project, removeProjects } from '../checkers/toolkit-fixture';

afterAll(removeProjects);

const run = (files: Record<string, string>) =>
  TestServerLoopbackAddressMatchLaw.check(ctx(project(files)));

const REPO = path.resolve(__dirname, '..', '..');

describe('Test Server Loopback: a call form is a bind only where it is code', () => {
  it('(a) a server in a fixture string of a test file is not a bind', () => {
    const test = [
      "it('mock', () => {",
      '  const files = {',
      "    'perf/mock-api.js':",
      `      "const http = require('http');\\nhttp.createServer(() => {}).listen(4010, '127.0.0.1');\\n",`,
      '  };',
      "  const url = 'http://localhost:4010/a';",
      '});',
      '',
    ].join('\n');
    const result = run({ 'tests/mock.test.ts': test });
    expect(result.violations).toEqual([]);
  });

  it('(a) a server in a template-literal fixture is not a bind', () => {
    const test = [
      'const server = `',
      "server.listen(4010, '127.0.0.1');",
      '`;',
      "const url = 'http://localhost:4010/a';",
      '',
    ].join('\n');
    expect(run({ 'tests/tpl.test.ts': test }).violations).toEqual([]);
  });

  it('(b) a real .listen(port, "127.0.0.1") in a .ts test server is still a finding', () => {
    const result = run({
      'e2e/mock-server.ts':
        "import http from 'http';\nconst server = http.createServer();\nserver.listen(4010, '127.0.0.1');\n",
      'e2e/env.ts': "export const apiUrl = 'http://localhost:4010/api';\n",
    });
    expect(result.violations).toEqual([
      expect.stringMatching(
        /^e2e\/mock-server\.ts:3: the test server binds 127\.0\.0\.1 only on port 4010, while the client calls localhost — e2e\/env\.ts:1/
      ),
    ]);
  });

  it('(b) a real host: "127.0.0.1" server option in a .ts file is still a finding', () => {
    const result = run({
      'e2e/serve.ts':
        "const server = createServer({\n  host: '127.0.0.1',\n  port: 4020,\n});\n",
      'e2e/env.ts': "export const apiUrl = 'http://localhost:4020/api';\n",
    });
    expect(result.violations).toEqual([
      expect.stringMatching(/^e2e\/serve\.ts:2: .* on port 4020/),
    ]);
  });

  // A multi-line block comment above the call must not shift the lines the
  // call is looked up on: codeOnly keeps the line breaks a comment spans.
  it('(b) a real .listen under a multi-line JSDoc is still a finding, on its own line', () => {
    const result = run({
      'tests/mock-api.ts': [
        '/**',
        ' * Mock API for the end-to-end tests.',
        ' * Binds the loopback address only.',
        ' */',
        "import http from 'http';",
        "http.createServer(() => {}).listen(4010, '127.0.0.1');",
        '',
      ].join('\n'),
      'tests/env.ts': "export const apiUrl = 'http://localhost:4010/api';\n",
    });
    expect(result.violations).toEqual([
      expect.stringMatching(/^tests\/mock-api\.ts:6: .* on port 4010/),
    ]);
  });

  it('(b) a real host: "127.0.0.1" option after a /* */ block is still a finding, on its own line', () => {
    const result = run({
      'tests/mock2.ts': [
        'const server = createServer();',
        '/*',
        '   started by the e2e setup',
        '*/',
        '',
        'server.listen({',
        "  host: '127.0.0.1',",
        '  port: 4010,',
        '});',
        '',
      ].join('\n'),
      'tests/env.ts': "export const apiUrl = 'http://localhost:4010/api';\n",
    });
    expect(result.violations).toEqual([
      expect.stringMatching(/^tests\/mock2\.ts:7: .* on port 4010/),
    ]);
  });

  it('codeOnly keeps the line breaks of block and HTML comments', () => {
    const source = [
      '/**',
      ' * a',
      ' */',
      'const a = 1; /* one',
      'two */ const b = 2;',
      '<!--',
      '-->',
      "const c = '3'; // end",
      '',
    ].join('\n');
    const code = CodeText.codeOnly(source, 'file.ts', REPO).split('\n');
    expect(code).toHaveLength(source.split('\n').length);
    expect(code[3]).toMatch(/^const a = 1;\s*$/);
    expect(code[4]).toMatch(/^\s*const b = 2;$/);
    expect(code[7]).toMatch(/^const c = "";\s*$/);
  });

  it('(c) a --host 127.0.0.1 flag in a string (webServer.command) is still a finding', () => {
    const result = run({
      'playwright.config.ts': [
        'export default defineConfig({',
        "  use: { baseURL: 'http://localhost:8000' },",
        "  webServer: { command: 'uvicorn app.main:app --host 127.0.0.1 --port 8000' },",
        '});',
      ].join('\n'),
    });
    expect(result.violations).toEqual([
      expect.stringMatching(/^playwright\.config\.ts:3: .* on port 8000/),
    ]);
  });

  it('(d) a Python tuple bind is read as before', () => {
    const result = run({
      'bench/serve_static.py':
        'from http.server import ThreadingHTTPServer\nThreadingHTTPServer(("127.0.0.1", 5500), Handler).serve_forever()\n',
      'bench/run.sh': 'lighthouse http://localhost:5500 --quiet\n',
    });
    expect(result.violations).toEqual([
      expect.stringMatching(/^bench\/serve_static\.py:2: .* on port 5500/),
    ]);
  });

  it('without TypeScript, a JS/TS file with a call form is listed as not read; flags are still judged', () => {
    const spy = jest.spyOn(tsxSource, 'loadTypeScript').mockReturnValue(null);
    try {
      const result = run({
        'e2e/mock-server.ts': "server.listen(4010, '127.0.0.1');\n",
        'e2e/run.sh':
          'uvicorn app:app --host 127.0.0.1 --port 8000\ncurl http://localhost:8000/health\n',
      });
      expect(result.violations).toEqual([
        expect.stringMatching(/^e2e\/run\.sh:1: .* on port 8000/),
      ]);
      expect(result.notRead).toEqual([
        expect.stringMatching(/^e2e\/mock-server\.ts: .*NOT read/),
      ]);
    } finally {
      spy.mockRestore();
    }
  });

  it("control: this repository's own test files that hold such fixtures give no finding", () => {
    const own = [
      'tests/regression/violation-details-remaining-43.test.ts',
      'tests/checkers/measurement-laws/test-server-loopback-address-match.test.ts',
    ];
    const files = Object.fromEntries(
      own.map(rel => [rel, fs.readFileSync(path.join(REPO, rel), 'utf8')])
    );
    expect(run(files).violations).toEqual([]);
  });
});
