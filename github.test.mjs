import assert from 'node:assert/strict';
import { test } from 'node:test';
import { githubFeed } from './github.mjs';

const user = { login: 'Ada', name: 'Ada Lovelace', bio: 'A programmer.', email: 'omit-me' };
const repo = (name, extra = {}) => ({
  name,
  private: false,
  visibility: 'public',
  owner: user,
  language: 'JavaScript',
  stargazers_count: 7,
  forks_count: 3,
  created_at: '2024-01-01T00:00:00Z',
  description: 'Original description\nwith two lines.',
  ...extra,
});
const release = (tag, count) => ({
  draft: false,
  tag_name: tag,
  published_at: '2024-11-03T00:00:00Z',
  html_url: 'https://github.com/Ada/demo/releases/tag/' + tag,
  assets: [{ download_count: count }, { download_count: 2 }],
});
const page = (rows, next) =>
  Response.json(rows, {
    headers: next ? { Link: '<https://api.github.com/repositories/123?page=' + next + '>; rel="next"' } : {},
  });

function fixture(routes) {
  const calls = [];
  async function fetch(url, options) {
    const target = new URL(url);
    const { pathname, searchParams } = target;
    calls.push({ target, options });
    const key = pathname + (searchParams.has('page') ? ':' + searchParams.get('page') : '');
    const handler = routes[key];
    if (handler) return handler();
    if (key === '/users/ada') return Response.json(user);
    if (key === '/users/ada/repos:1') return page([repo('demo')]);
    if (/\/(pulls|releases):1$/.test(key)) return page([]);
    throw new Error('Unexpected request: ' + key);
  }
  return { fetch, calls };
}

test('paginates public data, filters non-owned repos and unpublished releases, and projects safe fields', async () => {
  const { calls, fetch } = fixture({
    '/users/ada/repos:1': () =>
      page(
        [
          repo('demo', { homepage: 'https://account@example.org/' }),
          repo('omit-me-private', { private: true }),
          repo('omit-me-internal', { visibility: 'internal' }),
          repo('another-owner', { owner: { login: 'Bob' } }),
          repo('archive', { archived: true }),
          repo('fork', { fork: true }),
          repo('ignore'),
        ],
        2,
      ),
    '/users/ada/repos:2': () => page([repo('Next')]),
    '/repos/Ada/demo/releases:1': () =>
      page([release('first', 10), { ...release('omit-me-draft', 999), draft: true }], 2),
    '/repos/Ada/demo/releases:2': () => page([release('second', 11)]),
    '/repos/Ada/demo/pulls:1': () => page([{ created_at: '2025-01-01', body: 'omit-me' }], 2),
    '/repos/Ada/demo/pulls:2': () => page([{ created_at: '2025-01-05' }]),
  });
  const feed = await githubFeed('ada', { fetch, exclude: ['IGNORE'], token: 'omit-me', strict: true });
  assert.deepEqual(
    feed.projects.map((p) => p.name),
    ['demo', 'Next'],
  );
  const [first, second] = feed.projects;
  assert.equal(first.description, repo('demo').description);
  assert.equal(first.url, 'https://github.com/Ada/demo');
  assert.equal(first.homepage, '');
  assert.equal(first.stars, 7);
  assert.equal(first.forks, 3);
  assert.equal(first.downloads, 25);
  assert.equal(first.sources[0].count, 25);
  assert.deepEqual(
    first.releases.map((r) => r.name),
    ['first', 'second'],
  );
  assert.equal(first.pulls, 2);
  assert.deepEqual(first.pullDates, ['2025-01-01', '2025-01-05']);
  assert.equal(second.downloads, 0);
  assert.equal(second.pulls, 0);
  assert.equal(feed.profile.intro, user.bio);
  assert.doesNotMatch(JSON.stringify(feed), /omit-me/);
  assert.equal(calls.length, 9);
  for (const { target, options } of calls) {
    assert.equal(target.origin, 'https://api.github.com');
    assert.equal(options.headers.Authorization, 'Bearer omit-me');
    assert.equal(options.redirect, 'error');
    if (target.pathname.endsWith('/pulls')) assert.equal(target.searchParams.get('state'), 'all');
  }
});

