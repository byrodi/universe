# Universe

Turn a GitHub profile into a 3D solar system. Each public repository becomes a planet you can orbit, zoom into and open. Downloads, pull requests, stars, forks and releases shape the view.

[![Demo portfolio with twelve planets](docs/preview.jpg)](https://rodi.sh/)

[Live portfolio](https://rodi.sh/) · [Use this template](https://github.com/new?template_name=universe&template_owner=byrodi) · [Data format](docs/data.md) · [Example implementation](https://github.com/byrodi/rodi.sh)

## Try your GitHub profile

With Git and Node.js 22 or newer, replace `octocat` with your GitHub username.

```sh
git clone https://github.com/byrodi/universe.git
cd universe
node build.mjs octocat --serve
```

Open [the local preview](http://127.0.0.1:4173/) and press Ctrl+C to stop it. No npm install is needed. The first build fetches your public projects and creates a static site in `dist/`. Run the command again to refresh the data. Use `node build.mjs --demo --serve` for the offline example.

Scroll over a planet or spread two fingers to see the project. Zoom out to return. Drag the scene to rotate, use **Projects** to search and open **Settings → Map guide** for the legend.

## Publish from GitHub

1. Choose **Use this template** and create a public repository with a `main` branch.
2. In **Settings → Pages**, choose **GitHub Actions** as the source.
3. In **Settings → Secrets and variables → Actions → Variables**, add a repository variable named `UNIVERSE_GITHUB` with your login, without the @ sign.
4. Open **Actions → Build Universe → Run workflow** on `main`. The deploy job links to your site.

The workflow rebuilds after pushes to `main` and on an hourly schedule. It uses the built-in GitHub token. The template runs only offline checks until the variable is set. To host elsewhere, run `node build.mjs octocat` and publish only `dist/`.

## Customize the site

Create `portfolio.mjs` in the repository root. The workflow loads this file when it exists. Keep the variable above set to enable publishing.

```js
export default {
  github: process.env.UNIVERSE_GITHUB || 'octocat',
  exclude: ['octocat'],
  profile: {
    name: 'Alex Vega',
    role: 'Developer',
    intro: 'I build tools for observing the night sky.',
  },
  async enrich(feed) {
    for (const project of feed.projects) {
      if (project.topics.includes('astronomy')) project.category = 'Astronomy';
    }
    return feed;
  },
};
```

```sh
node build.mjs --config portfolio.mjs --serve
```

| Option | Effect |
| --- | --- |
| `github` | Select a public user or organization. Private repositories and draft releases are skipped. |
| `exclude` | Skip repositories by name. |
| `includeForks`, `includeArchived` | Include forks or archived repositories. Both default to false. |
| `fullPullHistory` | For repositories with over 300 pull requests, the default build reads the total from GitHub pagination and skips individual PR dates. Set this to true for the full timeline. |
| `strict` | Fail the build when a release or pull request lookup fails. By default the builder uses matching data in the existing output folder, or omits missing measurements. |
| `profile` | Override the name, role, intro, about text or links from GitHub. |
| `brand` | Supply a local SVG, PNG, JPEG or WebP path relative to the config. |
| `refreshSeconds` | Set how often the browser checks the published JSON. Defaults to 60. Use 0 to disable polling. |
| `enrich(feed, { previous })` | Return the complete feed with extra public metrics, metadata or projects. |
| `data` or `source()` | Replace GitHub with a local JSON path or an async function returning the feed. |

### Add another source of downloads

Inside `enrich`, fetch a trusted service at build time. For a service that returns an object mapping repository names to counts, add each count once.

```js
async function enrich(feed) {
  const response = await fetch('https://example.org/downloads.json');
  if (!response.ok) throw new Error('Download data unavailable');
  const counts = await response.json();
  for (const project of feed.projects) {
    const count = counts[project.id];
    if (!Number.isSafeInteger(count) || count < 0) continue;
    project.sources = [...(project.sources ?? []), { label: 'Store', count }];
    project.downloads = (project.downloads ?? 0) + count;
  }
  return feed;
}
```

The [rodi.sh adapter](https://github.com/byrodi/rodi.sh/blob/main/metrics.mjs) combines GitHub Releases with mod.io observations. For a custom feed, use `node build.mjs --data example.json --serve` or import a file in **Projects → Load JSON**. See the [schema and browser API](docs/data.md).

### How data travels

The build reads GitHub's public profile and repository list, then paginates releases and pull requests. Large accounts can exhaust the unauthenticated API quota. If needed, provide a read-only `GITHUB_TOKEN` to the build process. Only run trusted configuration files. Keep tokens out of published data and client code.

The browser loads static files, including `universe.json`. Its refresh timer reads the last published file. Rebuild the site to discover new repositories. The renderer uses WebGL2 with a Canvas fallback and respects reduced motion.

## Development

Run `node --test *.test.mjs` from the repository root. The tests use fixtures for GitHub, input validation, metric aggregation, history and static builds. See [security reporting](SECURITY.md) for private reports.

The engine and procedural textures use the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY.md) for the bundled libraries and fonts.
