type Value = string | number | boolean;
type Node = { type: "value"; value: Value } | { type: "call"; name: string; args: Node[] } | { type: "binary"; op: string; left: Node; right: Node } | { type: "unary"; op: string; child: Node };

// Parse a deliberately small spreadsheet language; never execute formula text as code.
export function evaluateFormula(input: string, date: Date, field: (name: string) => string, validateOnly = false): string {
  if (input.length > 1000) throw Error("Formula is too long (maximum 1,000 characters).");
  const text = input.trim().replace(/^=/, "");
  const tokens = text.match(/"(?:[^"]|"")*"|(?:\d+(?:\.\d+)?)|[A-Za-z_][A-Za-z_0-9]*|<>|<=|>=|[=<>+*/(),-]|\S/g) || [];
  let at = 0;
  const precedence: Record<string, number> = { "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "+": 2, "-": 2, "*": 3, "/": 3 };
  const parse = (min = 0, depth = 0): Node => {
    if (depth > 30) throw Error("Formula is too deeply nested.");
    const token = tokens[at++];
    if (!token) throw Error("Formula is incomplete.");
    let node: Node;
    if (token === "+" || token === "-") node = { type: "unary", op: token, child: parse(4, depth + 1) };
    else if (token === "(") { node = parse(0, depth + 1); if (tokens[at++] !== ")") throw Error("Missing closing parenthesis."); }
    else if (token.startsWith('"')) node = { type: "value", value: token.slice(1, -1).replace(/""/g, '"') };
    else if (/^\d/.test(token)) node = { type: "value", value: Number(token) };
    else if (/^[A-Za-z_]/.test(token) && tokens[at] === "(") {
      at++; const args: Node[] = [];
      if (tokens[at] !== ")") { do { args.push(parse(0, depth + 1)); if (tokens[at] !== ",") break; at++; } while (true); }
      if (tokens[at++] !== ")") throw Error("Missing closing parenthesis.");
      node = { type: "call", name: token.toUpperCase(), args };
    } else if (/^(TRUE|FALSE)$/i.test(token)) node = { type: "value", value: /^TRUE$/i.test(token) };
    else throw Error(`Unexpected ${token}. Use quotes around text.`);
    while (precedence[tokens[at]] && precedence[tokens[at]] >= min) { const op = tokens[at++]; node = { type: "binary", op, left: node, right: parse(precedence[op] + 1, depth + 1) }; }
    return node;
  };
  const root = parse();
  if (at !== tokens.length) throw Error(`Unexpected ${tokens[at]}.`);
  const signatures: Record<string, [number, number]> = { IF: [3, 3], TODAY: [0, 0], FIELD: [1, 1], AND: [1, 20], OR: [1, 20], WEEKDAY: [1, 2], DAY: [1, 1], MONTH: [1, 1], YEAR: [1, 1], TEXT: [2, 2] };
  const validate = (node: Node): void => {
    if (node.type === "call") { const limits = signatures[node.name]; if (!limits) throw Error(`Unknown function ${node.name}.`); if (node.args.length < limits[0] || node.args.length > limits[1]) throw Error(`${node.name} has the wrong number of arguments.`); node.args.forEach(validate); }
    else if (node.type === "binary") { validate(node.left); validate(node.right); }
    else if (node.type === "unary") validate(node.child);
  };
  validate(root);
  if (validateOnly) return "";
  const number = (v: Value) => { if (typeof v !== "number" || !Number.isFinite(v)) throw Error("Expected a number or date."); return v; };
  const utcDate = (v: Value) => { const d = new Date((number(v) - 25569) * 86400000); if (Number.isNaN(d.getTime())) throw Error("Invalid date."); return d; };
  const evalNode = (node: Node): Value => {
    if (node.type === "value") return node.value;
    if (node.type === "unary") return (node.op === "-" ? -1 : 1) * number(evalNode(node.child));
    if (node.type === "binary") {
      const a = evalNode(node.left), b = evalNode(node.right);
      if (node.op === "=") return String(a).toLowerCase() === String(b).toLowerCase();
      if (node.op === "<>") return String(a).toLowerCase() !== String(b).toLowerCase();
      if (node.op === ">") return number(a) > number(b);
      if (node.op === "<") return number(a) < number(b);
      if (node.op === ">=") return number(a) >= number(b);
      if (node.op === "<=") return number(a) <= number(b);
      if (node.op === "+") return number(a) + number(b);
      if (node.op === "-") return number(a) - number(b);
      if (node.op === "*") return number(a) * number(b);
      if (number(b) === 0) throw Error("Cannot divide by zero.");
      return number(a) / number(b);
    }
    const { name, args } = node;
    const arity = (min: number, max = min) => { if (args.length < min || args.length > max) throw Error(`${name} expects ${min === max ? min : `${min}–${max}`} arguments.`); };
    if (name === "IF") { arity(3); return evalNode(args[0]) ? evalNode(args[1]) : evalNode(args[2]); }
    if (name === "TODAY") { arity(0); return date.getTime() / 86400000 + 25569; }
    if (name === "FIELD") { arity(1); return field(String(evalNode(args[0]))); }
    if (name === "AND" || name === "OR") { arity(1, 20); return name === "AND" ? args.every((arg) => Boolean(evalNode(arg))) : args.some((arg) => Boolean(evalNode(arg))); }
    if (name === "WEEKDAY") { arity(1, 2); const day = utcDate(evalNode(args[0])).getUTCDay(); const mode = args[1] ? number(evalNode(args[1])) : 1; if (mode !== 1 && mode !== 2) throw Error("WEEKDAY supports 1 (Sunday first) or 2 (Monday first)."); return mode === 2 ? (day + 6) % 7 + 1 : day + 1; }
    if (["DAY", "MONTH", "YEAR"].includes(name)) { arity(1); const d = utcDate(evalNode(args[0])); return name === "DAY" ? d.getUTCDate() : name === "MONTH" ? d.getUTCMonth() + 1 : d.getUTCFullYear(); }
    if (name === "TEXT") { arity(2); const d = utcDate(evalNode(args[0])); const format = String(evalNode(args[1])).toLowerCase(); const opts: Record<string, Intl.DateTimeFormatOptions> = { dddd: { weekday: "long" }, ddd: { weekday: "short" }, mmmm: { month: "long" }, mmm: { month: "short" }, "mmmm d, yyyy": { month: "long", day: "numeric", year: "numeric" } }; if (!opts[format]) throw Error("TEXT supports dddd, ddd, mmmm, mmm, or mmmm d, yyyy."); return new Intl.DateTimeFormat("en-US", { ...opts[format], timeZone: "UTC" }).format(d); }
    throw Error(`Unknown function ${name}.`);
  };
  return String(evalNode(root));
}
