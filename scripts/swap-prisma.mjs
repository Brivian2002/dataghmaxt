/**
 * Generates prisma/schema.sqlite.prisma from the canonical prisma/schema.prisma
 * by swapping the datasource provider to SQLite. Keeps the two schema variants
 * in lock-step so the sandbox preview and the PostgreSQL production build
 * always share identical models.
 *
 * Usage: node scripts/swap-prisma.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "prisma", "schema.prisma");
const out = join(root, "prisma", "schema.sqlite.prisma");

let text = readFileSync(src, "utf8");
text = text.replace(
  /datasource db \{[\s\S]*?\}/,
  `datasource db {\n  provider = "sqlite"\n  url      = env("DATABASE_URL")\n}`
);
// SQLite cannot use PostgreSQL @db.* native types - none present, so nothing to strip.
writeFileSync(out, text, "utf8");
console.log("Wrote", out);
