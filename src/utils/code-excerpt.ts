/**
 * Code quoted in a finding: one line, short enough to read in a terminal.
 * Shared by the laws that name the expression they could not judge, so a
 * quote looks the same whichever law prints it.
 */

import { redactSecrets } from './security/secret-matches';

/** The longest quote, the ellipsis included. */
export const CODE_EXCERPT_LENGTH = 60;

const ELLIPSIS = '...';

/**
 * `code` with its secret-shaped parts redacted (before the cut, so a part is
 * never half shown), every whitespace run collapsed, cut to
 * CODE_EXCERPT_LENGTH with "...".
 */
export function codeExcerpt(code: string): string {
  const text = redactSecrets(code).replace(/\s+/g, ' ');
  return text.length > CODE_EXCERPT_LENGTH
    ? `${text.slice(0, CODE_EXCERPT_LENGTH - ELLIPSIS.length)}${ELLIPSIS}`
    : text;
}
