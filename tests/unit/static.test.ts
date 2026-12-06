import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const files = walk("src");

describe("admin Server Actions", () => {
  const actionFiles = files.filter((f) => f.includes(join("src", "app", "admin", "(console)")) && f.endsWith("actions.ts"));

  it("exist", () => expect(actionFiles.length).toBeGreaterThan(5));

  it("every exported action goes through run() or requireAdmin()", () => {
    for (const f of actionFiles) {
      const src = readFileSync(f, "utf8");
      expect(src.startsWith('"use server"'), f).toBe(true);
      const bodies = src.split(/\nexport async function /).slice(1);
      expect(bodies.length, f).toBeGreaterThan(0);
      for (const b of bodies) {
        const name = b.slice(0, b.indexOf("("));
        const body = b.slice(b.indexOf("{"));
        const first = Math.min(...["run(", "requireAdmin("].map((k) => (body.indexOf(k) < 0 ? Infinity : body.indexOf(k))));
        const repo = body.indexOf("getRepo(");
        expect(first, `${f}: ${name}`).not.toBe(Infinity);
        if (repo >= 0) expect(first < repo, `${f}: ${name} touches the repo before run()`).toBe(true);
      }
    }
  });
});

describe("client components", () => {
  it("never import server modules", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      if (!/^\s*["']use client["']/.test(src)) continue;
      expect(src, f).not.toMatch(/from ["']@\/lib\/server\//);
      expect(src, f).not.toMatch(/from ["']@\/lib\/admin\/(dal|session|data|action|repo)/);
    }
  });
});
