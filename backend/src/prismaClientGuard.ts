import { cpSync, existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Where Node will load Prisma from for this entrypoint (src/ when tsx, dist/ when node dist). */
const activeGeneratedPrisma = join(__dirname, "generated", "prisma");
/** Fresh output of `prisma generate` (always under src/). */
const srcGeneratedPrisma = join(__dirname, "..", "src", "generated", "prisma");

// Common footgun: `npx prisma generate` updates src/generated, but `node dist/index.js` reads dist/generated
// unless you run full `npm run build` (postbuild copies). Sync when src is newer.
if (
  existsSync(srcGeneratedPrisma) &&
  existsSync(activeGeneratedPrisma) &&
  resolve(srcGeneratedPrisma) !== resolve(activeGeneratedPrisma)
) {
  const srcIdx = join(srcGeneratedPrisma, "index.js");
  const activeIdx = join(activeGeneratedPrisma, "index.js");
  if (existsSync(srcIdx) && existsSync(activeIdx) && statSync(srcIdx).mtimeMs > statSync(activeIdx).mtimeMs) {
    cpSync(srcGeneratedPrisma, activeGeneratedPrisma, { recursive: true });
  }
}

const generatedIndex = join(activeGeneratedPrisma, "index.js");
let generated: string;
try {
  generated = readFileSync(generatedIndex, "utf8");
} catch {
  throw new Error(
    "Prisma client is missing. Run from repo root: npm run db:generate  (or cd backend && npx prisma generate), then restart the server."
  );
}
// `backend/src/generated/` is gitignored; a leftover pre-paise client still maps Event to cancellation_fee_flat_cents while the DB has cancellation_fee_flat_paise.
if (generated.includes("cancellation_fee_flat_cents")) {
  throw new Error(
    "Stale Prisma client: run `npx prisma generate` in backend/ (or `npm run db:generate` from repo root), then restart. The database uses *_paise columns; your generated client still expects *_cents."
  );
}
if (!generated.includes("cancellation_fee_flat_paise")) {
  throw new Error(
    "Prisma client is missing paise column mapping. Run `npx prisma generate` in backend/ and restart (or full `npm run build` so dist/generated matches src/generated)."
  );
}

/** Which DB column name the loaded generated client uses for Event cancellation flat fee (for /health diagnostics). */
export function getPrismaEventCancellationDbColumn(): string {
  if (generated.includes("cancellation_fee_flat_cents")) return "cancellation_fee_flat_cents";
  if (generated.includes("cancellation_fee_flat_paise")) return "cancellation_fee_flat_paise";
  return "unknown";
}
