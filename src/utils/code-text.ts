import { loadTypeScript, parserUnavailable } from './react/tsx-source';
import { parseInput } from './vue/vue-sfc';

/**
 * Strip COMMENTS from source text, so a pattern search sees code, not prose.
 *
 * A recurring false-positive class: a detector greps raw file text for a token
 * (`[innerHTML]`, `interval(`, `eval(`), so the token fires from a `// comment`
 * explaining why it was removed. A consumer who did the right thing — deleted
 * the risky call, left a note — is then failed for the note. FE hit exactly
 * this: after removing an `[innerHTML]` binding, the word in a code comment
 * still raised an XSS error.
 *
 * Comments only — NOT string literals. In Angular an inline `template: '<div
 * [innerHTML]="x">'` is a string, but it is a REAL sink that must still be
 * detected; blanking string contents would hide it. Comments are unambiguously
 * not code; strings are not. (A token merely mentioned in a plain data string is
 * a rarer, residual false positive we accept rather than regress template
 * detection.)
 *
 * Regex-based, not a parser: the usual imperfection applies (a `/*` sequence
 * inside a string can be mis-stripped). That is the same tradeoff every strip
 * helper in this codebase already makes, and the right one for a presence check.
 */
export class CodeText {
  private static readonly BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
  /** A line comment, not the `//` of a URL's `://`. */
  private static readonly LINE_COMMENT = /(^|[^:])\/\/[^\n]*/g;
  private static readonly HTML_COMMENT = /<!--[\s\S]*?-->/g;

  static stripComments(content: string): string {
    return content
      .replace(this.BLOCK_COMMENT, ' ')
      .replace(this.LINE_COMMENT, '$1')
      .replace(this.HTML_COMMENT, ' ');
  }

  /** The line breaks in `text`, and nothing else. */
  private static lineBreaks(text: string): string {
    return (text.match(/\n/g) ?? []).join('');
  }

  /**
   * As stripComments, but a block or HTML comment becomes a space followed
   * by the line breaks it spans, so every line keeps its number. A line
   * comment ends before its line break and needs nothing more.
   */
  private static stripCommentsKeepingLines(content: string): string {
    const blank = (comment: string): string => ` ${this.lineBreaks(comment)}`;
    return content
      .replace(this.BLOCK_COMMENT, blank)
      .replace(this.LINE_COMMENT, '$1')
      .replace(this.HTML_COMMENT, blank);
  }

  /**
   * Strip comments AND blank string/template-literal contents — a keyword-in-a-
   * string is text, not code. Use this ONLY for presence checks where a string is
   * never a legitimate hit (an `interval(` inside a service is never a real timer;
   * a `signalStore(` inside a string is never a real store) — NOT where a string
   * can be a real sink (e.g. an Angular inline `template:` string, which must keep
   * its content — those callers use stripComments). Not line-accurate: string
   * quotes are kept but their contents are blanked; use a preserving strip when
   * line numbers matter.
   */
  static stripCommentsAndStrings(content: string): string {
    return this.stripComments(content).replace(
      /'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g,
      '""'
    );
  }

  /**
   * The same result, with the string literals found by the TypeScript parser
   * instead of a regex. The regex loses its place on nested quotes — a
   * template literal holding `"it('…')"` — and from there reads code as text
   * and text as code; a test file that keeps fixtures as source strings is
   * exactly that shape. Strings are blanked first (from the parse, so a `//`
   * or a quote inside one cannot mislead), then comments are stripped.
   *
   * Without a loadable `typescript` it throws instead of falling back to the
   * regex (#427): that fallback made an error law's result depend on the
   * machine — the regex read strings in detector tests as code and failed a
   * project that passes with the parser — and said nothing. A law that needs
   * this checks `loadTypeScript` first and reports its files as not read; a
   * caller that forgets ends in the law's error result, never in a silent
   * second opinion.
   */
  static codeOnly(
    fileContent: string,
    file = 'file.tsx',
    projectRoot = process.cwd()
  ): string {
    const ts = loadTypeScript(projectRoot);
    if (!ts) throw new Error(parserUnavailable(projectRoot, 'the files'));
    // A .vue file is read as its script view, by its lang (#607).
    const { fileName, text: content } = parseInput(file, fileContent);
    const source = ts.createSourceFile(
      fileName,
      content,
      ts.ScriptTarget.Latest,
      true
    );
    const ranges: Array<[number, number]> = [];
    const visit = (node: import('typescript').Node): void => {
      if (
        ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node) ||
        ts.isRegularExpressionLiteral(node)
      ) {
        ranges.push([node.getStart(source), node.getEnd()]);
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    let blanked = content;
    for (const [start, end] of ranges.reverse()) {
      // Keep the line breaks a literal spans, so later line numbers hold.
      const newlines = this.lineBreaks(blanked.slice(start, end));
      blanked = `${blanked.slice(0, start)}""${newlines}${blanked.slice(end)}`;
    }
    // And the line breaks a comment spans: a caller reads the result line
    // by line (Test Server Loopback Address Match looks a bind up on its
    // line), and a multi-line JSDoc above would shift every later line.
    return this.stripCommentsKeepingLines(blanked);
  }
}
