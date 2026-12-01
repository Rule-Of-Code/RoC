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
    if (ts.isPropertyAssignment(parent)) {
      return this.isCommandProperty(ts, parent, node);
    }
    if (ts.isCallExpression(parent))
      return this.isCallArgument(ts, parent, node);
    if (ts.isArrayLiteralExpression(parent)) {
      return (
        ts.isCallExpression(parent.parent) &&
        this.isCallArgument(ts, parent.parent, parent)
      );
    }
    if (ts.isVariableDeclaration(parent)) {
      return this.isCommandVariable(ts, parent, node);
    }
    return false;
  }

  /** The value of a command-like property, or of any key under `scripts`. */
  private static isCommandProperty(
    ts: typeof TS,
    property: TS.PropertyAssignment,
    node: TS.Node
  ): boolean {
    if (property.initializer !== node) return false;
    return (
      COMMAND_KEY.test(this.keyName(ts, property.name)) ||
      this.inScriptsObject(ts, property)
    );
  }

  /** An argument of a call that does not declare a test or a suite. */
  private static isCallArgument(
    ts: typeof TS,
    call: TS.CallExpression,
    node: TS.Node
  ): boolean {
    return (
      call.arguments.includes(node as TS.Expression) &&
      !this.isTestCall(ts, call)
    );
  }

  /** The initializer of a variable named like a command. */
  private static isCommandVariable(
    ts: typeof TS,
    declaration: TS.VariableDeclaration,
    node: TS.Node
  ): boolean {
    return (
      declaration.initializer === node &&
      ts.isIdentifier(declaration.name) &&
      COMMAND_NAME.test(declaration.name.text)
    );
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
