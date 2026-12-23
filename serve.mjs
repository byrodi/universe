// node build.mjs --serve — static files only, bound to loopback.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export function serve(directory) {
  const host = '127.0.0.1',
    port = 4173;
  const files = new Map();
  for (const [mime, names] of [
    ['text/html; charset=utf-8', ['index.html']],
    [
      'text/plain; charset=utf-8',
      [
        'LICENSE.txt',
        'THIRD_PARTY.txt',
        'manrope-OFL.txt',
        'flare-license.txt',
        'jetbrainsmono-OFL.txt',
        'three-license.txt',
      ],
    ],
    ['text/css; charset=utf-8', ['style.css']],
    ['application/json; charset=utf-8', ['universe.json']],
    [
      'text/javascript; charset=utf-8',
      ['feed.js', 'three.js', 'system.js', 'gpu.js', 'software.js', 'sky.js', 'ui.js'],
    ],
    ['font/woff2', ['manrope.woff2', 'mono.woff2', 'flare.woff2']],
    ['image/jpeg', Array.from({ length: 11 }, (_, i) => 'map' + (i - 1) + '.jpg')],
  ])
    for (const name of names) files.set('/' + name, { mime, url: pathToFileURL(resolve(directory, name)) });

  createServer(async (req, res) => {
    const send = (status, mime = 'text/plain; charset=utf-8', body = '') => {
      res.writeHead(status, {
        'Content-Type': mime,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Referrer-Policy': 'no-referrer',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.headers.host !== host + ':' + port) return send(403);
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.setHeader('Allow', 'GET, HEAD');
      return send(405);
    }
    const path = req.url.split('?')[0];
    const file = files.get(path === '/' ? '/index.html' : path);
    if (!file) return send(404);
    try {
      send(200, file.mime, await readFile(file.url));
    } catch {
      send(404);
    }
  }).listen(port, host, () => console.log('http://' + host + ':' + port + '/'));
}
