#!/usr/bin/env node
/* Geometry check for the seven plans. Run with: node tools/check-levels.js
 * Loads the browser modules under a domestic canvas stub and reports:
 *   - spawn, target and exit reachable from the spawn
 *   - doors joining two walkable sides
 *   - guards, keys and lamps on walkable ground
 *   - light shadow polygons that would collapse inside furniture
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

function stubCtx() {
  return new Proxy({}, {
    get(_, prop) {
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      return () => {};
    }
  });
}

const sandbox = {
  window: {},
  document: { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => stubCtx() }) },
  navigator: {},
  console, Math, Date, JSON, Object, Array,
  Uint8Array, Uint8ClampedArray, Float32Array, Int32Array
};
sandbox.window.document = sandbox.document;
sandbox.window.VK = {};
vm.createContext(sandbox);
sandbox.window.VK.Theme = { env: { manor: {}, club: {}, opera: {} } };

for (const file of ['js/core.js', 'js/sight.js', 'js/levels.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), sandbox, { filename: file });
}

const { Levels, T } = sandbox.window.VK;
const name = Object.fromEntries(Object.entries(T).map(([k, v]) => [v, k]));
const solid = t => t === T.WALL || t === T.VOID || t === T.TALL || t === T.LOW ||
  t === T.GLASS || t === T.WINDOW || t === T.PLANT || t === T.STATUE;

let failures = 0;
const fail = msg => { failures++; console.log('  FAIL ' + msg); };

for (let i = 0; i < Levels.count; i++) {
  const L = Levels.get(i);
  console.log(`#${i} ${L.name}`);

  const start = { x: Math.floor(L.playerStart.x / L.TS), y: Math.floor(L.playerStart.y / L.TS) };
  const seen = new Uint8Array(L.cols * L.rows);
  const queue = [start];
  seen[start.y * L.cols + start.x] = 1;
  while (queue.length) {
    const p = queue.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = p.x + dx, ny = p.y + dy;
      if (nx < 0 || ny < 0 || nx >= L.cols || ny >= L.rows) continue;
      const idx = ny * L.cols + nx;
      if (seen[idx] || solid(L.tiles[idx])) continue;
      seen[idx] = 1;
      queue.push({ x: nx, y: ny });
    }
  }

  const reach = (x, y) => !!seen[Math.floor(y / L.TS) * L.cols + Math.floor(x / L.TS)];
  if (!reach(L.playerStart.x, L.playerStart.y)) fail('spawn is not walkable');
  if (!reach(L.targetStart.x, L.targetStart.y)) fail('target is not reachable');
  if (!reach(L.exit.x, L.exit.y)) fail('exit is not reachable');

  for (const d of L.doors) {
    const side = (dx, dy) => {
      const nx = d.tx + dx, ny = d.ty + dy;
      if (nx < 0 || ny < 0 || nx >= L.cols || ny >= L.rows) return false;
      return !solid(L.tiles[ny * L.cols + nx]);
    };
    if (!((side(1, 0) && side(-1, 0)) || (side(0, 1) && side(0, -1)))) {
      fail(`door ${d.tx},${d.ty} joins a wall`);
    }
  }

  for (const g of L.guards) {
    const tx = Math.floor(g.path[0].x / L.TS), ty = Math.floor(g.path[0].y / L.TS);
    if (solid(L.tiles[ty * L.cols + tx])) fail(`guard "${g.name}" starts in ${name[L.tiles[ty * L.cols + tx]]}`);
  }
  for (const k of L.keys) {
    const tx = Math.floor(k.x / L.TS), ty = Math.floor(k.y / L.TS);
    if (solid(L.tiles[ty * L.cols + tx])) fail(`key "${k.label}" sits in ${name[L.tiles[ty * L.cols + tx]]}`);
  }
  for (const lamp of L.lights) {
    const tx = Math.floor(lamp.x / L.TS), ty = Math.floor(lamp.y / L.TS);
    const t = L.tiles[ty * L.cols + tx];
    if (t !== T.FLOOR && t !== T.CARPET && t !== T.DARK && t !== T.EXIT) {
      fail(`lamp at ${tx},${ty} sits in ${name[t]}`);
    }
  }
}

console.log(failures ? `\n${failures} problem(s).` : '\nAll plans pass.');
process.exit(failures ? 1 : 0);
