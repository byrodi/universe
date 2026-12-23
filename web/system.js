// Visual encoding uses only public counters. Layout and material never affect a body's physical radius.
(function (scope) {
  'use strict';
  function hash(name) {
    let s = 2166136261;
    for (const ch of name) s = Math.imul(s ^ ch.charCodeAt(0), 16777619);
    return s >>> 0;
  }
  const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0);
  const log = (n) => Math.log2(1 + count(n));
  function model(project) {
    const key = hash(project.id);
    const downloads = count(project.downloads),
      pulls = count(project.pulls),
      stars = count(project.stars),
      forks = count(project.forks),
      releases = count(project.releases);
    const raw =
      2.45 * log(downloads) + 4 * log(pulls) + 2.5 * log(stars) + 1.8 * log(forks) + 2.4 * log(releases);
    // Compress only the top end, keeping the scale comparable across small and large repositories.
    const radius = 14 + (raw <= 55 ? raw : 55 + 18 * (1 - Math.exp(-(raw - 55) / 18)));
    return {
      key,
      downloads,
      pulls,
      stars,
      forks,
      releases,
      radius,
      rings: Math.min(12, releases),
      moons: Math.min(5, forks),
      material: project.surface ?? key % 10,
      glow: Math.min(1, log(stars) * 0.18),
    };
  }
  function recorded(project, date) {
    const snapshot = project.history.find((h) => h.date === date);
    return {
      ...project,
      downloads: snapshot?.downloads ?? null,
      releases: project.releaseHistory.filter((r) => r.date && r.date.slice(0, 10) <= date).length,
      pulls: project.pullDates.filter((d) => d.slice(0, 10) <= date).length,
      stars: null,
      forks: null,
    };
  }
  scope.Orbits = { model, recorded, hash };
})(globalThis);
