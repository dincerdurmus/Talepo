export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Schema = {
  type?: string | string[];
  enum?: Json[];
  anyOf?: Schema[];
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: Schema;
  maxLength?: number;
};
export class EngineError extends Error {
  constructor(public readonly code: string) {
    super("Analiz hizmetine ulaşılamadı.");
    this.name = "EngineError";
  }
}
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
/** Includes array items (the earlier Python pilot validator required a separate check). */
export function validateOutput(value: unknown, schema: Schema): void {
  if (schema.anyOf) {
    if (!schema.anyOf.some((branch) => {
      try { validateOutput(value, branch); return true; } catch { return false; }
    })) throw new EngineError("invalid_schema");
    return;
  }
  const type = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  const types = typeof schema.type === "string" ? [schema.type] : schema.type;
  if (types && !types.includes(type)) throw new EngineError("invalid_schema");
  if (schema.enum && !schema.enum.includes(value as Json)) throw new EngineError("invalid_schema");
  if (typeof value === "string" && schema.maxLength !== undefined && [...value].length > schema.maxLength) throw new EngineError("invalid_schema");
  if (Array.isArray(value) && schema.items) value.forEach((item) => validateOutput(item, schema.items!));
  if (object(value)) {
    const props = schema.properties ?? {};
    if (schema.required?.some((key) => !Object.hasOwn(value, key))) throw new EngineError("invalid_schema");
    if (schema.additionalProperties === false && Object.keys(value).some((key) => !Object.hasOwn(props, key))) throw new EngineError("invalid_schema");
    for (const [key, child] of Object.entries(props)) if (Object.hasOwn(value, key)) validateOutput(value[key], child);
  }
}
/** JSON.parse alone silently accepts repeated object keys. Reject them before accepting a model result. */
export function parseModelJson(text: string): Json {
  let i = 0;
  const ws = () => { while (/\s/.test(text[i] ?? "") && i < text.length) i++; };
  function str(): string {
    const start = i++;
    while (i < text.length) {
      if (text[i] === "\\") { i += 2; continue; }
      if (text[i++] === '"') return JSON.parse(text.slice(start, i)) as string;
    }
    throw new EngineError("invalid_json");
  }
  function value(depth = 0): Json {
    if (depth > 40) throw new EngineError("invalid_json");
    ws();
    if (text[i] === '"') return str();
    if (text[i] === "{") {
      i++; ws(); const result: Record<string, Json> = Object.create(null);
      if (text[i] === "}") { i++; return result; }
      while (i < text.length) {
        ws(); if (text[i] !== '"') throw new EngineError("invalid_json");
        const key = str(); if (Object.hasOwn(result, key)) throw new EngineError("duplicate_json_key");
        ws(); if (text[i++] !== ":") throw new EngineError("invalid_json");
        result[key] = value(depth + 1); ws();
        if (text[i] === "}") { i++; return result; }
        if (text[i++] !== ",") throw new EngineError("invalid_json");
      }
    } else if (text[i] === "[") {
      i++; ws(); const result: Json[] = [];
      if (text[i] === "]") { i++; return result; }
      while (i < text.length) {
        result.push(value(depth + 1)); ws();
        if (text[i] === "]") { i++; return result; }
        if (text[i++] !== ",") throw new EngineError("invalid_json");
      }
    } else {
      const match = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(i));
      if (match) { i += match[0].length; const parsed: Json = JSON.parse(match[0]); if (typeof parsed === "number" && !Number.isFinite(parsed)) throw new EngineError("invalid_json"); return parsed; }
    }
    throw new EngineError("invalid_json");
  }
  try { const result = value(); ws(); if (i !== text.length) throw new EngineError("invalid_json"); return result; }
  catch (error) { if (error instanceof EngineError) throw error; throw new EngineError("invalid_json"); }
}
