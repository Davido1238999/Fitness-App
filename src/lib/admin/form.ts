/* FormData parsing for admin Server Actions. Pure (no I/O), unit-tested. */

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** Null-prototype dictionary: a key such as "toString" is plain data, never an inherited member. */
function dict(): Record<string, unknown> {
  return Object.create(null) as Record<string, unknown>;
}

/**
 * FormData → plain object. Repeated keys become arrays; "a.b" keys become nested objects.
 * Field names come from the browser, so every level is a null-prototype object and any
 * field whose path contains __proto__, constructor or prototype is dropped (no prototype pollution).
 */
export function formToObject(fd: FormData): Record<string, unknown> {
  const out = dict();
  for (const [key, value] of fd.entries()) {
    if (key.startsWith("$ACTION")) continue;
    const parts = key.replace(/\[\]$/, "").split(".");
    if (parts.length > 8 || parts.some((p) => p === "" || UNSAFE_KEYS.has(p))) continue;
    let node = out;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      const next = Object.hasOwn(node, p) ? node[p] : undefined;
      if (typeof next !== "object" || next === null || Array.isArray(next) || next instanceof File) node[p] = dict();
      node = node[p] as Record<string, unknown>;
    }
    const leaf = parts[parts.length - 1];
    if (Object.hasOwn(node, leaf)) {
      const prev = node[leaf];
      node[leaf] = Array.isArray(prev) ? [...prev, value] : [prev, value];
    } else {
      node[leaf] = key.endsWith("[]") ? [value] : value;
    }
  }
  return out;
}
