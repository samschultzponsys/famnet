const assert = require('node:assert'), test = require('node:test');
const a = require('../src/filter.cjs')('https://famnet.example.com');
test('allows only the server', () => {
  for (const u of ['https://famnet.example.com/x', 'https://FAMNET.example.com:443/', 'wss://famnet.example.com/live', 'blob:https://famnet.example.com/1', 'data:,x', 'https://famnet.example.com\\@evil.com:1/' /* parses to our host, path /@evil.com:1/ */]) assert.ok(a(u), u);
  for (const u of ['https://famnet.example.com.evil.com/', 'https://evil.com/famnet.example.com', 'https://famnet.example.com@evil.com/', 'https://u:p@famnet.example.com/', 'http://famnet.example.com/', 'ws://famnet.example.com/', 'https://famnet.example.com:8443/', 'https://famnet.example.com./', 'https://xfamnet.example.com/', 'wss://evil.com/', 'file:///etc/passwd', 'mailto:a@b.c', 'steam://run/1', 'about:blank', 'javascript:1', 'chrome://settings', 'ftp://famnet.example.com/', '', 'nonsense']) assert.ok(!a(u), u);
  assert.ok(!a('data:text/html,x', { navigation: true })); assert.ok(!a('wss://famnet.example.com/', { navigation: true }));
});
