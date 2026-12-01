/**
 * AsyncTestAnalyzer, read through the public testing barrel: what it reports
 * for the async shape of a test file. Unit Test Quality calls
 * `analyzeAsyncPatterns` on every test file it reads.
 *
 * Each async fixture matches at least two of the async detection patterns, so
 * its answer does not depend on which fixture an earlier test analysed (the
 * patterns are global regexes that keep a `lastIndex` between calls).
 */
import {
  AsyncTestAnalyzer,
  AsyncTestAnalyzerConfiguration,
  AsyncTestAnalyzerValidationPatterns,
} from '../../../src/utils/testing';

const MESSAGES = AsyncTestAnalyzerConfiguration.ISSUE_MESSAGES;
const ADVICE = AsyncTestAnalyzerConfiguration.RECOMMENDATION_CONFIG;

describe('AsyncTestAnalyzer.analyzeAsyncPatterns', () => {
  it('reports an awaited async test as handled, with no issues and no advice', () => {
    const code =
      "it('loads the cart', async () => { await loadCart(); expect(1).toBe(1); });";

    expect(AsyncTestAnalyzer.analyzeAsyncPatterns(code)).toEqual({
      hasAsyncTests: true,
      hasProperAsyncHandling: true,
      asyncIssues: [],
      recommendations: [],
    });
  });

  it('reports an un-awaited promise chain and a real timer in an async test', () => {
    const code =
      "it('waits for the api', async () => { api.get('/x').then(r => r); setTimeout(next, 100); });";

    expect(AsyncTestAnalyzer.analyzeAsyncPatterns(code)).toEqual({
      hasAsyncTests: true,
      hasProperAsyncHandling: false,
      asyncIssues: [
        MESSAGES.PROMISE_CHAINS_WITHOUT_AWAIT,
        MESSAGES.SETTIMEOUT_WITHOUT_FAKE_TIMERS,
        MESSAGES.PROMISE_WITHOUT_CATCH,
      ],
      recommendations: [ADVICE.NO_ASYNC_HANDLING, ADVICE.NO_FAKE_TIMERS],
    });
  });

  it('reports async/await mixed with done() and an awaited literal', () => {
    const code =
      "test('mixes both styles', async (done) => { await 42; done(); });";

    expect(AsyncTestAnalyzer.analyzeAsyncPatterns(code)).toEqual({
      hasAsyncTests: true,
      hasProperAsyncHandling: false,
      asyncIssues: [
        MESSAGES.MIXING_ASYNC_PATTERNS,
        MESSAGES.AWAITING_NON_PROMISE,
      ],
      recommendations: [ADVICE.NO_ASYNC_HANDLING],
    });
  });

  it('accepts a returned promise chain but advises await for Promise.resolve', () => {
    const code =
      "it('resolves the value', () => { return Promise.resolve(1).then(v => v); });";

    expect(AsyncTestAnalyzer.analyzeAsyncPatterns(code)).toEqual({
      hasAsyncTests: true,
      hasProperAsyncHandling: true,
      asyncIssues: [
        MESSAGES.PROMISE_CHAINS_WITHOUT_AWAIT,
        MESSAGES.PROMISE_WITHOUT_CATCH,
      ],
      recommendations: [ADVICE.PROMISE_WITHOUT_AWAIT],
    });
  });

  it('gives no issues and no advice for a synchronous test', () => {
    const code = "it('adds two numbers', () => { expect(1 + 1).toBe(2); });";

    expect(AsyncTestAnalyzer.analyzeAsyncPatterns(code)).toEqual({
      hasAsyncTests: false,
      hasProperAsyncHandling: false,
      asyncIssues: [],
      recommendations: [],
    });
  });
});

describe('AsyncTestAnalyzerValidationPatterns.detectAsyncIssues', () => {
  it('names each issue the code shows, in the configured order', () => {
    expect(
      AsyncTestAnalyzerValidationPatterns.detectAsyncIssues(
        'const run = async () => { await "ready"; done(); };'
      )
    ).toEqual([MESSAGES.MIXING_ASYNC_PATTERNS, MESSAGES.AWAITING_NON_PROMISE]);
  });

  it('finds nothing in code without async constructs', () => {
    expect(
      AsyncTestAnalyzerValidationPatterns.detectAsyncIssues('const a = 1;')
    ).toEqual([]);
  });

  it('does not take a watchdog timer the file clears for a wait', () => {
    expect(
      AsyncTestAnalyzerValidationPatterns.detectAsyncIssues(
        'const guard = setTimeout(() => child.kill(), 5000);\nchild.on("exit", () => clearTimeout(guard));'
      )
    ).toEqual([]);
  });

  it('reads the delay of a timer call the file cuts off', () => {
    expect(
      AsyncTestAnalyzerValidationPatterns.detectAsyncIssues(
        'setTimeout(next, 250'
      )
    ).toEqual([MESSAGES.SETTIMEOUT_WITHOUT_FAKE_TIMERS]);
  });

  it('takes a timer with an empty delay argument for a yield', () => {
    expect(
      AsyncTestAnalyzerValidationPatterns.detectAsyncIssues(
        'setTimeout(resolve, );'
      )
    ).toEqual([]);
  });
});

describe('AsyncTestAnalyzer guidance', () => {
  it('returns the recommendations as a copy the caller may change', () => {
    const first = AsyncTestAnalyzer.getAsyncTestRecommendations();
    first.push('caller note');

    const second = AsyncTestAnalyzer.getAsyncTestRecommendations();
    expect(second).toEqual([...AsyncTestAnalyzerConfiguration.RECOMMENDATIONS]);
    expect(second).not.toContain('caller note');
  });

  it('returns good and bad examples, including the done()/async mix as bad', () => {
    const patterns = AsyncTestAnalyzer.getAsyncTestPatterns();

    expect(patterns.good).toHaveLength(4);
    expect(patterns.bad.map(example => example.description)).toContain(
      'Mixing async/await with done() callback'
    );
    patterns.good.pop();
    expect(AsyncTestAnalyzer.getAsyncTestPatterns().good).toHaveLength(4);
  });
});
