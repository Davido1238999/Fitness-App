import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formToObject } from "@/lib/admin/form";

function form(pairs: [string, string][]): FormData {
  const fd = new FormData();
  for (const [k, v] of pairs) fd.append(k, v);
  return fd;
}

describe("formToObject", () => {
  it("builds nested objects and arrays", () => {
    const o = formToObject(form([["a", "1"], ["b.c", "2"], ["b.d.e", "3"], ["t", "x"], ["t", "y"], ["l[]", "z"], ["$ACTION_ID_1", "skip"]]));
    expect(JSON.parse(JSON.stringify(o))).toEqual({ a: "1", b: { c: "2", d: { e: "3" } }, t: ["x", "y"], l: ["z"] });
  });

  it("cannot pollute Object.prototype", () => {
    const o = formToObject(
      form([
        ["__proto__.polluted", "pwned"],
        ["constructor.prototype.polluted", "pwned"],
        ["a.__proto__.polluted", "pwned"],
        ["prototype.polluted", "pwned"],
        ["__proto__", "pwned"],
        ["toString", "data"],
        ["a.b", "ok"],
      ]),
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect(process.env.polluted).toBeUndefined();
    expect(typeof {}.toString).toBe("function");
    expect(Object.getPrototypeOf(o)).toBeNull();
    expect(Object.keys(o).sort()).toEqual(["a", "toString"]);
    expect(Object.getPrototypeOf(o.a)).toBeNull();
  });

  it("inherited names are not treated as existing fields", () => {
    const o = formToObject(form([["hasOwnProperty", "x"], ["valueOf.y", "z"]]));
    expect(o.hasOwnProperty).toBe("x");
    expect((o.valueOf as unknown as Record<string, unknown>).y).toBe("z");
  });

  it("still validates with zod", () => {
    const S = z.object({ a: z.string(), b: z.object({ c: z.string() }) });
    expect(S.safeParse(formToObject(form([["a", "1"], ["b.c", "2"]]))).success).toBe(true);
  });
});
