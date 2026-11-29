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

/** The secret patterns: No Secrets in Code reads all, Environment Variables Policy a subset. */
export const SECRET_PATTERNS: readonly SecretPattern[] = [
  {
    kind: 'api key assignment',
    pattern: /api[_-]?key\s*[=:]\s*["'][^"']{10,}["']/gi,
  },
  {
    kind: 'password assignment',
    pattern: /password\s*[=:]\s*["'][^"']{5,}["']/gi,
  },
  {
    kind: 'secret assignment',
    pattern: /secret\s*[=:]\s*["'][^"']{10,}["']/gi,
  },
  {
    kind: 'token assignment',
    pattern: /token\s*[=:]\s*["'][^"']{20,}["']/gi,
  },
  {
    kind: 'private key assignment',
    pattern: /private[_-]?key\s*[=:]\s*["'][^"']{20,}["']/gi,
  },
  {
    kind: 'access token assignment',
    pattern: /access[_-]?token\s*[=:]\s*["'][^"']{20,}["']/gi,
  },
  { kind: 'bearer token', pattern: /bearer\s+[a-zA-Z0-9_-]{20,}/gi },
  // Specific service patterns
  { kind: 'Google API key', pattern: /AIza[0-9A-Za-z\\-_]{35}/gi },
  { kind: 'OpenAI key', pattern: /sk-[a-zA-Z0-9]{20,50}/gi },
  { kind: 'GitHub token', pattern: /ghp_[a-zA-Z0-9]{36}/gi },
  {
    kind: 'Slack token',
    pattern: /xoxb-[0-9]{12}-[0-9]{12}-[a-zA-Z0-9]{24}/gi,
  },
];

/** What a secret-shaped part of a quoted text is replaced with. */
export const REDACTED = '<redacted>';

/** The user and password of a URL: `scheme://user:pass@`. */
const URL_USERINFO = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/?#@'"`]+@/gi;

/** The value of a query parameter whose name ends in key, token, secret, password, signature, sig or auth. */
const SECRET_QUERY_VALUE =
  /([?&;][\w.-]*?(?:key|token|secret|password|signature|sig|auth)=)[^&#\s'"`)]+/gi;

/** A secret pattern's match with the value replaced: the name and quotes, or "Bearer", are kept. */
const redactMatch = (match: string): string => {
  const bearer = /^bearer\s+/i.exec(match);
  if (bearer) return `${bearer[0]}${REDACTED}`;
  const quoted = /^([^"']*["'])[^"']*(["'])$/.exec(match);
  return quoted ? `${quoted[1]}${REDACTED}${quoted[2]}` : REDACTED;
};

/**
 * `text` with the parts shaped like a secret replaced by <redacted>: the
 * userinfo of a URL, the value of a query parameter named like a key, token,
 * secret, password, signature, sig or auth, and a match of SECRET_PATTERNS.
 * A text without such a part is returned as it is. For laws that quote an
 * expression or a URL in a finding.
 */
export function redactSecrets(text: string): string {
  let out = text
    .replace(URL_USERINFO, `$1${REDACTED}@`)
    .replace(SECRET_QUERY_VALUE, `$1${REDACTED}`);
  for (const { pattern } of SECRET_PATTERNS) {
    out = out.replace(searchAll(pattern), redactMatch);
  }
  return out;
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
