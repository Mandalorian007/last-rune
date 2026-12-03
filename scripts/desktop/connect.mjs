/**
 * The desktop shell's network allow-list, driven by the Stormwatch hub URL (D-055, engine E-044).
 *
 * The Electron shell refuses every request off the app's own origin unless package.json lists
 * it in `thunderclap.desktop.connect`. Last Rune's only server is the Stormwatch hub, so that
 * list is exactly the hub's origin, or empty while `STORMWATCH_HUB_URL` is null (the shipped
 * default: the desktop app then reaches nothing).
 *
 *   node scripts/desktop/connect.mjs           writes the list into package.json
 *   node scripts/desktop/connect.mjs --check   fails if package.json disagrees (prePackage runs it)
 *
 * `connect.test.ts` holds the same rule against the real config, so `pnpm check` fails when
 * someone sets the hub URL and forgets to run this.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONFIG = join(root, 'games/last-rune/stormwatch/config.ts');
const PKG = join(root, 'package.json');

/**
 * The `connect` list for a hub URL: `[origin]` for an absolute https URL, `[]` for null. Anything
 * else (http, a relative proxy path) can't be reached from the desktop shell, so it throws.
 * @param {string | null} hubUrl
 * @returns {string[]}
 */
export function connectFor(hubUrl) {
  if (hubUrl === null) return [];
  let u;
  try {
    u = new URL(hubUrl);
  } catch {
    throw new Error(`STORMWATCH_HUB_URL ${JSON.stringify(hubUrl)} is not an absolute URL`);
  }
  if (u.protocol !== 'https:') {
    throw new Error(
      `STORMWATCH_HUB_URL ${JSON.stringify(hubUrl)} must be https for the desktop shell`,
    );
  }
  return [u.origin];
}

/**
 * Reads `STORMWATCH_HUB_URL` from config.ts's source (null, or a quoted string).
 * @param {string} source
 * @returns {string | null}
 */
export function readHubUrl(source) {
  const m = source.match(
    /STORMWATCH_HUB_URL\s*:\s*string\s*\|\s*null\s*=\s*(null|'[^']*'|"[^"]*")/,
  );
  if (!m) throw new Error('connect: STORMWATCH_HUB_URL not found in config.ts');
  return m[1] === 'null' ? null : m[1].slice(1, -1);
}

/** @param {Record<string, any>} pkg */
export function currentConnect(pkg) {
  return pkg.thunderclap?.desktop?.connect ?? [];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const want = connectFor(readHubUrl(readFileSync(CONFIG, 'utf8')));
  const text = readFileSync(PKG, 'utf8');
  const pkg = JSON.parse(text);
  const have = currentConnect(pkg);
  const same = JSON.stringify(have) === JSON.stringify(want);
  if (process.argv.includes('--check')) {
    if (!same) {
      console.error(
        `connect: package.json thunderclap.desktop.connect is ${JSON.stringify(have)}, but the hub URL needs ${JSON.stringify(want)}. Run node scripts/desktop/connect.mjs.`,
      );
      process.exit(1);
    }
    console.log(`connect: ok ${JSON.stringify(want)}`);
  } else if (!same) {
    pkg.thunderclap.desktop.connect = want;
    writeFileSync(PKG, `${JSON.stringify(pkg, null, 2)}\n`);
    console.log(`connect: wrote ${JSON.stringify(want)}`);
  } else {
    console.log(`connect: already ${JSON.stringify(want)}`);
  }
}
