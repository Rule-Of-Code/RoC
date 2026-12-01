/**
 * What Unit Test Quality's coverage checks read of a test file, through the
 * test-coverage-analyzer barrel: the network clients a test loads in every
 * module form, and whether it calls the code it imports with an input.
 */
import ts from 'typescript';

import {
  TestFileReading,
  TestNetworkClients,
} from '../../../src/utils/testing/test-coverage-analyzer';
import { makeTempDir } from '../../helpers/temp-dirs';

const clients = (lines: string[]): string[] =>
  TestNetworkClients.imported(ts, lines.join('\n'), 'x.test.ts');

const callsWithInput = (lines: string[]): boolean =>
  TestFileReading.callsWithInput(ts, lines.join('\n'), 'x.test.ts');

describe('TestNetworkClients.imported', () => {
  it('names a client re-exported or loaded with import-equals', () => {
    expect(
      clients([
        "export { get } from 'got';",
        "import fetch = require('node-fetch');",
      ])
    ).toEqual(['got', 'node-fetch']);
  });

  it('does not count type-only re-exports or type-only import-equals', () => {
    expect(
      clients([
        "export type { Got } from 'got';",
        "import type Fetch = require('node-fetch');",
      ])
    ).toEqual([]);
  });

  it('does not count an alias, a local export list or a computed require', () => {
    expect(
      clients([
        'import Alias = Network.Client;',
        'const local = 1;',
        'export { local };',
        "const name = 'axios';",
        'const client = require(name);',
      ])
    ).toEqual([]);
  });
});

describe('TestFileReading.callsWithInput', () => {
  it('reads a call through a namespace import as a call of imported code', () => {
    expect(
      callsWithInput([
        "import * as api from './api';",
        "it('loads', () => { api.load(1); });",
      ])
    ).toBe(true);
  });

  it('does not read a new without arguments as a call with input', () => {
    expect(
      callsWithInput([
        "import Widget from './widget';",
        'const w = new Widget;',
      ])
    ).toBe(false);
  });

  it('does not count node built-ins or a require of a computed name', () => {
    expect(
      callsWithInput([
        "const fs = require('fs');",
        "fs.readFileSync('a.txt');",
        "const name = './api';",
        'const load = require(name);',
        'load(1);',
      ])
    ).toBe(false);
  });

  it('does not count an import whose module is not a string literal', () => {
    expect(
      callsWithInput(['import parse from parserModule;', 'parse(1);'])
    ).toBe(false);
  });

  it('skips type-only named imports and holes in a destructured require', () => {
    const header = [
      "import { type Shape, draw } from './draw';",
      "const [, pick] = require('./pick');",
    ];

    expect(callsWithInput([...header, 'Shape(1);'])).toBe(false);
    expect(callsWithInput([...header, 'pick(1);'])).toBe(true);
  });
});

describe('TestFileReading.runnerResetsMocks', () => {
  it('is false for a project with neither a runner config nor a package.json', () => {
    expect(
      TestFileReading.runnerResetsMocks(makeTempDir('roc-no-runner-'))
    ).toBe(false);
  });
});
