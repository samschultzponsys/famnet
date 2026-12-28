// Writes our own tiny SWF6: red square on green, plus a SharedObject counter (the Flash save system).
import fs from 'node:fs';
const u16 = (n) => [n & 255, n >> 8], u32 = (n) => [...u16(n & 65535), ...u16(n >>> 16)];
const bits = (list) => { let s = ''; for (const [v, n] of list) s += (v < 0 ? v + 2 ** n : v).toString(2).padStart(n, '0'); while (s.length % 8) s += '0'; return s.match(/.{8}/g).map((b) => parseInt(b, 2)); };
const rect = (a, b, c, d) => bits([[15, 5], [a, 15], [b, 15], [c, 15], [d, 15]]);
const tag = (t, b) => [...u16((t << 6) | 63), ...u32(b.length), ...b];
const str = (s) => [0, ...Buffer.from(s), 0], int = (n) => [7, ...u32(n)];
const push = (...v) => { const b = v.flatMap((x) => typeof x === 'string' ? str(x) : int(x)); return [0x96, ...u16(b.length), ...b]; };
const V = 0x1c, G = 0x4e, S = 0x4f, C = 0x52;
const code = [
  ...push('so', 'fam', 1, 'SharedObject'), V, ...push('getLocal'), C, 0x1d,
  ...push('so'), V, ...push('data'), G, ...push('n'), ...push('so'), V, ...push('data'), G, ...push('n'), G, ...push(1), 0x47, S,
  ...push(0, 'so'), V, ...push('flush'), C, 0x17, 0,
];
const e = 4000; // 200px
const edge = (dx, dy) => [[3, 2], [13, 4], [1, 1], [dx, 15], [dy, 15]];
const shape = [...u16(1), ...rect(0, e, 0, e), 1, 0, 255, 0, 0, 0, ...bits([[1, 4], [0, 4], [0, 1], [0b00010, 5], [1, 1], ...edge(e, 0), ...edge(0, e), ...edge(-e, 0), ...edge(0, -e), [0, 6]])];
const body = [...rect(0, 8000, 0, 6000), ...u16(12 << 8), ...u16(1), ...tag(9, [0, 160, 0]), ...tag(2, shape), ...tag(26, [2, ...u16(1), ...u16(1)]), ...tag(12, code), ...tag(1, []), 0, 0];
fs.writeFileSync(new URL('content/flash/test.swf', import.meta.url), Buffer.from([0x46, 0x57, 0x53, 6, ...u32(body.length + 8), ...body]));
