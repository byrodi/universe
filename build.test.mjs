import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build, publicFeed } from './build.mjs';

async function directory(t) {
  const d = await mkdtemp(join(tmpdir(), 'universe-'));
  t.after(() => rm(d, { recursive: true, force: true }));
  return d;
}

test('custom sources, previous builds, private fields, escaping and an independent output folder', async (t) => {
  const dir = await directory(t);
  const config = {
    source: async () => [{ id: 'test', name: 'Test', privateData: 'hidden', url: 'javascript:alert(0)' }],
    profile: { name: 'A </title><script>1</script>', intro: '" x="true', ignored: 'hidden' },
    enrich(feed, { previous }) {
      feed.projects[0].downloads = (previous?.projects[0]?.downloads || 0) + 13;
      return feed;
    },
  };
  await build(config, { directory: dir });
  const result = await build(config, { directory: dir });
  assert.equal(result.projects[0].downloads, 26);
  assert.doesNotMatch(JSON.stringify(result), /hidden|javascript:/);
  assert.doesNotMatch(await readFile(join(dir, 'index.html'), 'utf8'), /<script>1| x="true/);
  const files = await readdir(dir);
  assert.ok(files.includes('LICENSE.txt') && files.includes('three-license.txt'));
  assert.ok(!files.some((s) => s.endsWith('.mjs')));
  assert.deepEqual(publicFeed(result), result);
  await assert.rejects(
    build({ source: async () => [{ id: 'x' }, { id: 'x' }] }, { directory: dir }),
    /Duplicate/,
  );
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'universe.json'), 'utf8')), result);
});
test('refuse accidental publication of unrelated files', async (t) => {
  const dir = await directory(t);
  await writeFile(join(dir, 'private.txt'), 'local');
  await assert.rejects(build({ source: async () => [] }, { directory: dir }), /dedicated/);
});
test('counter and dated releases round-trip', () => {
  const feed = publicFeed([
    { name: 'snapshot', releases: 12, releaseHistory: [{ name: 'v1', date: '2025-03-19' }] },
    { name: 'demo', releases: [{ name: 'v2', date: '2026-03-01' }] },
  ]);
  assert.equal(feed.projects[0].releases, 12);
  assert.equal(feed.projects[1].releases.length, 1);
  assert.deepEqual(publicFeed(feed), feed);
});
