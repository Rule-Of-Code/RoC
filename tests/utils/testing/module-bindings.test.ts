import * as tsxSource from '../../../src/utils/react/tsx-source';
import { ModuleBindings } from '../../../src/utils/testing/module-bindings';

/** #552 — which module-scope bindings a test file's tests share. */
describe('ModuleBindings.shared', () => {
  const lines = (...parts: string[]): string => parts.join('\n');

  it('names a column-0 let or var with an initialiser that nothing resets', () => {
    expect(
      ModuleBindings.shared(
        lines('let calls = 0;', 'var cache = new Map();', "it('a', () => {});")
      )
    ).toEqual(['calls', 'cache']);
  });

  it('does not name a binding reassigned in beforeEach or afterEach', () => {
    expect(
      ModuleBindings.shared(
        lines(
          'let calls = 0;',
          'let $state: State = make();',
          'beforeEach(() => { calls = 0; });',
          'afterEach(() => {',
          '  $state = make();',
          '});'
        )
      )
    ).toEqual([]);
  });

  it('does not take a comparison, a property write or a compound write for a reset', () => {
    expect(
      ModuleBindings.shared(
        lines(
          'let calls = 0;',
          'let total = 0;',
          'let box = make();',
          'beforeEach(() => {',
          '  expect(calls == 0).toBe(true);',
          '  total += 1;',
          '  box.value = 1;',
          '});'
        )
      )
    ).toEqual(['calls', 'total', 'box']);
  });

  it('does not take a reset in beforeAll, which runs once', () => {
    expect(
      ModuleBindings.shared(
        lines('let calls = 0;', 'beforeAll(() => { calls = 0; });')
      )
    ).toEqual(['calls']);
  });

  it('does not read an indented or uninitialised declaration', () => {
    expect(
      ModuleBindings.shared(
        lines(
          'let logger: Logger;',
          "describe('x', () => {",
          '  let local = 1;',
          '});'
        )
      )
    ).toEqual([]);
  });

  it('does not take a same-named binding the hook declares for a reset (shadowing)', () => {
    expect(
      ModuleBindings.shared(
        lines(
          'let calls = 0;',
          'beforeEach(() => {',
          '  const calls = 0;',
          '  expect(calls).toBe(0);',
          '});'
        )
      )
    ).toEqual(['calls']);
  });

  it('does not take an assignment written inside a string for a reset', () => {
    expect(
      ModuleBindings.shared(
        lines('let calls = 0;', "beforeEach(() => { log('calls = 0'); });")
      )
    ).toEqual(['calls']);
  });

  it('reads every declarator of one statement', () => {
    expect(
      ModuleBindings.shared(
        lines(
          'let first = 1, second = 2, third;',
          'beforeEach(() => { first = 1; });'
        )
      )
    ).toEqual(['second']);
  });

  it('keeps its exported patterns stateless', () => {
    expect(ModuleBindings.MODULE_LET.global).toBe(false);
    expect(ModuleBindings.MODULE_VAR.global).toBe(false);
  });

  it('does not name const, exported or declared bindings', () => {
    expect(
      ModuleBindings.shared(
        lines(
          'const limit = 5;',
          'export let shared = 1;',
          'declare let injected: number;',
          'let calls = 0;'
        )
      )
    ).toEqual(['calls']);
  });

  it('names nothing when the column-0 let is inside a template string', () => {
    expect(
      ModuleBindings.shared(lines('const fixture = `', 'let inner = 1;', '`;'))
    ).toEqual([]);
  });

  it('names nothing when no TypeScript parser can be loaded', () => {
    // No fixture can make RoC's own `typescript` unresolvable, so the loader
    // is made to answer as it does on a machine without one.
    const spy = jest.spyOn(tsxSource, 'loadTypeScript').mockReturnValue(null);
    try {
      expect(ModuleBindings.shared(lines('let calls = 0;'))).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});
