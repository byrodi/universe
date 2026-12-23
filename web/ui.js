(() => {
  'use strict';
  const $ = (q) => document.querySelector(q),
    $$ = (q) => Array.from(document.querySelectorAll(q));
  const paths = {
    move: 'M2 12h20m-3-3 3 3-3 3M5 9l-3 3 3 3M12 2v20M9 5l3-3 3 3M9 19l3 3 3-3',
    expand: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
    sync: 'M21 10a9 9 0 00-15-5L3 8m0-6v6h6m-6 6a9 9 0 0015 5l3-3m0 6v-6h-6',
    external: 'M5 19L19 5M6 5h13v13',
    settings:
      'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    guide: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
    orbit: 'M21 12a9 9 0 11-2.6-6.4 M14 12a2 2 0 11-4 0 2 2 0 014 0 M22 6a2 2 0 11-4 0 2 2 0 014 0M3 19L17 7',
    history: 'M2 4v6h6M2 10a10 10 0 119 12 10 10 0 01-8-5M12 6v6l4 2',
    pause: 'M8 5v14M16 5v14',
    play: 'M6 4l13 8-13 8Z',
    focus: 'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M15 12a3 3 0 11-6 0 3 3 0 016 0',
    mute: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6M22 9l-6 6',
    volume: 'M3 9h4l5-5v16l-5-5H3z M16 8a6 6 0 010 8M19 5a10 10 0 010 14',
    minus: 'M4 12h16',
    plus: 'M4 12h16 M12 4v16',
    left: 'M21 12H3M11 4l-8 8 8 8',
    right: 'M3 12h18 M13 4l8 8-8 8',
    up: 'M12 21V3M4 11l8-8 8 8',
    x: 'M5 5l14 14M5 19L19 5',
    search: 'M18 10a8 8 0 11-16 0 8 8 0 0116 0M16 16l6 6',
    copy: 'M9 9h12v12H9z M15 5V3H3v12h2',
    reset: 'M1 12h22M4 8l-3 4 3 4M20 8l3 4-3 4',
    chev: 'M9 5l7 7-7 7',
    star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  };
  const ic = (k, s = 18) =>
    '<svg width="' +
    s +
    '" height="' +
    s +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    paths[k] +
    '"/></svg>';
  $$('[data-icon]').forEach((n) => (n.innerHTML = ic(n.dataset.icon)));
  const h = (x) =>
    String(x ?? '').replace(
      /[<>"'&]/g,
      (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const button = (a, v, cl = '', label = '') =>
    '<button type="button" class="' +
    cl +
    '" data-act="' +
    h(a) +
    '" ' +
    (label ? 'aria-label="' + h(label) + '" title="' + h(label) + '"' : '') +
    '>' +
    v +
    '</button>';
  const link = (url, content, cl = '') =>
    '<a class="' +
    cl +
    '" href="' +
    h(/^https:\/\//.test(url) ? url : '#') +
    '" target="_blank" rel="noopener noreferrer">' +
    content +
    '</a>';
  const dia = $('#dialog'),
    body = document.body,
    detail = $('#detail'),
    hist = $('#history');
  const sky = createSky(
    $('#space'),
    (id) => {
      if (view === 'time') {
        stopClock();
        showEra(id);
      } else openPlanet(id);
    },
    home,
  );
  let data = UniverseFeed.parse([]),
    items = [],
    lookup = new Map(),
    mode = 'default',
    initialized = false;
  let view = 'map',
    selected = '',
    filter = '',
    playing = false,
    sound = false,
    paused = matchMedia('(prefers-reduced-motion: reduce)').matches,
    timer,
    era = [],
    eraIndex = 0,
    ctx,
    ambient,
    toastTimer,
    expanded = false,
    currentRate = 1;
  const n = (x) => Number(x).toLocaleString('en-US');
  const units = (v, unit) => n(v) + ' ' + unit + (v === 1 ? '' : 's');
  const date = (v, year = true) =>
    v
      ? new Date(v).toLocaleDateString('en-US', {
          timeZone: 'UTC',
          month: 'short',
          day: 'numeric',
          year: year ? 'numeric' : undefined,
        })
      : '';
  const day = (v) => v?.slice(0, 10);
  const target = (id) => lookup.get(id);
  const catalogLabel = () =>
    (({ embedded: 'Sample data', source: 'JSON feed', file: 'Local file', session: 'Session data' })[mode] ||
      'No data') + (data.asOf ? ' · ' + date(data.asOf) : '');
  function notify(message, id) {
    const toast = $('.notice');
    toast.innerHTML = id ? button('planet:' + id, h(message) + ic('right', 16)) : h(message);
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 5500);
  }
  function report(error) {
    const message =
      error instanceof SyntaxError
        ? 'Invalid JSON. Check the file syntax.'
        : error.message || 'Unable to read project data.';
    if (dia.open && $('#sourceStatus')) $('#sourceStatus').textContent = message;
    else notify(message);
  }
  function namedProfile() {
    const [first, ...rest] = data.profile.name.split(/\s+/);
    return (
      h(first) + (rest.length ? '<br><em>' + h(rest.join(' ')) + '<span>.</span></em>' : '<span>.</span>')
    );
  }
  function mainTitle() {
    return data.profile.name === 'Project Universe'
      ? data.profile.name
      : data.profile.name + ' — Project Universe';
  }
  function homepage() {
    const p = data.profile,
      hub = $('.hub');
    const github = p.links.find((v) => v.label.toLowerCase() === 'github');
    hub.hidden = !github;
    if (github) hub.href = github.url;
    else hub.removeAttribute('href');
    $('.connect').hidden = !p.links.length;
    $('#role').textContent = p.role;
    $('.hero h1').innerHTML = namedProfile();
    $('.intro').textContent = p.intro;
    if (!selected) document.title = mainTitle();
  }
  function caption(p) {
    if (p.downloads) return units(p.downloads, 'download');
    if (p.stars) return units(p.stars, 'star');
    if (p.pulls) return units(p.pulls, 'PR');
    return p.language || p.category || 'Project';
  }
  function ingest(next, origin) {
    const previous = lookup,
      focused = target(selected),
      sameSource = mode === origin;
    mode = origin;
    data = next;
    items = next.projects
      .map((p) => ({ ...p, model: Orbits.model(p), caption: caption(p) }))
      .sort(
        (a, b) =>
          b.model.radius - a.model.radius ||
          (b.createdAt || '').localeCompare(a.createdAt || '') ||
          a.id.localeCompare(b.id, 'en'),
      );
    lookup = new Map(items.map((p) => [p.id, p]));
    const retained = new Map([...previous.values()].filter((o) => target(o.id)).map((o) => [o.id, o.rank]));
    const occupied = new Set(retained.values());
    let free = 0;
    for (const p of items) {
      if (retained.has(p.id)) p.rank = retained.get(p.id);
      else {
        while (occupied.has(free)) free++;
        p.rank = free;
        occupied.add(free++);
      }
    }
    $('#number').textContent = items.length;
    homepage();
    era = timelineDates();
    $('.time').disabled = era.length < 2;
    if (dia.open && $('#query')) {
      results();
      $('#dialog h2 sup').textContent = items.length;
      $('#catalogDate').textContent = catalogLabel();
      $('#sourceStatus').textContent = '';
      $('#syncName').textContent = ['file', 'session'].includes(mode) ? 'Reset' : 'Reload';
      $('#reloadData').hidden = mode === 'embedded';
    }
    if (initialized && sameSource && view === 'map' && !dia.open) {
      const newItems = items.filter((p) => !previous.has(p.id));
      if (newItems.length) {
        sky.highlight(newItems.map((p) => p.id));
        setTimeout(() => {
          if (view === 'map') sky.highlight([]);
        }, 5500);
        notify(
          newItems.length === 1 ? 'New planet · ' + newItems[0].title : n(newItems.length) + ' new planets',
          newItems[0].id,
        );
      }
    }
    initialized = true;
    sky.set(items);
    if (view === 'time') {
      stopClock();
      if (era.length < 2) home();
      else historyMode();
      return;
    }
    if (selected && !target(selected)) home();
    else if (focused) {
      const pos = $('.fact').scrollTop,
        opened = $$('.fact details[open]').map((d) => d.className);
      openPlanet(selected, true);
      $$('.fact details').forEach((d) => (d.open = opened.includes(d.className)));
      $('.fact').scrollTop = pos;
    }
    if (!selected && view === 'map' && !dia.open) openURL();
  }
  function openURL() {
    const hash = location.hash.slice(9);
    if (location.hash.startsWith('#project=') && hash !== selected && target(hash)) openPlanet(hash);
  }
  function tone(hz = 430) {
    if (!ctx || !sound) return;
    let t = ctx.currentTime,
      osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.034, t + 0.026);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 1.4);
  }
  function audio() {
    if (!ctx) {
      ctx = new AudioContext();
      ambient = ctx.createGain();
      ambient.gain.value = 0;
      ambient.connect(ctx.destination);
      for (let [i, hz] of [82.407, 123.47, 164.81, 246.94, 329.63, 493.88].entries()) {
        let osc = ctx.createOscillator(),
          gain = ctx.createGain(),
          lfo = ctx.createOscillator(),
          g = ctx.createGain();
        osc.frequency.value = hz;
        gain.gain.value = 0.028 / (i + 1);
        lfo.frequency.value = 0.065 + i * 0.009;
        g.gain.value = 0.021 / (i + 1);
        lfo.connect(g);
        g.connect(gain.gain);
        osc.connect(gain);
        gain.connect(ambient);
        osc.start();
        lfo.start();
      }
    }
    ctx.resume();
    sound = !sound;
    ambient.gain.setTargetAtTime(sound ? 1 : 0, ctx.currentTime, 0.25);
    tone();
    toggleIcon('sound', sound ? 'volume' : 'mute', sound ? 'Mute sound' : 'Enable sound', sound);
  }
  function toggleIcon(id, icon, title, on) {
    let el = $('#' + id);
    el.title = title;
    el.setAttribute('aria-label', title);
    el.setAttribute('aria-pressed', String(on));
    el.innerHTML = ic(icon);
    el.classList.toggle('on', on);
  }
  function state(name) {
    if (dia.open) dia.close();
    if (name !== 'planet') {
      selected = '';
      sky.select('');
      detail.innerHTML = '';
      urlState('');
    }
    if (name !== 'time') {
      stopClock();
      if (view === 'time') sky.set(items);
      hist.innerHTML = '';
    }
    sky.highlight([]);
    expanded = false;
    sky.expand(false);
    $('.notice').hidden = true;
    body.className = { planet: 'detail', time: 'inHistory' }[name] || '';
    view = name;
  }
  function home() {
    state('map');
    sky.reset();
    document.title = mainTitle();
  }
  function urlState(id) {
    try {
      let dest = location.href.split('#')[0] + (id ? '#project=' + encodeURIComponent(id) : '');
      if (dest !== location.href) history.replaceState(null, '', dest);
    } catch {}
  }
  function growth(p) {
    const series = p.history;
    if (series.length < 2) return '';
    const a = series[0],
      z = series.at(-1),
      delta = z.downloads - a.downloads,
      peak = series.reduce((max, h) => Math.max(max, h.downloads), 1);
    const row = (s) =>
      '<div class="observation"><span>' +
      date(s.date) +
      '</span><span class="meter"><i style="width:' +
      (100 * s.downloads) / peak +
      '%"></i></span><b>' +
      n(s.downloads) +
      '</b></div>';
    return (
      '<details class="releases growth"><summary>' +
      (p.historySource ? h(p.historySource) + ' downloads' : 'Downloads') +
      ' <span>' +
      (delta > 0 ? '+' : '') +
      n(delta) +
      '</span></summary>' +
      [a, z].map(row).join('') +
      '</details>'
    );
  }
  function releaseList(p) {
    if (!p.releaseHistory.length) return '';
    return (
      '<details class="releases changelog"><summary>Release history · ' +
      n(p.releaseHistory.length) +
      '</summary>' +
      p.releaseHistory
        .map((rel) => {
          const content =
            h(rel.name) + '<span class="releaseDate">' + date(rel.date) + (rel.url ? ' ↗' : '') + '</span>';
          return rel.url ? link(rel.url, content) : '<div class="release-row">' + content + '</div>';
        })
        .join('') +
      '</details>'
    );
  }
  function openPlanet(id, refresh = false) {
    const p = target(id);
    if (!p) return;
    const i = items.indexOf(p),
      m = p.model,
      keepFlight = expanded && !refresh;
    if (!refresh) {
      state('planet');
      selected = id;
      sky.select(id);
      urlState(id);
      tone(240 + i * 21);
    }
    document.title = p.title + ' — ' + data.profile.name;
    const value = (num, unit) =>
      num == null
        ? ''
        : '<div><strong>' + n(num) + '</strong><small>' + unit + (num === 1 ? '' : 's') + '</small></div>';
    const counts =
      value(p.downloads, 'download') +
      value(p.pulls, 'PR') +
      value(p.releases, 'release') +
      value(p.stars, 'star') +
      value(p.forks, 'fork');
    const sources = p.sources
      .map((s) => (s.url ? link(s.url, h(s.label) + ' ↗') : h(s.label)) + ' · ' + n(s.count))
      .join(' &nbsp; + &nbsp; ');
    const info = [p.createdAt ? 'Created ' + date(p.createdAt) : '', p.language]
      .filter(Boolean)
      .map(h)
      .join(' · ');
    const measurements =
      '<details class="releases sizeinfo"><summary>Radius ' +
      n(+m.radius.toFixed(1)) +
      ' · ' +
      units(m.rings, 'ring') +
      ' · ' +
      units(m.moons, 'moon') +
      '</summary><p class="source">Radius reflects downloads, pull requests, stars, forks and releases. Only reported counts contribute.</p>' +
      '</details>';
    const isGitHub = p.url.startsWith('https://github.com/');
    const actions =
      (p.homepage && p.homepage !== p.url
        ? link(p.homepage, 'Visit project ' + ic('external', 16), 'pill filled')
        : '') +
      (p.url
        ? link(
            p.url,
            (isGitHub ? 'View on GitHub' : 'Open project') + ic('external', 15),
            p.homepage && p.homepage !== p.url ? 'pill' : 'pill filled',
          )
        : '');
    const next =
      button('prev', ic('left'), '', 'Previous project') +
      '<span class="mono">' +
      String(i + 1).padStart(2, '0') +
      ' / ' +
      items.length +
      '</span>' +
      button('next', ic('right'), '', 'Next project');
    detail.innerHTML =
      button('home', ic('left') + ' Back to orbit', 'back') +
      '<section class="fact"><div class="eyebrow">' +
      h(p.subtitle) +
      '</div><h2>' +
      h(p.title) +
      '</h2>' +
      (p.description ? '<p class="lead">' + h(p.description) + '</p>' : '') +
      (counts ? '<div class="facts">' + counts + '</div>' : '') +
      '<div class="source">' +
      [sources, info].filter(Boolean).join('<br>') +
      '</div>' +
      (actions ? '<div class="actions">' + actions + '</div>' : '') +
      growth(p) +
      measurements +
      releaseList(p) +
      '</section>' +
      '<div class="orbitTitle">' +
      h(p.title) +
      '</div><div class="worldnote">' +
      button('minus', ic('minus', 17), '', 'Zoom out') +
      button(
        'expand',
        ic('expand', 15) + '<span>' + (expanded ? 'Details' : 'Explore') + '</span>',
        'openwide',
        'Toggle full view',
      ) +
      button('plus', ic('plus', 17), '', 'Zoom in') +
      '</div>' +
      (items.length > 1 ? '<div class="prevnext">' + next + '</div>' : '');
    if (keepFlight) expand();
    if (!refresh) $('.back').focus({ preventScroll: true });
  }
  function expand() {
    expanded = !expanded;
    body.classList.toggle('expanded', expanded);
    sky.expand(expanded);
    $('.openwide span').textContent = expanded ? 'Details' : 'Explore';
  }
  function nextPlanet(delta) {
    const i = items.findIndex((o) => o.id === selected);
    if (items.length) openPlanet(items[(i + items.length + delta) % items.length].id);
  }
  function modal(title, content, width = 710, settings = false) {
    dia.classList.toggle('settings', settings);
    dia.setAttribute('aria-labelledby', 'dialog-title');
    dia.innerHTML =
      '<div class="content"><div class="line dialoghead"><h2 id="dialog-title">' +
      title +
      '</h2>' +
      button('close', ic('x'), 'close', 'Close') +
      '</div>' +
      content +
      '</div>';
    dia.style.maxWidth = width + 'px';
    if (!dia.open) dia.showModal();
    dia.scrollTop = 0;
    sky.hide(true);
  }
  dia.addEventListener('close', () => sky.hide(dia.open));
  dia.onclick = (e) => {
    if (e.target === dia) {
      let r = dia.getBoundingClientRect();
      if (e.clientX < r.x || e.clientY < r.y || e.clientX > r.right || e.clientY > r.bottom) dia.close();
    }
  };
  function catalog() {
    filter = '';
    modal(
      'Projects <sup>' + items.length + '</sup>',
      '<label class="filter">' +
        ic('search', 18) +
        '<input type="search" placeholder="Search by project, language or topic" id="query" aria-label="Search projects" autocomplete="off"></label>' +
        '<div class="chips"></div><div class="syncbar"><span id="catalogDate">' +
        catalogLabel() +
        '</span><div class="feedtools">' +
        '<button data-act="sync" id="reloadData" ' +
        (mode === 'embedded' ? 'hidden' : '') +
        '>' +
        ic('sync', 14) +
        '<span id="syncName">' +
        (['file', 'session'].includes(mode) ? 'Reset' : 'Reload') +
        '</span></button>' +
        button('importData', 'Load JSON ' + ic('up', 14)) +
        '</div></div><div class="feedStatus" role="status" id="sourceStatus"></div><div id="results"></div>',
    );
    $('#query').oninput = results;
    $('#query').onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        $('#results button')?.click();
      }
    };
    results();
    if (innerWidth > 750) $('#query').focus();
  }
  async function sync() {
    const btn = $('#reloadData');
    if (btn) btn.disabled = true;
    try {
      const count = await loader.reload();
      if ($('#sourceStatus'))
        $('#sourceStatus').textContent = count == null ? '' : units(count, 'project') + ' loaded.';
    } catch (e) {
      report(e);
    } finally {
      if (btn) btn.disabled = false;
    }
  }
  $('#load-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const count = await loader.importFile(file);
      if ($('#query')) {
        $('#query').value = '';
        filter = '';
        results();
      }
      home();
      notify(units(count, 'project') + ' loaded from ' + file.name);
    } catch (error) {
      report(error);
    }
  });
  function results() {
    const q = $('#query').value.toLowerCase().trim();
    const categories = [...new Set(items.map((p) => p.category).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'en'),
    );
    if (!categories.includes(filter)) filter = '';
    $('.chips').innerHTML = categories.length
      ? ['', ...categories]
          .map((tag) => button('filter:' + tag, h(tag || 'All'), tag === filter ? 'active' : ''))
          .join('')
      : '';
    const rows = items.filter(
      (o) =>
        (!filter || o.category === filter) &&
        [o.id, o.title, o.subtitle, o.description, ...o.topics].join(' ').toLowerCase().includes(q),
    );
    $('#results').innerHTML =
      rows
        .map((o) => {
          const meta = o.downloads
            ? n(o.downloads) + ' ↓<small>downloads</small>'
            : o.stars != null
              ? units(o.stars, 'star') +
                (o.pulls != null ? '<small>' + units(o.pulls, 'PR') + '</small>' : '')
              : h(o.language);
          return button(
            'planet:' + o.id,
            '<i class="planet" style="background-image:var(--planet-' +
              o.model.material +
              ')"></i><span><b>' +
              h(o.title) +
              '</b><small>' +
              h(o.description || o.subtitle) +
              '</small></span><span>' +
              meta +
              '</span><i class="arrow">' +
              ic('chev', 16) +
              '</i>',
            'project',
          );
        })
        .join('') ||
      '<p class="sub" style="margin:22px 0">' +
        (items.length
          ? 'No projects match your search.'
          : 'No projects yet. Load a JSON file to populate this system.') +
        '</p>';
  }
  function contacts() {
    modal(
      'Contact',
      data.profile.links
        .map((l) => link(l.url, h(l.label) + '<small>' + h(l.text) + '</small>' + ic('external'), 'contact'))
        .join(''),
      510,
    );
  }
  function about() {
    const available = items.filter((p) => p.downloads != null),
      total = available.reduce((a, p) => a + p.downloads, 0);
    const p = data.profile;
    modal(
      h(p.name),
      '<div class="prose"><p>' +
        h(p.about || p.intro) +
        '</p></div><div class="aboutcount">' +
        n(available.length ? total : items.length) +
        '</div><p class="source">' +
        (available.length
          ? 'Downloads across ' + units(available.length, 'project')
          : 'Projects in this system') +
        (data.asOf ? ' · ' + date(data.asOf) : '') +
        '</p>' +
        '<div class="actions">' +
        button('catalog', 'All projects ' + ic('right'), 'pill filled') +
        (p.links.length ? button('contact', 'Contact', 'pill') : '') +
        '</div>',
      610,
    );
  }
  function atlas() {
    modal(
      'Map guide',
      '<div class="prose"><p>Drag to rotate the system. Zoom in over a planet with the scroll wheel or a pinch gesture to see its project. You can also select the planet or its name. Zoom out to return to the whole system.</p></div>' +
        '<div class="cols"><p><b>Planets</b>Each project has its own planet. Use Projects to find one by name, language or topic.</p>' +
        '<p><b>Size</b>Downloads, pull requests, stars, forks and releases increase the radius. Each additional event has a smaller effect.</p>' +
        '<p><b>Rings and moons</b>Each release adds a ring and each fork adds a moon. Up to 12 rings and 5 moons are visible. All counts still contribute to the radius.</p>' +
        '<p><b>Time</b>Change orbital speed with the speed control. Project history shows dated events and recorded download counts when available.</p></div>' +
        '<p class="source">Choose Explore for a full view. Use the arrow keys to rotate the map or switch projects, + and − to zoom, and Esc to go back.</p><div class="actions">' +
        (era.length >= 2 ? button('timeline', ic('history') + ' History', 'pill filled') : '') +
        button('catalog', 'Projects', 'pill') +
        '</div>',
      660,
    );
  }
  function menu() {
    const row = (id, icon, label, extra = '') =>
      button(id, ic(icon, 17) + label + '<small>' + extra + '</small>' + ic('chev', 14), 'setting');
    const links = [
      ['home', 'Universe'],
      ['catalog', 'Projects · ' + items.length],
      ...(era.length > 1 ? [['timeline', 'Project history']] : []),
      ['about', 'About'],
      ...(data.profile.links.length ? [['contact', 'Contact']] : []),
    ];
    modal(
      'Settings',
      row('atlas', 'guide', 'Map guide') +
        row('pause', paused ? 'play' : 'pause', paused ? 'Resume motion' : 'Pause motion') +
        row('rate', 'orbit', 'Orbital speed', currentRate + '×') +
        row('sound', sound ? 'volume' : 'mute', 'Sound', sound ? 'On' : 'Off') +
        row('home', 'focus', 'Reset view') +
        '<div class="quicklinks">' +
        links.map(([id, label]) => button(id, label)).join('') +
        '</div>',
      315,
      true,
    );
  }
  function stopClock() {
    playing = false;
    clearInterval(timer);
  }
  function timelineDates() {
    const dates = new Set();
    if (data.asOf) dates.add(day(data.asOf));
    for (const o of items) {
      if (o.createdAt) dates.add(day(o.createdAt));
      for (const r of o.releaseHistory) if (r.date) dates.add(day(r.date));
      for (const t of o.pullDates) dates.add(day(t));
      for (const t of o.history) dates.add(t.date);
    }
    return [...dates].sort();
  }
  function historyMode() {
    if (era.length < 2) return;
    state('time');
    sky.reset();
    eraIndex = era.length - 1;
    const steps = Array.from({ length: Math.min(5, era.length) }, (_, i) =>
      Math.round((i * eraIndex) / Math.min(4, eraIndex)),
    );
    hist.innerHTML =
      '<div class="note"></div><div class="ruler">' +
      button('run', ic('play'), 'close', 'Play history') +
      '<div class="timeline"><div class="ticks">' +
      era.map((v, i) => '<i style="left:' + (100 * i) / eraIndex + '%"></i>').join('') +
      '</div>' +
      '<input id="when" type="range" min="0" max="' +
      eraIndex +
      '" step="1" value="' +
      eraIndex +
      '" aria-label="Map date"><div class="dates">' +
      steps.map((i) => '<span>' + date(era[i], false) + '</span>').join('') +
      '</div></div>' +
      button('home', 'Latest', 'pill') +
      '</div>';
    $('#when').oninput = (e) => {
      stopClock();
      eraIndex = +e.target.value;
      showEra();
    };
    showEra();
  }
  function showEra(id) {
    const stamp = era[eraIndex],
      end = eraIndex === era.length - 1,
      events = [],
      history = [],
      filtered = [];
    for (const p of items) {
      const firstEvent =
        day(p.createdAt) ||
        [
          ...p.history.map((v) => v.date),
          ...p.releaseHistory.map((v) => day(v.date)),
          ...p.pullDates.map(day),
        ]
          .filter(Boolean)
          .sort()[0];
      if (!end && (!firstEvent || firstEvent > stamp)) continue;
      const at = end ? p : Orbits.recorded(p, stamp);
      filtered.push({ ...at, caption: caption(at) });
      const pr = p.pullDates.filter((d) => day(d) === stamp).length;
      if (pr) events.push([p.id, '+' + units(pr, 'PR')]);
      if (day(p.createdAt) === stamp) events.push([p.id, 'Created']);
      for (const r of p.releaseHistory) if (day(r.date) === stamp) events.push([p.id, r.name]);
      for (const h of p.history) if (h.date === stamp) history.push([p.id, n(h.downloads) + ' ↓']);
    }
    const show = id ? [[id, 'Open project']] : events.length ? events : history;
    sky.set(filtered);
    sky.highlight(show.map((e) => e[0]));
    $('#when').value = eraIndex;
    $('#when').setAttribute('aria-valuetext', date(stamp));
    const total = filtered.reduce((sum, o) => sum + (o.releases || 0), 0),
      control = $('[data-act=run]');
    control.innerHTML = ic(playing ? 'pause' : 'play');
    control.setAttribute('aria-label', playing ? 'Pause' : 'Play history');
    $('.note').innerHTML =
      '<div class="eyebrow">History · ' +
      (eraIndex + 1) +
      ' / ' +
      era.length +
      '</div><h2>' +
      date(stamp) +
      '</h2>' +
      show
        .slice(0, 5)
        .map(([v, s]) => button('planet:' + v, h(target(v).title) + ' · ' + h(s) + ic('right', 14), 'goto'))
        .join('') +
      '<p class="sub">' +
      units(filtered.length, 'project') +
      ' · ' +
      units(total, 'release') +
      '</p>';
    if (playing) tone([220, 277, 329, 415, 440, 554, 659][eraIndex % 7]);
  }
  function run() {
    if (playing) {
      stopClock();
      showEra();
      return;
    }
    playing = true;
    if (eraIndex >= era.length - 1) eraIndex = 0;
    showEra();
    timer = setInterval(() => {
      if (++eraIndex >= era.length - 1) {
        eraIndex = era.length - 1;
        stopClock();
      }
      showEra();
    }, 1600);
  }
  const actions = {
    home,
    catalog,
    about,
    menu,
    contact: contacts,
    sync,
    importData: () => $('#load-file').click(),
    expand,
    rate: () => {
      currentRate = { 1: 10, 10: 60, 60: 1 }[currentRate];
      sky.speed(currentRate);
      $('#rate').textContent = currentRate + '×';
      if (paused) actions.pause();
      if (dia.open) dia.close();
    },
    atlas,
    sound: () => {
      audio();
      if (dia.open) dia.close();
    },
    close: () => dia.close(),
    next: () => nextPlanet(1),
    prev: () => nextPlanet(-1),
    timeline: historyMode,
    run,
    reset: () => sky.reset(),
    plus: () => sky.zoomBy(1.3),
    minus: () => sky.zoomBy(1 / 1.3),
    pause: () => {
      if (dia.open) dia.close();
      paused = !paused;
      sky.pause(paused);
      toggleIcon('motion', paused ? 'play' : 'pause', paused ? 'Resume motion' : 'Pause motion', paused);
    },
  };
  document.addEventListener('click', (e) => {
    let button = e.target.closest('button[data-act]');
    if (!button) return;
    let a = button.dataset.act;
    if (Object.hasOwn(actions, a)) actions[a]();
    else if (a.startsWith('planet:')) openPlanet(a.slice(7));
    else if (a.startsWith('filter:')) {
      filter = a.slice(7);
      results();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (dia.open) return;
    if (e.key === 'Escape' && expanded) {
      expand();
      return;
    }
    if (e.key === 'Escape') {
      home();
      return;
    }
    if (e.target.matches('input,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!selected && e.key.startsWith('Arrow')) {
      e.preventDefault();
      sky.rotate(
        { ArrowLeft: -0.2, ArrowRight: 0.2 }[e.key] || 0,
        { ArrowUp: 0.2, ArrowDown: -0.2 }[e.key] || 0,
      );
    }
    if (e.key === 'ArrowRight' && selected) nextPlanet(1);
    if (e.key === 'ArrowLeft' && selected) nextPlanet(-1);
    if (e.key === '+' || e.key === '=') actions.plus();
    if (e.key === '-') actions.minus();
  });
  for (let i = 0; i < 10; i++) dia.style.setProperty('--planet-' + i, 'url(' + window.surfaceURL(i) + ')');
  if (paused) toggleIcon('motion', 'play', 'Resume motion', true);
  window.addEventListener('hashchange', () => {
    if (!location.hash && selected) home();
    else openURL();
  });
  const loader = UniverseFeed.connect(ingest, report);
  const ready = loader.reload().catch((err) => {
    if (!initialized) ingest(UniverseFeed.parse([]), 'default');
    report(err);
    return 0;
  });
  window.ProjectUniverse = window.RodiUniverse = Object.freeze({
    ready,
    setData: (json) => loader.setData(json),
    reload: loader.reload,
    focus: (id) => {
      if (!target(String(id))) return false;
      openPlanet(String(id));
      return true;
    },
    reset: home,
  });
})();
