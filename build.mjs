import './web/feed.js';
import { githubFeed } from './github.mjs';
import { mkdir, readFile, readdir, writeFile, copyFile, rename, mkdtemp, rm } from 'node:fs/promises';
import { dirname, resolve, join, extname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { serve } from './serve.mjs';

const root = new URL('./', import.meta.url);
const assets = [
  'feed.js',
  'gpu.js',
  'sky.js',
  'software.js',
  'style.css',
  'system.js',
  'three.js',
  'ui.js',
  'flare.woff2',
  'manrope.woff2',
  'mono.woff2',
  'flare-license.txt',
  'jetbrainsmono-OFL.txt',
  'manrope-OFL.txt',
  'three-license.txt',
  ...Array.from({ length: 11 }, (_, i) => 'map' + (i - 1) + '.jpg'),
];
const allowed = new Set([...assets, 'index.html', 'universe.json', 'THIRD_PARTY.txt', 'LICENSE.txt']);
const html = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

// Use the same schema on both sides. Do not copy arbitrary API responses,
// build options, credentials or user objects into the output directory.
export function publicFeed(input) {
  const { profile, projects, asOf } = UniverseFeed.parse(input);
  return {
    version: 1,
    asOf,
    profile,
    projects: projects.map(({ title, subtitle, releaseHistory, releases, ...p }) => {
      const row = { ...p, name: title };
      if (releaseHistory.length && releases === releaseHistory.length) row.releases = releaseHistory;
      else {
        row.releases = releases;
        if (releaseHistory.length) row.releaseHistory = releaseHistory;
      }
      return Object.fromEntries(
        Object.entries(row).filter(([, v]) => v != null && v !== '' && (!Array.isArray(v) || v.length)),
      );
    }),
  };
}

async function page(config, base, profile) {
  let page = await readFile(new URL('web/index.html', root), 'utf8');
  if (config.brand) {
    const mime = {
      '.svg': 'image/svg+xml',
      '.jpeg': 'image/jpeg',
      '.jpg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    }[extname(config.brand).toLowerCase()];
    if (!mime) throw new Error('Use an SVG, PNG, JPEG or WebP brand image.');
    const data = await readFile(resolve(base, config.brand), 'base64');
    page = page.replace(
      /<!-- brand -->[\s\S]*?<!-- \/brand -->/,
      () => '<img src="data:' + mime + ';base64,' + data + '" width="82" alt="">',
    );
  }
  const seconds = config.refreshSeconds ?? 60;
  if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds > 2147483)
    throw new Error('Invalid refreshSeconds.');
  const title = html(profile.name + (profile.name === 'Project Universe' ? '' : ' — Project Universe'));
  return page
    .replace('data-refresh-seconds="60"', 'data-refresh-seconds="' + seconds + '"')
    .replace(
      '<title>Project Universe</title>',
      () =>
        '<title>' +
        title +
        '</title>\n    <meta name="description" content="' +
        html(profile.intro || profile.about || profile.name) +
        '">',
    );
}

export async function build(config, { directory = 'dist', base = process.cwd(), token } = {}) {
  const dest = resolve(directory);
  await mkdir(dest, { recursive: true });
  // Refuse to mix unrelated files with a publishable build.
  for (const entry of await readdir(dest, { withFileTypes: true })) {
    if (!entry.isFile() || !allowed.has(entry.name)) throw new Error('Choose a dedicated output directory.');
  }
  let previous;
  try {
    previous = publicFeed(await readFile(join(dest, 'universe.json'), 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if ([config.github, config.source, config.data].filter(Boolean).length !== 1)
    throw new Error('Set one source: github, data or source().');
  let feed;
  if (config.github) {
    const { includeForks, includeArchived, exclude, strict } = config;
    feed = await githubFeed(config.github, {
      includeForks,
      includeArchived,
      fullPullHistory: config.fullPullHistory,
      exclude,
      strict,
      previous,
      token,
    });
  } else if (config.data) {
    feed = JSON.parse(await readFile(resolve(base, config.data), 'utf8'));
  } else {
    feed = await config.source();
  }
  if (Array.isArray(feed)) feed = { projects: feed };
  feed.profile = { ...feed.profile, ...config.profile };
  if (config.enrich) feed = await config.enrich(feed, { previous });
  const result = publicFeed(feed);
  const output = await page(config, base, result.profile);
  const stage = await mkdtemp(join(dirname(dest), '.universe-'));
  try {
    for (const name of assets) await copyFile(new URL('web/' + name, root), join(stage, name));
    await copyFile(new URL('LICENSE', root), join(stage, 'LICENSE.txt'));
    const notices = await readFile(new URL('THIRD_PARTY.md', root), 'utf8');
    await writeFile(
      join(stage, 'THIRD_PARTY.txt'),
      notices.replaceAll('](web/', '](').replace('in LICENSE.', 'in LICENSE.txt.'),
    );
    await writeFile(join(stage, 'index.html'), output);
    await writeFile(join(stage, 'universe.json'), JSON.stringify(result, null, 2) + '\n');
    for (const name of allowed) await rename(join(stage, name), join(dest, name));
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  return result;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: 'string' },
      data: { type: 'string' },
      demo: { type: 'boolean' },
      out: { type: 'string' },
      serve: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help || (!positionals.length && !values.config && !values.data && !values.demo)) {
    console.log(
      'node build.mjs <github-login> | --config portfolio.mjs | --data file.json | --demo\n  [--serve] [--out dist]',
    );
    if (!values.help) process.exitCode = 1;
    return;
  }
  if (positionals.length + [values.config, values.data, values.demo].filter(Boolean).length !== 1)
    throw new Error('Choose exactly one input.');
  let config,
    base = process.cwd();
  if (values.config) {
    const file = resolve(values.config);
    config = (await import(pathToFileURL(file))).default;
    base = dirname(file);
  } else if (values.demo) config = { data: fileURLToPath(new URL('example.json', root)) };
  else if (values.data) config = { data: values.data };
  else config = { github: positionals[0] };
  const directory = values.out ?? 'dist';
  const { GITHUB_TOKEN: token } = process.env;
  const feed = await build(config, { directory, base, token });
  console.log('Built ' + feed.projects.length + ' planets in ' + directory + '.');
  if (values.serve) serve(directory);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