test('works without a token and includes archived repositories and forks only when requested', async () => {
  const { calls, fetch } = fixture({
    '/users/ada/repos:1': () => page([repo('archive', { archived: true }), repo('fork', { fork: true })]),
  });
  const feed = await githubFeed('ada', { fetch, includeArchived: true, includeForks: true, strict: true });
  assert.deepEqual(
    feed.projects.map((p) => p.name),
    ['archive', 'fork'],
  );
  assert.ok(calls.every(({ options }) => !options.headers.Authorization));
});

test('a failed metrics page cannot replace good counts or double count third-party sources', async () => {
  const previous = {
    projects: [
      {
        id: 'demo',
        url: 'https://github.com/Ada/demo',
        pulls: 3,
        downloads: 123,
        releases: [{ name: 'cached' }],
        sources: [
          { label: 'GitHub Releases', count: 23 },
          { label: 'Other', count: 100 },
        ],
      },
    ],
  };
  const { fetch, calls } = fixture({
    '/repos/Ada/demo/releases:1': () => page([release('partial', 1)], 2),
    '/repos/Ada/demo/releases:2': () => new Response('omit-me', { status: 429 }),
  });
  const warnings = [];
  const {
    projects: [project],
  } = await githubFeed('ada', { fetch, previous, warn: (line) => warnings.push(line) });
  assert.equal(calls.length, 4);
  assert.equal(project.pulls, 3);
  assert.equal(project.downloads, 23);
  assert.equal(project.releases[0].name, 'cached');
  assert.equal(project.sources.length, 1);
  assert.equal(warnings.length, 1);
  assert.doesNotMatch(warnings.join(' '), /omit-me/);
  await assert.rejects(githubFeed('ada', { fetch, previous, strict: true }), /HTTP 429/);
});

test('a missing counter is not reported as zero or borrowed from another owner', async () => {
  const previous = { projects: [{ id: 'demo', url: 'https://github.com/Bob/demo', downloads: 3 }] };
  const { fetch } = fixture({
    '/repos/Ada/demo/releases:1': () => new Response(null, { status: 503 }),
  });
  const {
    projects: [project],
  } = await githubFeed('ada', { fetch, previous, warn: () => {} });
  assert.equal(project.downloads, undefined);
  assert.equal(project.releases, undefined);
  assert.equal(project.pulls, 0);
});

test('invalid usernames and incomplete repository lists cannot replace a live portfolio', async () => {
  const { calls, fetch } = fixture({
    '/users/ada/repos:1': () => page([repo('demo')], 2),
    '/users/ada/repos:2': () => new Response('omit-me', { status: 502 }),
  });
  await assert.rejects(githubFeed('../ada', { fetch }), /GitHub login/);
  assert.equal(calls.length, 0);
  await assert.rejects(githubFeed('ada', { fetch }), /HTTP 502/);
  assert.equal(calls.length, 3);
});

test('large pull lists keep exact totals with two requests, full history remains available', async () => {
  for (const fullPullHistory of [false, true]) {
    const { fetch } = fixture({});
    let requests = 0;
    async function lookup(url, options) {
      const target = new URL(url);
      if (!target.pathname.endsWith('/pulls')) return fetch(url, options);
      requests++;
      const page = Number(target.searchParams.get('page'));
      const size = Number(target.searchParams.get('per_page'));
      const last = Math.ceil(357 / size);
      const pointer = (n) =>
        '<https://api.github.com/repositories/123/pulls?per_page=' + size + '&page=' + n + '>';
      const link = page < last ? pointer(page + 1) + '; rel="next", ' + pointer(last) + '; rel="last"' : '';
      const rows = Array.from({ length: Math.min(size, 357 - (page - 1) * size) }, () => ({
        created_at: '2025-01-05',
      }));
      return Response.json(rows, { headers: { Link: link } });
    }
    const {
      projects: [project],
    } = await githubFeed('ada', { fetch: lookup, strict: true, fullPullHistory });
    assert.equal(project.pulls, 357);
    assert.equal(requests, fullPullHistory ? 4 : 2);
    assert.equal(project.pullDates?.length, fullPullHistory ? 357 : undefined);
  }
});
