// Stands in for the whole internet: HTTP on 4999 and 4100-alike, STUN on UDP 3478. Prints everything that reaches it.
import http from 'node:http';
import dgram from 'node:dgram';
const hits = [];
const h = (q, s) => { if (q.url === '/__hits') return s.end(JSON.stringify(hits)); hits.push(`${q.headers.host}${q.url}${q.headers['x-famnet-device'] ? ' TOKEN' : ''}`); s.writeHead(200, { 'access-control-allow-origin': '*' }).end('x'); };
const srv = http.createServer(h).listen(4999, '0.0.0.0');
srv.on('upgrade', (q, k) => { hits.push('ws ' + q.url); k.destroy(); });
dgram.createSocket('udp4').on('message', () => hits.push('udp stun')).bind(3478);
