#!/usr/bin/env tsx
/**
 * Route/SEO integrity check for insectspecimen.com.
 *
 *   tsx scripts/build-seo.ts              # validate site/routes.json, print a report
 *   tsx scripts/build-seo.ts --sitemap    # also write dist/sitemap.xml
 *   tsx scripts/build-seo.ts --sitemap --out public/sitemap.xml
 *
 * Exits 1 when any error is found so it can gate a build.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

interface RouteEntry {
  id: string;
  slug: string;
  type: string;
  schemaType: string;
  status?: string;
  title: string;
  description: string;
  h1: string;
  priority?: number;
  changefreq?: string;
  internalLinks?: string[];
}

interface RoutesFile {
  site: { domain: string; baseUrl: string; defaultLocale: string; brand: string };
  routes: RouteEntry[];
}

const ROOT = process.cwd();
const ROUTES_PATH = resolve(ROOT, 'site/routes.json');
const DIST_DIR = resolve(ROOT, 'dist');

const args = process.argv.slice(2);
const wantSitemap = args.includes('--sitemap');
const outFlagIndex = args.indexOf('--out');
const sitemapOut =
  outFlagIndex !== -1 && args[outFlagIndex + 1]
    ? resolve(ROOT, args[outFlagIndex + 1])
    : resolve(DIST_DIR, 'sitemap.xml');

const errors: string[] = [];
const warnings: string[] = [];

function fail(msg: string): void {
  errors.push(msg);
}
function warn(msg: string): void {
  warnings.push(msg);
}

/** Strip ?query and #hash, then normalise to a leading+trailing slash form. */
function normaliseSlug(raw: string): string {
  let s = raw.trim();
  const cut = s.search(/[?#]/);
  if (cut !== -1) s = s.slice(0, cut);
  if (!s.startsWith('/')) s = `/${s}`;
  s = s.replace(/\/{2,}/g, '/');
  if (!s.endsWith('/')) s = `${s}/`;
  return s;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function loadRoutes(): RoutesFile {
  if (!existsSync(ROUTES_PATH)) {
    fail(`Missing ${ROUTES_PATH}`);
    return { site: { domain: '', baseUrl: '', defaultLocale: 'en', brand: '' }, routes: [] };
  }
  try {
    return JSON.parse(readFileSync(ROUTES_PATH, 'utf8')) as RoutesFile;
  } catch (err) {
    fail(`site/routes.json is not valid JSON: ${(err as Error).message}`);
    return { site: { domain: '', baseUrl: '', defaultLocale: 'en', brand: '' }, routes: [] };
  }
}

/** Does this route have an actual built page in dist/? */
function hasBuiltPage(slug: string): boolean {
  if (!existsSync(DIST_DIR)) return false;
  const rel = slug === '/' ? 'index.html' : `${slug.replace(/^\/|\/$/g, '')}/index.html`;
  return existsSync(resolve(DIST_DIR, rel));
}

function main(): void {
  const data = loadRoutes();
  const site = data.site ?? ({} as RoutesFile['site']);
  const routes = Array.isArray(data.routes) ? data.routes : [];

  if (!Array.isArray(data.routes)) fail('site/routes.json must contain a "routes" array.');
  if (!site.baseUrl) fail('site.baseUrl is missing.');
  if (!site.domain) fail('site.domain is missing.');
  if (site.baseUrl && site.domain) {
    const host = site.baseUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (host !== site.domain) {
      fail(`site.baseUrl host "${host}" does not match site.domain "${site.domain}".`);
    }
    if (!/^https:\/\//.test(site.baseUrl)) warn('site.baseUrl is not https.');
  }
  if (site.baseUrl && site.baseUrl.endsWith('/')) {
    warn('site.baseUrl should not end with a slash (canonical URLs are built by concatenation).');
  }

  if (routes.length === 0) fail('No routes defined in site/routes.json.');

  const baseUrl = (site.baseUrl || '').replace(/\/$/, '');
  const seenIds = new Map<string, string>();
  const seenSlugs = new Map<string, string>();
  const slugs = new Set<string>();

  // ---- pass 1: shape, uniqueness, canonical form ----
  for (const route of routes) {
    const label = route.id || route.slug || '(unnamed route)';

    for (const field of ['id', 'slug', 'type', 'schemaType', 'title', 'description', 'h1'] as const) {
      if (!route[field] || typeof route[field] !== 'string') {
        fail(`Route ${label}: missing required string field "${field}".`);
      }
    }

    if (route.id) {
      if (seenIds.has(route.id)) {
        fail(`Duplicate route id "${route.id}" (also used by ${seenIds.get(route.id)}).`);
      } else {
        seenIds.set(route.id, route.slug);
      }
      if (!/^[a-z0-9][a-z0-9-]*$/.test(route.id)) {
        fail(`Route id "${route.id}" must be kebab-case (a-z, 0-9, -).`);
      }
    }

    if (route.slug) {
      const normalised = normaliseSlug(route.slug);
      if (normalised !== route.slug) {
        fail(
          `Route ${label}: slug "${route.slug}" is not normalised — expected "${normalised}" (leading + trailing slash, no query/hash).`,
        );
      }
      if (seenSlugs.has(route.slug)) {
        fail(`Duplicate route slug "${route.slug}" (also used by id ${seenSlugs.get(route.slug)}).`);
      } else {
        seenSlugs.set(route.slug, route.id);
      }
      if (/[A-Z]/.test(route.slug)) fail(`Route ${label}: slug "${route.slug}" must be lowercase.`);
      if (route.slug.includes('//')) fail(`Route ${label}: slug "${route.slug}" has a double slash.`);
      slugs.add(route.slug);
    }

    if (route.title && route.title.length > 70) {
      warn(`Route ${label}: title is ${route.title.length} chars (over 70, may be truncated in SERPs).`);
    }
    if (route.description && (route.description.length < 50 || route.description.length > 180)) {
      warn(`Route ${label}: meta description is ${route.description.length} chars (aim for 50–180).`);
    }
    if (route.priority !== undefined && (route.priority < 0 || route.priority > 1)) {
      fail(`Route ${label}: priority ${route.priority} must be between 0 and 1.`);
    }
  }

  // ---- pass 2: canonical + internal links ----
  let linkCount = 0;
  for (const route of routes) {
    const label = route.id || route.slug;
    const canonical = `${baseUrl}${route.slug}`;
    if (route.slug && !canonical.startsWith('https://')) {
      fail(`Route ${label}: canonical "${canonical}" is not an absolute https URL.`);
    }

    const links = Array.isArray(route.internalLinks) ? route.internalLinks : [];
    for (const rawLink of links) {
      linkCount += 1;
      if (typeof rawLink !== 'string' || !rawLink.trim()) {
        fail(`Route ${label}: internal link entry is empty.`);
        continue;
      }
      if (/^(https?:)?\/\//.test(rawLink)) {
        fail(`Route ${label}: internalLinks must be site-relative, got "${rawLink}".`);
        continue;
      }
      if (rawLink.startsWith('#')) {
        warn(`Route ${label}: internal link "${rawLink}" is a fragment-only link.`);
        continue;
      }
      const target = normaliseSlug(rawLink);
      if (!slugs.has(target)) {
        fail(`Route ${label}: broken internal link "${rawLink}" → no route with slug "${target}".`);
      }
      if (target === route.slug) {
        warn(`Route ${label}: internal link "${rawLink}" points at itself.`);
      }
    }
  }

  // ---- pass 3: orphan detection (informational) ----
  const linked = new Set<string>();
  for (const route of routes) {
    for (const rawLink of route.internalLinks ?? []) {
      linked.add(normaliseSlug(String(rawLink)));
    }
  }
  for (const route of routes) {
    if (route.slug !== '/' && !linked.has(route.slug)) {
      warn(`Route ${route.id}: "${route.slug}" is not linked from any other route.`);
    }
  }

  // ---- report ----
  console.log('build-seo: route report');
  console.log(`  site          : ${site.baseUrl ?? '(missing)'} (${site.brand ?? 'no brand'})`);
  console.log(`  routes        : ${routes.length}`);
  console.log(`  internal links: ${linkCount}`);
  console.log(`  live routes   : ${routes.filter((r) => r.status === 'live').length}`);

  if (warnings.length) {
    console.log(`\n  ${warnings.length} warning(s):`);
    for (const w of warnings) console.log(`   - ${w}`);
  }

  if (errors.length) {
    console.error(`\n  ${errors.length} ERROR(s):`);
    for (const e of errors) console.error(`   ✗ ${e}`);
  } else {
    console.log('\n  ✓ no errors — ids, slugs, canonicals and internal links are consistent.');
  }

  // ---- sitemap ----
  if (wantSitemap && errors.length === 0) {
    const distExists = existsSync(DIST_DIR);
    const included = routes.filter((route) => {
      if (distExists) return hasBuiltPage(route.slug);
      return route.status === 'live';
    });

    const lines: string[] = [];
    lines.push('<?xml version="1.0" encoding="UTF-8"?>');
    lines.push('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    for (const route of included) {
      const loc = escapeXml(`${baseUrl}${route.slug}`);
      const priority = typeof route.priority === 'number' ? route.priority.toFixed(1) : '0.5';
      const changefreq = escapeXml(route.changefreq || 'monthly');
      lines.push(
        `  <url><loc>${loc}</loc><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`,
      );
    }
    lines.push('</urlset>');
    const xml = `${lines.join('\n')}\n`;

    mkdirSync(dirname(sitemapOut), { recursive: true });
    writeFileSync(sitemapOut, xml, 'utf8');

    const skipped = routes.length - included.length;
    console.log(
      `\n  sitemap → ${sitemapOut.replace(`${ROOT}/`, '')} (${included.length} url(s), ${skipped} route(s) skipped: no built page)`,
    );
  }

  if (errors.length) process.exit(1);
}

main();
