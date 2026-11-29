/**
 * Where a secret pattern matches in a file, and which kind of pattern it is.
 *
 * A finding names the file, the line and the kind of pattern, not the matched
 * text: no value, no start of it, no length.
 *
 * Each match is judged on its own. The pattern tables may use the /g flag;
 * every search here makes its own RegExp, so no `lastIndex` carries over
 * between matches, files or calls.
 */

/** One pattern of a secret law and the kind of secret it stands for. */
export interface SecretPattern {
  readonly kind: string;
  readonly pattern: RegExp;
}

/** A match of a secret pattern: its 1-based line and the pattern's kind. */
export interface SecretMatch {
  readonly line: number;
  readonly kind: string;
}

/** `pattern` with the g flag, as a new RegExp, for matchAll. */
const searchAll = (pattern: RegExp): RegExp =>
  new RegExp(
    pattern.source,
    pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
  );

/** `pattern` without g or y, as a new RegExp: test() then keeps no state. */
const stateless = (pattern: RegExp): RegExp =>
  new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''));

const lineAt = (content: string, index: number): number =>
  content.slice(0, index).split('\n').length;

/**
 * Every match of `patterns` in `content` that none of `excused` matches, one
 * per line and kind, in the order of `patterns`.
 */
export function secretMatches(
  content: string,
  patterns: readonly SecretPattern[],
  excused: readonly RegExp[]
): SecretMatch[] {
  const excuses = excused.map(stateless);
  const found = new Map<string, SecretMatch>();
  for (const { kind, pattern } of patterns) {
    for (const match of content.matchAll(searchAll(pattern))) {
      if (excuses.some(excuse => excuse.test(match[0]))) continue;
      const line = lineAt(content, match.index ?? 0);
      found.set(`${kind}:${line}`, { line, kind });
    }
  }
  return [...found.values()];
}

/** `file:line: kind`, and that the matched text is left out. */
export function describeSecretMatch(file: string, match: SecretMatch): string {
  return `${file}:${match.line}: ${match.kind} — the matched text is not shown`;
}
