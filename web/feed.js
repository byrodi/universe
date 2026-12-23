// Input adapter. Rendering and camera code never need to know about a data provider.
(function (scope) {
  'use strict';
  const text = (value) => (typeof value === 'string' ? value : '');
  function object(value, path) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error(path + ' must be an object.');
    return value;
  }
  function list(value, path) {
    if (value == null) return [];
    if (!Array.isArray(value)) throw new Error(path + ' must be an array.');
    return value;
  }
  function counter(value, path) {
    if (value == null) return null;
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(path + ' must be a non-negative integer.');
    return value;
  }
  function timestamp(value, path) {
    if (value == null || value === '') return null;
    if (!/^\d{4}-\d\d-\d\d(?:T.*)?$/.test(text(value)) || !Number.isFinite(Date.parse(value)))
      throw new Error(path + ' must be an ISO date.');
    return new Date(value).toISOString();
  }
  function external(value) {
    if (!value) return '';
    try {
      const u = new URL(value);
      return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
    } catch {
      return '';
    }
  }
  function project(row, index, seen) {
    const k = 'projects[' + index + ']';
    object(row, k);
    const id = typeof row.id === 'number' ? String(row.id) : (row.id ?? row.name);
    if (!/^[a-zA-Z0-9._-]{1,160}$/.test(text(id)) || ['.', '..'].includes(id))
      throw new Error(k + ' needs a valid id or repository name.');
    if (seen.has(id)) throw new Error('Duplicate project ID “' + id + '”.');
    seen.add(id);
    const sources = list(row.sources, k + '.sources').map((s, i) => {
      object(s, k + '.sources[' + i + ']');
      const count = counter(s.count, k + '.sources[' + i + '].count');
      if (count == null) throw new Error('Each download source needs a count.');
      return { label: text(s.label) || 'Downloads', count, url: external(s.url) };
    });
    const sum = sources.reduce((sum, s) => sum + s.count, 0);
    const downloads = counter(row.downloads ?? (sources.length ? sum : null), k + '.downloads');
    const log = list(Array.isArray(row.releases) ? row.releases : row.releaseHistory, k + '.releaseHistory')
      .map((r, i) => {
        const path = k + '.releases[' + i + ']';
        object(r, path);
        return {
          name: text(r.name) || text(r.tag_name) || 'Release',
          date: timestamp(r.date ?? r.published_at, path + '.date'),
          url: external(r.url ?? r.html_url),
        };
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const releaseCount = counter(
      Array.isArray(row.releases) ? log.length : (row.releases ?? (log.length || null)),
      k + '.releases',
    );
    const history = list(row.history, k + '.history')
      .map((h, i) => {
        const path = k + '.history[' + i + ']';
        object(h, path);
        const date = timestamp(h.date, path + '.date'),
          downloads = counter(h.downloads, path + '.downloads');
        if (!date || downloads == null) throw new Error(path + ' needs a date and a download count.');
        return { date: date.slice(0, 10), downloads };
      })
      .sort((a, b) => a.date.localeCompare(b.date));
    const surface = counter(row.surface, k + '.surface');
    if (surface != null && surface > 9) throw new Error(k + '.surface must be between 0 and 9.');
    const url = external(row.html_url ?? row.url);
    const category = text(row.category),
      language = text(row.language);
    const title = text(row.name) || id;
    return {
      id,
      title,
      description: text(row.description),
      category,
      language,
      subtitle: [category, language].filter(Boolean).join(' · ') || 'Project',
      topics: list(row.topics, k + '.topics').filter((v) => typeof v === 'string'),
      url,
      homepage: external(row.homepage),
      surface,
      createdAt: timestamp(row.createdAt ?? row.created_at, k + '.createdAt'),
      pulls: counter(row.pulls ?? row.pullRequests, k + '.pulls'),
      pullDates: list(row.pullDates, k + '.pullDates')
        .map((v) => timestamp(v, k + '.pullDates'))
        .filter(Boolean),
      stars: counter(row.stars ?? row.stargazers_count, k + '.stars'),
      forks: counter(row.forks ?? row.forks_count, k + '.forks'),
      releases: releaseCount,
      releaseHistory: log,
      downloads,
      sources,
      history,
      historySource: text(row.historySource),
    };
  }
  function parse(input) {
    if (typeof input === 'string') input = JSON.parse(input);
    const raw = Array.isArray(input) ? { projects: input } : object(input, 'Universe');
    if (raw.version != null && raw.version !== 1) throw new Error('Unsupported universe data version.');
    if (!Array.isArray(raw.projects)) throw new Error('Expected a projects array.');
    const p = object(raw.profile ?? {}, 'profile');
    const profile = {
      name: text(p.name).trim() || 'Project Universe',
      role: text(p.role) || 'Portfolio',
      intro: text(p.intro),
      about: text(p.about),
      links: list(p.links, 'profile.links')
        .map((l) => {
          object(l, 'profile.links entry');
          return { label: text(l.label) || 'Website', text: text(l.text), url: external(l.url) };
        })
        .filter((l) => l.url),
    };
    const seen = new Set(),
      projects = raw.projects.map((p, i) => project(p, i, seen));
    return { profile, projects, asOf: timestamp(raw.asOf, 'asOf') };
  }

  // Only a configured JSON resource is polled. User imports and programmatic
  // updates take precedence over in-flight requests until reload() is called.
  function connect(apply, fail) {
    const spec = document.getElementById('universe-feed');
    const embedded = spec.textContent.trim();
    const source = spec.dataset.src;
    const interval = Number(spec.dataset.refreshSeconds) * 1000;
    let ticket = 0,
      timer = null,
      mode = 'default',
      last = null;
    function publish(payload, label) {
      const data = parse(payload);
      const json = JSON.stringify(data);
      if (last !== json || mode !== label) {
        apply(data, label);
        last = json;
      }
      mode = label;
      return data.projects.length;
    }
    function setData(payload, label = 'session') {
      const result = publish(payload, label);
      ++ticket;
      clearTimeout(timer);
      return result;
    }
    async function reload() {
      const request = ++ticket;
      clearTimeout(timer);
      try {
        if (embedded) return publish(embedded, 'embedded');
        if (!source || location.protocol === 'file:')
          throw new Error('Choose a JSON file in Projects or open the standalone HTML.');
        const res = await fetch(source, {
          cache: 'no-store',
          credentials: 'omit',
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) throw new Error('Data file unavailable (HTTP ' + res.status + ').');
        const payload = await res.json();
        if (request !== ticket) return;
        return publish(payload, 'source');
      } finally {
        if (
          request === ticket &&
          !embedded &&
          interval > 0 &&
          location.protocol !== 'file:' &&
          ['default', 'source'].includes(mode)
        ) {
          timer = setTimeout(() => reload().catch(fail), interval);
        }
      }
    }
    return {
      setData,
      reload,
      async importFile(file) {
        const value = await file.text();
        return setData(value, 'file');
      },
    };
  }
  scope.UniverseFeed = { parse, connect };
})(globalThis);
