import './web/system.js';
import './web/feed.js';
import { readFile } from 'node:fs/promises';
const { model, recorded } = globalThis.Orbits;
const { parse, connect } = globalThis.UniverseFeed;
function check(condition, label) {
  if (!condition) throw Error(label);
}
function reject(f, label) {
  let failed = false;
  try {
    f();
  } catch {
    failed = true;
  }
  check(failed, label);
}
const text = await readFile(new URL('example.json', import.meta.url), 'utf8');
const sample = parse(text);
check(sample.projects.length === JSON.parse(text).projects.length, 'Project count');
for (const [i, p] of sample.projects.entries()) {
  const raw = JSON.parse(text).projects[i];
  check(p.description === (raw.description ?? ''), 'Description must come from the input');
  check(Number.isFinite(model(p).radius), 'Radius must be finite');
}
const empty = parse([{ name: 'sample' }]).projects[0];
check(model(empty).radius === 14, 'Starting radius');
for (const key of ['downloads', 'pulls', 'stars', 'forks', 'releases']) {
  let last = 0;
  for (const n of [0, 1, 2, 20, 100, 1000, 1e6]) {
    const radius = model({ ...empty, [key]: n }).radius;
    check(radius > last && radius < 87, key);
    last = radius;
  }
}
const big = model({ ...empty, pulls: 250, downloads: 141000, releases: 37, forks: 25, stars: 23500 });
check(big.rings === 12 && big.moons === 5 && big.radius < 87, 'Visual caps');
const project = parse({
  projects: [
    {
      name: 'sample',
      stargazers_count: 2,
      forks_count: 1,
      sources: [{ count: 25 }, { count: 75 }],
      pullDates: ['2026-03-19', '2026-04-04'],
      releases: [{ published_at: '2026-03-06' }, { published_at: '2026-04-06' }],
      history: [{ date: '2026-03-20', downloads: 50 }],
    },
  ],
}).projects[0];
check(
  model(project).downloads === 100 && project.stars === 2 && project.forks === 1,
  'Source counts and aliases',
);
const before = model(recorded(project, '2026-03-20'));
check(
  before.downloads === 50 && before.moons === 0 && before.pulls === 1 && before.rings === 1,
  'Recorded measurements',
);
check(model(recorded(project, '2026-02-01')).radius === 14, 'Missing past counters');
for (const invalid of [
  { projects: [{ id: 'room' }, { id: 'room' }] },
  [{ id: 'bad id' }],
  [{ id: 'ok', stars: -1 }],
  {},
  [{ id: 'a', surface: 11 }],
  { version: 9, projects: [] },
]) {
  reject(() => parse(invalid), 'Malformed input accepted');
}
check(parse([{ name: 'demo', html_url: 'javascript:void(0)' }]).projects[0].url === '', 'Unsafe link');
globalThis.location = { protocol: 'http:' };
globalThis.document = {
  getElementById() {
    return { textContent: '', dataset: { src: './universe.json', refreshSeconds: '0' } };
  },
};
let resolveFetch;
globalThis.fetch = () => new Promise((resolve) => (resolveFetch = resolve));
let active;
const feed = connect(
  (d) => (active = d),
  () => {},
);
const pending = feed.reload();
feed.setData([{ name: 'manual' }]);
resolveFetch({ ok: true, json: async () => [{ name: 'late' }] });
await pending;
check(active.projects[0].id === 'manual', 'A late request overwrote a local import');
reject(() => feed.setData('!'), 'Bad input accepted');
check(active.projects[0].id === 'manual', 'Bad input wiped the current scene');
feed.setData([]);
check(active.projects.length === 0, 'Empty systems must be supported');
console.log('Universe feed, validation, history and geometry tests passed.');
