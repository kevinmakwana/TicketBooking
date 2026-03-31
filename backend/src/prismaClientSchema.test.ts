import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Guards against hoisted stale `@prisma/client` (cents) vs migrated DB (paise).
 * No database required.
 */
describe("generated Prisma client (no DB)", () => {
  it("Event.cancellation maps to cancellation_fee_flat_paise in generated schema", () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const schemaPath = join(dir, "generated/prisma/schema.prisma");
    const s = readFileSync(schemaPath, "utf8");
    expect(s).toContain("cancellation_fee_flat_paise");
    expect(s).not.toContain("cancellation_fee_flat_cents");
  });

  it("runtime model uses paise for money fields", () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const schemaPath = join(dir, "generated/prisma/schema.prisma");
    const s = readFileSync(schemaPath, "utf8");
    expect(s).toContain("base_price_paise");
    expect(s).not.toMatch(/base_price_cents/);
  });
});
