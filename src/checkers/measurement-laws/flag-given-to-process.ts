import type * as TS from 'typescript';

/** A property whose string value a tool runs as a command. */
const COMMAND_KEY = /^(?:command|cmd|scripts?|start|serve|server|run|exec)$/i;
/** A variable that holds a command line. */
const COMMAND_NAME = /cmd|command|script|server|serve|start/i;
/** The functions a test runner declares tests and suites with. */
const TEST_FUNCTION = new Set([
  'it',
  'test',
  'describe',
  'context',
  'suite',
  'bench',
]);

/**
 * Whether a command-line flag in a JS/TS file is given to a process (#559).
 *
 * In JS/TS a flag such as `--host 127.0.0.1` can only be a string, and a
 * string is many things: a command a tool runs, the title of a test, a line
 * of a fixture. The flag is a server bind only where its string is given to
 * a process:
 *
 * - the value of a property named like a command (`command`, `cmd`,
 *   `script(s)`, `start`, `serve`, `server`, `run`, `exec`), as Playwright's
 *   `webServer.command`, or a value in a `scripts` object;
 * - an argument of a call (`execSync('…')`, `spawn('sh', ['-c', '…'])`),
 *   unless the call declares a test or a suite (`it('…')`, `describe.each`);
 * - the initializer of a variable named like a command (`const cmd = '…'`).
 *
 * Strings joined with `+`, in parentheses, or a template literal count as
 * one. A flag in a comment is in no string, so it is not a bind either.
 */
export class FlagGivenToProcess {
  /**
   * The offsets in `content` whose string is given to a process, out of
   * `offsets` (each the start of a flag).
   */
  static givenOffsets(
    ts: typeof TS,
    content: string,
    fileName: string,
    offsets: readonly number[]
  ): Set<number> {
    const source = ts.createSourceFile(
      fileName,
      content,
      ts.ScriptTarget.Latest,
      true
    );
    const given = new Set<number>();
    for (const offset of offsets) {
      const literal = this.innermostString(ts, source, offset);
      if (literal && this.isGiven(ts, this.outermost(ts, literal))) {
        given.add(offset);
      }
    }
    return given;
  }

  /** The innermost string literal or template literal around `offset`. */
  private static innermostString(
    ts: typeof TS,
    source: TS.SourceFile,
    offset: number
  ): TS.Node | null {
    let found: TS.Node | null = null;
    const visit = (node: TS.Node): void => {
      if (offset < node.getStart(source) || offset >= node.getEnd()) return;
      if (
        ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateExpression(node)
      ) {
        found = node;
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
  }

  /** The whole string expression: up through `+` and parentheses. */
  private static outermost(ts: typeof TS, node: TS.Node): TS.Node {
    let current = node;
    for (;;) {
      const parent = current.parent;
      const joined =
        ts.isBinaryExpression(parent) &&
        parent.operatorToken.kind === ts.SyntaxKind.PlusToken;
      if (!joined && !ts.isParenthesizedExpression(parent)) return current;
      current = parent;
    }
  }

  private static isGiven(ts: typeof TS, node: TS.Node): boolean {
    const parent = node.parent;
    if (ts.isPropertyAssignment(parent) && parent.initializer === node) {
      return (
        COMMAND_KEY.test(this.keyName(ts, parent.name)) ||
        this.inScriptsObject(ts, parent)
      );
    }
    if (ts.isCallExpression(parent)) {
      return parent.arguments.includes(node as TS.Expression)
        ? !this.isTestCall(ts, parent)
        : false;
    }
    if (ts.isArrayLiteralExpression(parent)) {
      const call = parent.parent;
      return (
        ts.isCallExpression(call) &&
        call.arguments.includes(parent) &&
        !this.isTestCall(ts, call)
      );
    }
    if (ts.isVariableDeclaration(parent) && parent.initializer === node) {
      return (
        ts.isIdentifier(parent.name) && COMMAND_NAME.test(parent.name.text)
      );
    }
    return false;
  }

  /** A property of an object that is the value of a `scripts` key. */
  private static inScriptsObject(
    ts: typeof TS,
    property: TS.PropertyAssignment
  ): boolean {
    const owner = property.parent.parent;
    return (
      ts.isPropertyAssignment(owner) &&
      this.keyName(ts, owner.name) === 'scripts'
    );
  }

  private static keyName(ts: typeof TS, name: TS.PropertyName): string {
    return ts.isIdentifier(name) ||
      ts.isStringLiteral(name) ||
      ts.isNoSubstitutionTemplateLiteral(name)
      ? name.text
      : '';
  }

  /** A call whose callee starts at `it`, `test`, `describe` … (`it.each([…])(…)` too). */
  private static isTestCall(ts: typeof TS, call: TS.CallExpression): boolean {
    let callee: TS.Node = call.expression;
    for (;;) {
      if (ts.isPropertyAccessExpression(callee)) callee = callee.expression;
      else if (ts.isCallExpression(callee)) callee = callee.expression;
      else if (ts.isTaggedTemplateExpression(callee)) callee = callee.tag;
      else break;
    }
    return ts.isIdentifier(callee) && TEST_FUNCTION.has(callee.text);
  }
}
