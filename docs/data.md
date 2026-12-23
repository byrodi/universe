# Data and browser API

## Data format

A minimal portfolio can use this JSON.

```json
{
  "version": 1,
  "projects": [
    {
      "id": "sample",
      "name": "sample",
      "description": "A small project for testing the orbital map.",
      "language": "TypeScript",
      "stars": 12,
      "pulls": 4,
      "downloads": 1200,
      "releases": 3,
      "forks": 1
    }
  ]
}
```

The root can also be a project array. Each supplied entry creates one planet. Send the complete collection on each update. An empty array clears the system. Keep IDs stable across refreshes. Invalid documents and duplicate IDs leave the last valid scene intact.

| Field | Meaning |
| --- | --- |
| `id` | Unique string with up to 160 letters, digits, periods, underscores or hyphens. Numeric IDs are converted to strings. Defaults to `name`. |
| `name`, `description` | Original display text. The name defaults to the ID. Text is escaped and displayed without translation or rewriting. |
| `url`, `homepage` | HTTPS links to the repository and public project. `html_url` takes precedence over `url` for raw GitHub records. |
| `category`, `language`, `topics` | Optional filter label, language and array of search terms. |
| `stars`, `forks`, `pulls` | Nonnegative counts. Also accepts `stargazers_count`, `forks_count` and `pullRequests`. Missing counts have no effect on radius. |
| `downloads`, `sources` | Total downloads and optional rows with `label`, `count` and `url`. The total is used once. If omitted, the engine sums the source counts. |
| `releases` | Count or array of release objects containing `name`, `date` and optional `url`. GitHub-style `tag_name`, `published_at` and `html_url` also work. |
| `surface` | Optional texture index from 0 to 9. Without it, the ID determines a stable surface. |
| `createdAt`, `pullDates` | Creation date and an array of pull request dates. `created_at` is accepted too. |
| `history`, `historySource` | Optional array of dated observations with `date` and `downloads` and a label for that series. Historical comparisons use only reported values. |

Optional root fields include `asOf` (ISO timestamp) and `profile`. The profile accepts `name`, `role`, `intro`, `about` and `links` (objects with `label`, `text`, `url`). See [example.json](../example.json) for a sample.

The GitHub builder adds release, download and pull request data to the repository list. The browser only requests the published JSON.

## Embed or update from JavaScript

```js
await window.ProjectUniverse.ready;
window.ProjectUniverse.setData({ projects: [
  { id: 'demo', name: 'demo', description: 'A new planet.', pulls: 5 }
] });
window.ProjectUniverse.focus('demo');
window.ProjectUniverse.reset();
await window.ProjectUniverse.reload();
```

`setData` accepts an object, an array or a JSON string and returns the project count. It throws for invalid input. Manual updates suspend polling. `reset()` restores the camera. `reload()` restores the configured source and resumes polling.

## Visual rules and files

Inside `web/`, `system.js` calculates radius using the logarithm of each count plus one. The weights for downloads, PRs, stars, forks and releases are 2.45, 4, 2.5, 1.8 and 2.4. The base radius is 14 units. Large values approach 87 units. Each release adds one ring up to 12 and each fork adds one moon up to 5. All counts still contribute to the radius above these limits.

`feed.js` validates input. `sky.js` manages 3D positions, gestures and camera motion. `gpu.js` renders WebGL2 surfaces and rings. `software.js` uses the same scene on browsers without WebGL2. `ui.js` controls the English interface. The source includes a local Three.js 0.180.0 build, textures and font licenses.
