/** Split wikitext template arguments without splitting nested templates or links. */
export function splitArguments(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (let index = 0; index < text.length; index += 1) {
    const pair = text.slice(index, index + 2);
    if (pair === "{{" || pair === "[[") {
      depth += 1;
      current += pair;
      index += 1;
    } else if ((pair === "}}" || pair === "]]") && depth > 0) {
      depth -= 1;
      current += pair;
      index += 1;
    } else if (text[index] === "|" && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += text.charAt(index);
    }
  }
  parts.push(current);
  return parts;
}

/** Explicit color branch of a Locationcolor #switch, including grouped cases. */
export function switchValue(template: string, key: string): string | null {
  const expression = template.split("<noinclude>")[0]?.trim() ?? "";
  if (!expression.startsWith("{{#switch:") || !expression.endsWith("}}")) {
    throw new Error("Expected Locationcolor switch expression");
  }
  const [, ...branches] = splitArguments(expression.slice("{{#switch:".length, -2));
  const names: string[] = [];
  for (const branch of branches) {
    const equals = branch.indexOf("=");
    if (equals === -1) {
      names.push(branch.trim());
      continue;
    }
    names.push(branch.slice(0, equals).trim());
    if (names.includes(key)) return branch.slice(equals + 1).trim();
    names.length = 0;
  }
  return null;
}
