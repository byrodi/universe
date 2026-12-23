// Build-time data source. Only explicitly selected public fields enter the site.
const origin = 'https://api.github.com';
const sourceName = 'GitHub Releases';
const text = (value) => (typeof value === 'string' ? value : '');
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

function publicUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {}
  return '';
}

function client(fetch, token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2026-03-10',
    'User-Agent': 'project-universe',
  };
  if (token) headers.Authorization = 'Bearer ' + token;
  let exhausted = false;
  async function get(path) {
    if (exhausted) throw new Error('GitHub API quota exhausted.');
    let response;
    try {
      response = await fetch(origin + path, {
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error('GitHub request failed for ' + path + '.');
    }
    const header = (key) => response.headers.get(key);
    exhausted =
      header('x-ratelimit-remaining') === '0' ||
      response.status === 429 ||
      (response.status === 403 && header('retry-after') !== null);
    if (!response.ok) {
      throw new Error('GitHub returned HTTP ' + response.status + ' for ' + path + '.');
    }
    let value;
    try {
      value = await response.json();
    } catch {
      throw new Error('Invalid JSON from GitHub for ' + path + '.');
    }
    return { value, link: header('link') || '' };
  }

  // Keep the original host and path. A Link header can never redirect a token.
  async function pages(path, query, visit, { summarizeLargeLists = false } = {}) {
    for (let page = 1; ; page++) {
      const params = new URLSearchParams({ ...query, per_page: 100, page });
      const { value, link } = await get(path + '?' + params);
      if (!Array.isArray(value)) throw new Error('Expected a list from ' + path + '.');
      if (page === 1 && summarizeLargeLists && lastPage(link) > 3) {
        // With a single result per page, the last page number is the total.
        // If GitHub omits that link, fall through to ordinary pagination.
        const one = new URLSearchParams({ ...query, per_page: 1, page: 1 });
        const result = await get(path + '?' + one);
        const count = lastPage(result.link);
        if (count > 300 && Array.isArray(result.value) && result.value.length === 1) return count;
      }
      for (const row of value) visit(row);
      const next = link.match(/<([^>]+)>;\s*rel="next"/);
      if (!next) return;
      if (!value.length || Number(new URL(next[1], origin).searchParams.get('page')) !== page + 1)
        throw new Error('Invalid GitHub pagination for ' + path + '.');
    }
  }
  return {
    get,
    pages,
    get exhausted() {
      return exhausted;
    },
  };
}

function lastPage(link) {
  const last = link.match(/<([^>]+)>;\s*rel="last"/);
  if (!last) return null;
  const page = Number(new URL(last[1], origin).searchParams.get('page'));
  return isCount(page) ? page : null;
}

function downloadFields(url, downloads) {
  const sources = downloads ? [{ label: sourceName, count: downloads, url: url + '/releases' }] : [];
  return { downloads, sources };
}

async function releaseMetrics(api, path, url) {
  const releases = [];
  let downloads = 0;
  await api.pages(path + '/releases', {}, (release) => {
    // Authenticated maintainers can also see unpublished drafts.
    if (release.draft !== false || !release.published_at) return;
    releases.push({
      name: text(release.name) || text(release.tag_name),
      date: release.published_at,
      url: publicUrl(release.html_url),
    });
    for (const asset of release.assets) {
      if (!isCount(asset.download_count)) throw new Error('Missing asset download count.');
      downloads += asset.download_count;
    }
  });
  return { releases, ...downloadFields(url, downloads) };
}

async function pullMetrics(api, path, fullHistory) {
  const pullDates = [];
  const total = await api.pages(
    path + '/pulls',
    { state: 'all', sort: 'created', direction: 'asc' },
    (pull) => {
      if (!pull.created_at) throw new Error('Missing pull request date.');
      pullDates.push(pull.created_at);
    },
    { summarizeLargeLists: !fullHistory },
  );
  if (total != null) return { pulls: total };
  return { pulls: pullDates.length, pullDates };
}

// Keep each set of measurements atomic. A failed second page must never
// replace a previous full count with the subtotal from the first page.
function cachedMetrics(project, previous, metric) {
  if (!previous || project.url !== previous.url) return {};
  if (metric === 'pulls') {
    return { pulls: previous.pulls, pullDates: previous.pullDates };
  }
  const count = previous.sources?.length
    ? previous.sources.find((source) => source.label === sourceName)?.count
    : previous.downloads;
  return {
    releases: previous.releases,
    releaseHistory: previous.releaseHistory,
    ...(isCount(count) ? downloadFields(project.url, count) : {}),
  };
}

/** Fetch an owner's public profile and repositories. Pass a token only from a build environment. */
export async function githubFeed(
  username,
  {
    token,
    fetch = globalThis.fetch,
    includeForks = false,
    includeArchived = false,
    fullPullHistory = false,
    exclude = [],
    previous,
    warn = console.warn,
    strict = false,
  } = {},
) {
  if (typeof username !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(username))
    throw new Error('Use a GitHub login such as octocat.');
  const api = client(fetch, token);
  const userPath = '/users/' + username;
  const { value: user } = await api.get(userPath);
  if (text(user.login).toLowerCase() !== username.toLowerCase())
    throw new Error('Unexpected GitHub profile.');
  const url = 'https://github.com/' + user.login;
  const profile = {
    name: text(user.name).trim() || user.login,
    role: user.type === 'Organization' ? 'Organization' : 'Developer',
    intro: text(user.bio),
    about: text(user.bio),
    links: [{ label: 'GitHub', text: '@' + user.login, url }],
  };
  const skip = new Set(exclude.map((name) => name.toLowerCase()));
  const projects = [];
  await api.pages(userPath + '/repos', { type: 'owner' }, (repo) => {
    if (repo.private !== false || (repo.visibility && repo.visibility !== 'public')) return;
    if (text(repo.owner?.login).toLowerCase() !== username.toLowerCase()) return;
    if ((!includeForks && repo.fork) || (!includeArchived && repo.archived)) return;
    const name = text(repo.name);
    if (skip.has(name.toLowerCase())) return;
    if (!/^[\w.-]{1,160}$/.test(name) || name === '.' || name === '..')
      throw new Error('Invalid GitHub repository name.');
    projects.push({
      id: name,
      name,
      url: url + '/' + name,
      description: text(repo.description),
      homepage: publicUrl(repo.homepage),
      language: text(repo.language),
      topics: (repo.topics ?? []).filter((topic) => typeof topic === 'string'),
      createdAt: repo.created_at,
      stars: repo.stargazers_count,
      forks: repo.forks_count,
    });
  });
  const cached = new Map((previous?.projects ?? []).map((p) => [p.id ?? p.name, p]));
  let missing = 0;
  for (const project of projects) {
    const path = '/repos/' + user.login + '/' + project.name;
    for (const [metric, collect] of [
      ['releases', releaseMetrics],
      ['pulls', (api, path) => pullMetrics(api, path, fullPullHistory)],
    ]) {
      try {
        Object.assign(project, await collect(api, path, project.url));
      } catch (error) {
        if (strict) throw error;
        if (!api.exhausted) warn('Could not update ' + metric + ' for ' + project.name + '.');
        else missing++;
        Object.assign(project, cachedMetrics(project, cached.get(project.id), metric));
      }
    }
  }
  if (missing)
    warn('GitHub API quota exhausted. ' + missing + ' metric requests used cached or missing values.');
  return { version: 1, profile, asOf: new Date().toISOString(), projects };
}
