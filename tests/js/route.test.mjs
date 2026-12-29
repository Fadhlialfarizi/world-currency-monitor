// Which page an address opens, including links shared before the page was split
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAGES, pageOf } from '../../docs/js/pages.js?v=1';

const html = readFileSync(new URL('../../docs/index.html', import.meta.url), 'utf8');
const known = (code) => ['IDR', 'EUR'].includes(code);

test('the bare address opens the landing page', () => {
  assert.equal(pageOf('', known, 'compare'), 'home');
  assert.equal(pageOf('#home', known), 'home');
});

test('a menu link opens its page and a currency link opens the explorer', () => {
  for (const p of PAGES) assert.equal(pageOf(`#${p}`, known), p);
  assert.equal(pageOf('#IDR', known), 'explorer');
  assert.equal(pageOf('#eur', known), 'explorer');
});

test('an unknown address keeps the open page', () => {
  assert.equal(pageOf('#content', known, 'compare'), 'compare');
  assert.equal(pageOf('#XXX', known), 'home');
});

test('every page has a section, and the first paint uses the same rule', () => {
  for (const p of PAGES) assert.match(html, new RegExp(`<section id="${p}"`));
  const early = html.match(/dataset\.page = (.+);/)[1];
  const first = (hash) => new Function('h', `return ${early}`)(hash.slice(1));
  for (const hash of ['', ...PAGES.map((p) => `#${p}`), '#IDR', '#eur']) assert.equal(first(hash), pageOf(hash, known), hash);
});
