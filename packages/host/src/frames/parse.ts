import { parseSync } from "oxc-parser";
import type { Expression, ObjectExpression, Program } from "oxc-parser";
import { MAX_FRAME_SIZE, MIN_FRAME_SIZE, type Viewport } from "@matter/protocol";

/** What Matter can learn about one frame by reading the source, without running it. */
export interface ParsedFrame {
  exportName: string;
  /** The `name` property, when it is a plain string. */
  name?: string;
  /** The `viewport` property, when both sides are plain numbers. */
  viewport?: Viewport;
}

export interface ParsedFramesFile {
  /** `title` from the default export, when it is a plain string. */
  title?: string;
  frames: ParsedFrame[];
  /** Syntax errors. When there are any, `frames` is empty. */
  errors: string[];
}

/**
 * Read a frames file and list the frames it exports.
 *
 * A frame is a named export that is either a component (a function or class)
 * or an object with a `render` function:
 *
 *     export const Mobile = {
 *       name: "Sign in, mobile",
 *       viewport: { width: 390, height: 844 },
 *       render: () => <SignIn />,
 *     };
 *
 * Only literal values are read. Anything computed is ignored here and falls
 * back to a default, because the host never executes project code.
 */
export function parseFramesFile(filename: string, source: string): ParsedFramesFile {
  const result = parseSync(filename, source, { sourceType: "module" });
  const errors = result.errors.filter((error) => error.severity === "Error");
  if (errors.length > 0) {
    return { frames: [], errors: errors.map((error) => error.message) };
  }

  const program = result.program;
  const locals = collectTopLevelValues(program);
  const frames: ParsedFrame[] = [];
  let title: string | undefined;

  const addFrame = (exportName: string, value: LocalValue | undefined) => {
    if (exportName === "default" || value?.kind === "other") return;
    frames.push(describeFrame(exportName, value));
  };

  for (const node of program.body) {
    if (node.type === "ExportDefaultDeclaration") {
      const object = asObject(node.declaration as Expression);
      title = object ? readString(object, "title") : undefined;
      continue;
    }
    if (node.type !== "ExportNamedDeclaration" || node.exportKind === "type") continue;

    const declaration = node.declaration;
    if (declaration?.type === "FunctionDeclaration" || declaration?.type === "ClassDeclaration") {
      if (declaration.id) addFrame(declaration.id.name, { kind: "component" });
    } else if (declaration?.type === "VariableDeclaration") {
      for (const declarator of declaration.declarations) {
        if (declarator.id.type === "Identifier") {
          addFrame(declarator.id.name, classify(declarator.init));
        }
      }
    }

    for (const specifier of node.specifiers) {
      if (specifier.exportKind === "type") continue;
      const exported = moduleExportName(specifier.exported);
      // A re-export from another file cannot be inspected here. Trust it.
      const value = node.source ? undefined : locals.get(moduleExportName(specifier.local));
      addFrame(exported, node.source ? { kind: "component" } : value);
    }
  }

  return title === undefined ? { frames, errors: [] } : { title, frames, errors: [] };
}

type LocalValue =
  | { kind: "component" }
  | { kind: "object"; object: ObjectExpression }
  /** A value that is clearly not a frame, such as a string or an array of fixtures. */
  | { kind: "other" };

function collectTopLevelValues(program: Program): Map<string, LocalValue> {
  const locals = new Map<string, LocalValue>();
  for (const node of program.body) {
    if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") {
      if (node.id) locals.set(node.id.name, { kind: "component" });
    } else if (node.type === "VariableDeclaration") {
      for (const declarator of node.declarations) {
        if (declarator.id.type === "Identifier") {
          locals.set(declarator.id.name, classify(declarator.init));
        }
      }
    }
  }
  return locals;
}

function classify(init: Expression | null | undefined): LocalValue {
  const expression = init ? unwrap(init) : null;
  if (!expression) return { kind: "other" };
  switch (expression.type) {
    case "ArrowFunctionExpression":
    case "FunctionExpression":
    case "ClassExpression":
      return { kind: "component" };
    case "ObjectExpression":
      return hasProperty(expression, "render") ? { kind: "object", object: expression } : { kind: "other" };
    case "Literal":
    case "TemplateLiteral":
    case "ArrayExpression":
      return { kind: "other" };
    default:
      // Calls such as `memo(...)` or `forwardRef(...)`. Assume a component.
      return { kind: "component" };
  }
}

function describeFrame(exportName: string, value: LocalValue | undefined): ParsedFrame {
  const frame: ParsedFrame = { exportName };
  if (value?.kind !== "object") return frame;

  const name = readString(value.object, "name");
  if (name) frame.name = name;

  const viewportObject = readObject(value.object, "viewport");
  if (viewportObject) {
    const width = readNumber(viewportObject, "width");
    const height = readNumber(viewportObject, "height");
    if (isFrameSize(width) && isFrameSize(height)) frame.viewport = { width, height };
  }
  return frame;
}

function isFrameSize(value: number | undefined): value is number {
  return value !== undefined && Number.isInteger(value) && value >= MIN_FRAME_SIZE && value <= MAX_FRAME_SIZE;
}

/** Strip TypeScript-only wrappers such as `as const` and `satisfies Frame`. */
function unwrap(expression: Expression): Expression {
  let current = expression;
  while (
    current.type === "TSAsExpression" ||
    current.type === "TSSatisfiesExpression" ||
    current.type === "TSNonNullExpression" ||
    current.type === "ParenthesizedExpression"
  ) {
    current = current.expression;
  }
  return current;
}

function asObject(expression: Expression | null | undefined): ObjectExpression | undefined {
  const unwrapped = expression ? unwrap(expression) : undefined;
  return unwrapped?.type === "ObjectExpression" ? unwrapped : undefined;
}

function findProperty(object: ObjectExpression, key: string): Expression | undefined {
  for (const property of object.properties) {
    if (property.type !== "Property" || property.computed) continue;
    const name =
      property.key.type === "Identifier"
        ? property.key.name
        : property.key.type === "Literal" && typeof property.key.value === "string"
          ? property.key.value
          : undefined;
    if (name === key) return unwrap(property.value as Expression);
  }
  return undefined;
}

function hasProperty(object: ObjectExpression, key: string): boolean {
  return findProperty(object, key) !== undefined;
}

function readString(object: ObjectExpression, key: string): string | undefined {
  const value = findProperty(object, key);
  if (value?.type === "Literal" && typeof value.value === "string") {
    const trimmed = value.value.trim();
    return trimmed === "" ? undefined : trimmed;
  }
  return undefined;
}

function readNumber(object: ObjectExpression, key: string): number | undefined {
  const value = findProperty(object, key);
  return value?.type === "Literal" && typeof value.value === "number" ? value.value : undefined;
}

function readObject(object: ObjectExpression, key: string): ObjectExpression | undefined {
  return asObject(findProperty(object, key));
}

function moduleExportName(node: { type: string; name?: string; value?: unknown }): string {
  return node.type === "Identifier" ? (node.name ?? "") : String(node.value ?? "");
}
