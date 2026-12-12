import { parse } from "acorn";
export type Frame = {
  line: number;
  vars: Record<string, number>;
  output: number[];
};
// A deliberately narrow interpreter. Never run shared source with eval or Function.
export function trace(source: string): Frame[] {
  const tree = parse(source, { ecmaVersion: 2022, locations: true });
  const vars: Record<string, number> = Object.create(null),
    output: number[] = [],
    frames: Frame[] = [];
  const fail = () => {
    throw Error(
      "Use numeric declarations, arithmetic, assignments and console.log only.",
    );
  };
  function expr(node: any): number {
    if (node?.type === "Literal" && typeof node.value === "number")
      return node.value;
    if (node?.type === "Identifier" && Object.hasOwn(vars, node.name))
      return vars[node.name];
    if (node?.type === "UnaryExpression" && node.operator === "-")
      return -expr(node.argument);
    if (node?.type === "BinaryExpression") {
      const a = expr(node.left),
        b = expr(node.right);
      switch (node.operator) {
        case "+":
          return a + b;
        case "-":
          return a - b;
        case "*":
          return a * b;
        case "/":
          return a / b;
        case "%":
          return a % b;
      }
    }
    return fail() as never;
  }
  for (const stmt of tree.body as any[]) {
    if (stmt.type === "VariableDeclaration") {
      for (const d of stmt.declarations) {
        if (d.id.type !== "Identifier") fail();
        vars[d.id.name] = expr(d.init);
      }
    } else {
      const e = stmt.expression;
      if (
        e?.type === "AssignmentExpression" &&
        e.operator === "=" &&
        e.left.type === "Identifier"
      )
        vars[e.left.name] = expr(e.right);
      else if (
        e?.type === "CallExpression" &&
        e.callee.object?.name === "console" &&
        e.callee.property?.name === "log" &&
        e.arguments.length === 1
      )
        output.push(expr(e.arguments[0]));
      else fail();
    }
    if (frames.length >= 200) throw Error("Step through up to 200 statements.");
    frames.push({
      line: stmt.loc.start.line,
      vars: { ...vars },
      output: [...output],
    });
  }
  return frames;
}
