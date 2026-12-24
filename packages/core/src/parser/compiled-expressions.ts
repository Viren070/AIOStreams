import { Parser, type ParserOptions } from 'expr-eval-fork';

interface Token {
  type: string;
  value: unknown;
}

type Named = Record<string, any>;
type Operators = Parser & {
  binaryOps: Named;
  isOperatorEnabled(name: string): boolean;
};
type Compiled = (scope: { consts: Named; functions: Named }) => any;

class ConstReference {
  constructor(readonly name: string) {}
}

const PROTOTYPE = /^__proto__|prototype|constructor$/;
const MAX_EXPRESSIONS = 2000;
const expressions = new Map<string, Compiled | null>();

const isRegistered = (fn: unknown, functions: Named) =>
  Object.values(functions).includes(fn);

function lookUp(name: string, parser: Operators): Compiled {
  if (PROTOTYPE.test(name)) {
    return () => {
      throw new Error('prototype access detected');
    };
  }
  const operator =
    name in parser.unaryOps && parser.isOperatorEnabled(name)
      ? parser.unaryOps[name]
      : undefined;
  return ({ functions }) => {
    if (name in functions) return functions[name];
    if (operator) return operator;
    throw new Error(`undefined variable: ${name}`);
  };
}

function member(object: Compiled, name: string): Compiled {
  return (scope) => {
    const target = object(scope);
    if (PROTOTYPE.test(name))
      throw new Error('prototype access detected in MEMBER');
    const value = target[name];
    if (
      typeof target === 'object' &&
      typeof value === 'function' &&
      !isRegistered(value, scope.functions)
    ) {
      throw new Error('Is not an allowed function in MEMBER.');
    }
    return value;
  };
}

function call(callee: Compiled, name: string | null, args: Compiled[]) {
  const compiled: Compiled = (scope) => {
    const fn = callee(scope);
    const values = args.map((arg) => arg(scope));
    if (
      !(name !== null && Object.hasOwn(scope.functions, name)) &&
      !isRegistered(fn, scope.functions)
    ) {
      throw new Error('Is not an allowed function.');
    }
    return fn(...values);
  };
  return compiled;
}

function binary(operator: string, parser: Operators, a: Compiled, b: Compiled) {
  const compiled: Record<string, Compiled> = {
    and: (scope) => (a(scope) ? !!b(scope) : false),
    or: (scope) => (a(scope) ? true : !!b(scope)),
  };
  const apply = parser.binaryOps[operator];
  return compiled[operator] ?? ((scope) => apply(a(scope), b(scope)));
}

function compile(tokens: Token[], parser: Operators): Compiled | null {
  const stack: Compiled[] = [];
  const names = new Map<Compiled, string>();
  for (const { type, value } of tokens) {
    if (type === 'INUMBER') {
      stack.push(
        value instanceof ConstReference
          ? ({ consts }) => consts[value.name] ?? 0
          : () => value
      );
    } else if (type === 'IVAR') {
      const found = lookUp(value as string, parser);
      names.set(found, value as string);
      stack.push(found);
    } else if (type === 'IEXPR') {
      const inner = compile(value as Token[], parser);
      if (!inner) return null;
      stack.push(inner);
    } else if (type === 'IOP1') {
      const a = stack.pop()!;
      const apply = parser.unaryOps[value as string];
      stack.push((scope) => apply(a(scope)));
    } else if (type === 'IOP2' && value !== '=') {
      const b = stack.pop()!;
      const a = stack.pop()!;
      stack.push(binary(value as string, parser, a, b));
    } else if (type === 'IOP3') {
      const no = stack.pop()!;
      const yes = stack.pop()!;
      const condition = stack.pop()!;
      stack.push((scope) => (condition(scope) ? yes(scope) : no(scope)));
    } else if (type === 'IFUNCALL') {
      const args = stack.splice(stack.length - (value as number));
      const callee = stack.pop()!;
      stack.push(call(callee, names.get(callee) ?? null, args));
    } else if (type === 'IMEMBER') {
      stack.push(member(stack.pop()!, value as string));
    } else if (type === 'IARRAY') {
      const items = stack.splice(stack.length - (value as number));
      stack.push((scope) => items.map((item) => item(scope)));
    } else {
      return null;
    }
  }
  const [result] = stack;
  if (stack.length !== 1) return null;
  return (scope) => {
    const value = result(scope);
    return value === 0 ? 0 : value;
  };
}

function compileText(
  text: string,
  options: ParserOptions,
  constNames: string[]
): Compiled | null {
  const parser = new Parser(options) as Operators;
  // The library copies a constant's value into what it parses.
  parser.consts = Object.fromEntries(
    constNames.map((name) => [name, new ConstReference(name)])
  );
  try {
    const { tokens } = parser.parse(text) as unknown as { tokens: Token[] };
    return compile(tokens, parser);
  } catch {
    return null;
  }
}

export function evaluateCompiled(
  parser: Parser,
  text: string,
  options: ParserOptions
): unknown {
  const constNames = Object.keys(parser.consts);
  const key = `${constNames.join()}|${text}`;
  let compiled = expressions.get(key);
  if (compiled === undefined) {
    compiled = compileText(text, options, constNames);
    if (expressions.size >= MAX_EXPRESSIONS)
      expressions.delete(expressions.keys().next().value!);
  } else {
    expressions.delete(key);
  }
  expressions.set(key, compiled);
  return compiled ? compiled(parser) : parser.evaluate(text);
}
