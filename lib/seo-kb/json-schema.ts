/**
 * Kiểm tra JSON theo tập từ khóa JSON Schema dùng trong 05-Brief.schema.json:
 * type, enum, pattern, minLength, required, properties, additionalProperties, items.
 * Dùng schema gốc làm hợp đồng; không sửa schema.
 */

export interface SchemaError {
  path: string;
  message: string;
}

type Schema = Record<string, unknown>;

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

function matchesType(value: unknown, type: string): boolean {
  const actual = typeOf(value);
  if (type === "number") return actual === "number" || actual === "integer";
  return actual === type;
}

export function validateAgainstSchema(value: unknown, schema: Schema, path = "$"): SchemaError[] {
  const errors: SchemaError[] = [];
  const types = schema.type === undefined ? null : Array.isArray(schema.type) ? (schema.type as string[]) : [schema.type as string];
  if (types && !types.some((t) => matchesType(value, t))) {
    errors.push({ path, message: `kiểu không đúng (cần ${types.join(" hoặc ")})` });
    return errors;
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((option) => JSON.stringify(option) === JSON.stringify(value))) {
    errors.push({ path, message: "giá trị không nằm trong danh sách cho phép" });
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      errors.push({ path, message: "chuỗi rỗng hoặc quá ngắn" });
    }
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern).test(value)) {
      errors.push({ path, message: "không đúng định dạng yêu cầu" });
    }
  }
  if (Array.isArray(value) && schema.items && typeof schema.items === "object") {
    value.forEach((item, index) => errors.push(...validateAgainstSchema(item, schema.items as Schema, `${path}[${index}]`)));
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const properties = (schema.properties ?? {}) as Record<string, Schema>;
    for (const key of (schema.required ?? []) as string[]) {
      if (!(key in record)) errors.push({ path: `${path}.${key}`, message: "thiếu trường bắt buộc" });
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(record)) {
        if (!(key in properties)) errors.push({ path: `${path}.${key}`, message: "trường không có trong hợp đồng" });
      }
    }
    for (const [key, sub] of Object.entries(properties)) {
      if (key in record) errors.push(...validateAgainstSchema(record[key], sub, `${path}.${key}`));
    }
  }
  return errors;
}

/**
 * Bản schema gửi cho nhà cung cấp AI (Structured Outputs). Bỏ các từ khóa mà chế độ strict không hỗ trợ
 * (minLength, pattern). Schema gốc vẫn được dùng để kiểm tra lại trên máy chủ.
 */
export function toProviderSchema(schema: Schema): Schema {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        if (key === "minLength" || key === "pattern") continue;
        out[key] = walk(value);
      }
      return out;
    }
    return node;
  };
  return walk(schema) as Schema;
}
