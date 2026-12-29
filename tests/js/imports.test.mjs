// The page modules start only in a browser, so a missing import would pass every other test here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const modules = ['../../docs/js/', '../../docs/classic/js/'].flatMap((dir) =>
  readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => new URL(dir + f, import.meta.url)));
const read = (url) => readFileSync(new URL(url.pathname, url), 'utf8');
const IMPORT = /import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'/g;

test('every page module imports the shared functions it calls', () => {
  for (const file of modules) {
    const source = read(file), body = source.replace(IMPORT, '');
    for (const [, names, path] of source.matchAll(IMPORT)) {
      const imported = names.split(',').map((n) => n.trim().split(/\s+as\s+/)[0]);
      for (const [, name] of read(new URL(path, file)).matchAll(/export (?:async )?(?:function|const) (\w+)/g)) {
        const called = new RegExp(`(?<![\\w.])${name}\\(`).test(body), own = new RegExp(`(?:function|const|let) ${name}\\b`).test(body);
        assert.ok(!called || own || imported.includes(name), `${file.pathname.split('/docs/')[1]} calls ${name} without importing it`);
      }
    }
  }
});

test('each shared file is loaded under one version', () => {
  const versions = new Map();
  for (const file of modules) {
    for (const [, path] of read(file).matchAll(/from\s*'(\.[^']+)'/g)) {
      const url = new URL(path, file), known = versions.get(url.pathname) ?? url.search;
      assert.equal(url.search, known, `${url.pathname.split('/docs/')[1]} is loaded as ${known} and ${url.search}`);
      versions.set(url.pathname, known);
    }
  }
});
