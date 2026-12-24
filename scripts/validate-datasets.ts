#!/usr/bin/env tsx
/**
 * Dataset validation for insectspecimen.com.
 *
 *   bun run validate        # or: tsx scripts/validate-datasets.ts
 *
 * Checks, in order:
 *   1. data/specimen-archive.json against schemas/specimen-archive.schema.json (JSON Schema 2020-12)
 *   2. data/cites-checker.json   against schemas/cites-checker.schema.json   (JSON Schema 2020-12)
 *   3. item.id / item.slug and entry.id uniqueness
 *   4. citesRefId foreign-key integrity (item → cites entry)
 *   5. orphan CITES entries (entries no specimen references)
 *   6. media attribution: requiresAttribution or a CC-BY* licence needs a creator
 *   7. snapshot age: >180 days warn, >365 days strong warn
 *
 * Exits 1 on any error.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const ROOT = process.cwd();
const ARCHIVE_PATH = resolve(ROOT, 'data/specimen-archive.json');
const CITES_PATH = resolve(ROOT, 'data/cites-checker.json');
const ARCHIVE_SCHEMA_PATH = resolve(ROOT, 'schemas/specimen-archive.schema.json');
const CITES_SCHEMA_PATH = resolve(ROOT, 'schemas/cites-checker.schema.json');

const errors: string[] = [];
const warnings: string[] = [];
const strongWarnings: string[] = [];

function fail(msg: string): void {
  errors.push(msg);
}
function warn(msg: string): void {
  warnings.push(msg);
}
function strongWarn(msg: string): void {
  strongWarnings.push(msg);
}

function readJson(path: string, label: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    fail(`${label}: cannot read ${path}`);
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    fail(`${label}: invalid JSON — ${(err as Error).message}`);
    return null;
  }
}

interface MediaLike {
  creator?: string;
  license?: string;
  requiresAttribution?: boolean;
}

interface ArchiveItemLike {
  id: string;
  slug: string;
  scientificName?: string;
  citesRefId?: string;
  media?: MediaLike;
}

interface CitesEntryLike {
  id: string;
  taxon: string;
  appendix: string;
}

function main(): void {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);

  // ---- load everything ----
  const archive = readJson(ARCHIVE_PATH, 'specimen-archive') as
    | { items?: ArchiveItemLike[]; generatedAt?: string }
    | null;
  const cites = readJson(CITES_PATH, 'cites-checker') as
    | { entries?: CitesEntryLike[]; snapshotDate?: string }
    | null;
  const archiveSchema = readJson(ARCHIVE_SCHEMA_PATH, 'specimen-archive.schema');
  const citesSchema = readJson(CITES_SCHEMA_PATH, 'cites-checker.schema');

  // ---- 1 + 2: JSON Schema validation ----
  const validators: Array<{ label: string; schema: unknown; data: unknown }> = [
    { label: 'data/specimen-archive.json', schema: archiveSchema, data: archive },
    { label: 'data/cites-checker.json', schema: citesSchema, data: cites },
  ];

  for (const { label, schema, data } of validators) {
    if (!schema || !data) continue;
    let validate;
    try {
      validate = ajv.compile(schema as object);
    } catch (err) {
      fail(`${label}: schema failed to compile — ${(err as Error).message}`);
      continue;
    }
    if (!validate(data)) {
      for (const err of validate.errors ?? []) {
        const path = err.instancePath || '/';
        fail(`${label}: ${path} ${err.message ?? 'is invalid'}`);
      }
    } else {
      console.log(`  ✓ schema ok      ${label}`);
    }
  }

  const items: ArchiveItemLike[] = Array.isArray(archive?.items) ? archive.items : [];
  const entries: CitesEntryLike[] = Array.isArray(cites?.entries) ? cites.entries : [];

  // ---- 3: uniqueness ----
  const itemIds = new Map<string, number>();
  const itemSlugs = new Map<string, number>();
  items.forEach((item, i) => {
    if (item.id) itemIds.set(item.id, (itemIds.get(item.id) ?? 0) + 1);
    if (item.slug) itemSlugs.set(item.slug, (itemSlugs.get(item.slug) ?? 0) + 1);
    if (item.slug && item.id && item.slug !== `/specimens/${item.id}/`) {
      warn(`archive items[${i}] (${item.id}): slug "${item.slug}" is not "/specimens/${item.id}/".`);
    }
  });
  for (const [id, count] of itemIds) {
    if (count > 1) fail(`Duplicate archive item id "${id}" (${count} occurrences).`);
  }
  for (const [slug, count] of itemSlugs) {
    if (count > 1) fail(`Duplicate archive item slug "${slug}" (${count} occurrences).`);
  }

  const entryIds = new Map<string, number>();
  entries.forEach((entry) => {
    if (entry.id) entryIds.set(entry.id, (entryIds.get(entry.id) ?? 0) + 1);
  });
  for (const [id, count] of entryIds) {
    if (count > 1) fail(`Duplicate CITES entry id "${id}" (${count} occurrences).`);
  }

  // ---- 4: citesRefId foreign keys ----
  const referenced = new Set<string>();
  items.forEach((item, i) => {
    if (!item.citesRefId) return;
    referenced.add(item.citesRefId);
    if (!entryIds.has(item.citesRefId)) {
      fail(
        `archive items[${i}] (${item.id}): citesRefId "${item.citesRefId}" does not match any entry id in data/cites-checker.json.`,
      );
    }
  });

  // ---- 5: orphan CITES entries ----
  for (const entry of entries) {
    if (entry.id && !referenced.has(entry.id)) {
      warn(
        `CITES entry "${entry.id}" (${entry.taxon}) is not referenced by any specimen item — orphan entry.`,
      );
    }
  }

  // ---- 6: media attribution ----
  items.forEach((item, i) => {
    const media = item.media;
    if (!media) return;
    const license = String(media.license ?? '');
    const needsCreator = media.requiresAttribution !== false || /^CC-?BY/i.test(license);
    if (needsCreator && !media.creator) {
      fail(
        `archive items[${i}] (${item.id}): media needs a creator — license "${license}" with requiresAttribution=${
          media.requiresAttribution !== false
        }.`,
      );
    }
    if (/^CC-?BY/i.test(license) && !/^CC-?BY(-SA|-NC|-ND)?(-\d\.\d)?$/i.test(license)) {
      warn(`archive items[${i}] (${item.id}): unusual CC-BY licence string "${license}".`);
    }
  });

  // ---- 7: snapshot age ----
  if (cites?.snapshotDate) {
    const snapshot = new Date(`${cites.snapshotDate}T00:00:00Z`);
    if (Number.isNaN(snapshot.getTime())) {
      fail(`cites-checker snapshotDate "${cites.snapshotDate}" is not a valid ISO date.`);
    } else {
      const ageDays = Math.floor((Date.now() - snapshot.getTime()) / 86_400_000);
      if (ageDays > 365) {
        strongWarn(
          `CITES snapshot is ${ageDays} days old (${cites.snapshotDate}) — re-check the appendices before publishing.`,
        );
      } else if (ageDays > 180) {
        warn(`CITES snapshot is ${ageDays} days old (${cites.snapshotDate}) — plan a refresh.`);
      } else {
        console.log(
          `  ✓ snapshot age   ${ageDays} day(s) since ${cites.snapshotDate} (thresholds: 180 / 365)`,
        );
      }
      if (ageDays < 0) warn(`CITES snapshot date ${cites.snapshotDate} is in the future.`);
    }
  }

  if (archive?.generatedAt) {
    const generated = new Date(archive.generatedAt);
    if (Number.isNaN(generated.getTime())) {
      fail(`specimen-archive generatedAt "${archive.generatedAt}" is not a valid ISO date-time.`);
    } else if (generated.getTime() > Date.now()) {
      warn(`specimen-archive generatedAt ${archive.generatedAt} is in the future.`);
    }
  }

  // ---- report ----
  console.log('\nvalidate-datasets: report');
  console.log(`  archive items    : ${items.length}`);
  console.log(`  cites entries    : ${entries.length}`);
  console.log(`  citesRef links   : ${referenced.size}`);

  if (warnings.length) {
    console.log(`\n  ${warnings.length} warning(s):`);
    for (const w of warnings) console.log(`   - ${w}`);
  }
  if (strongWarnings.length) {
    console.log(`\n  ${strongWarnings.length} STRONG warning(s):`);
    for (const w of strongWarnings) console.log(`   ! ${w}`);
  }
  if (errors.length) {
    console.error(`\n  ${errors.length} ERROR(s):`);
    for (const e of errors) console.error(`   ✗ ${e}`);
    process.exit(1);
  }

  console.log('\n  ✓ datasets valid — schemas, foreign keys, uniqueness and attribution all pass.');
}

main();
