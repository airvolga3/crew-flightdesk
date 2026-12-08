const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const scope = 'https://test.invalid/crew/';
const lookup = new Map([
  ['demo707-shell:/other/:previous',new Map()],
  ['demo707-shell:/crew/:previous',new Map()],
]);
let claimed = false;
let warmed = false;
let focused = false;
let delivered = '';
let opened = '';
let windows = [];
let delay = 0;
let watchTest = null;
const callbacks = {};
const caches = {
  async open(key) {
    if (!lookup.has(key)) lookup.set(key,new Map());
    const files = lookup.get(key);
    return {
      async addAll(items) {
        for (const item of items) {
          const value = fs.readFileSync('docs/' + item.slice(2),'utf8');
          files.set(item,value);
        }
      },
      async match(request) { return files.get(request); },
    };
  },
  async keys() { return [...lookup.keys()]; },
  async delete(key) { return lookup.delete(key); },
};
const env = { URL,caches,setTimeout(callback, ms) { delay = ms; callback(); },self:{
  registration:{ scope, async showNotification(title, options) { watchTest = { title, options }; } },clients:{
    async claim() { claimed = true; },
    async matchAll() { return windows; },
    async openWindow(url) { opened = url; },
  },
  async skipWaiting() { warmed = true; },addEventListener(name,fn) { callbacks[name] = fn; },
},async fetch() { throw new Error('test network is offline'); }};
vm.runInNewContext(fs.readFileSync('docs/service-worker.js','utf8'),env);
async function respond(type,event={}) {
  let promise;
  const wait = value => promise = value;
  callbacks[type]({...event,respondWith:wait,waitUntil:wait});
  return promise;
}
(async () => {
  await respond('install');
  assert.equal(warmed,true);
  await respond('activate');
  assert.equal(claimed,true);
  assert.ok(lookup.has('demo707-shell:/other/:previous'));
  assert.ok(!lookup.has('demo707-shell:/crew/:previous'));
  const html = await respond('fetch',{request:{method:'GET',mode:'navigate',url:scope+'index.html'}});
  assert.ok(html.includes('Электронный рейс') && html.includes('manifest.webmanifest'));
  assert.equal(await respond('fetch',{request:{method:'GET',mode:'navigate',url:'https://test.invalid/elsewhere/'}}),undefined);
  let closed = 0;
  const notification = { close() { closed++; } };
  await respond('notificationclick', { notification });
  assert.equal(opened, scope + 'index.html?notifications=1');
  opened = '';
  windows = [{
    url: 'https://test.invalid/elsewhere/',
    async focus() { assert.fail('Out-of-scope tab received a notification'); },
  }, {
    url: scope + 'index.html',
    async focus() { focused = true; },
    postMessage(data) { delivered = data.type; },
  }];
  await respond('notificationclick', { notification });
  assert.equal(closed, 2);
  assert.equal(opened, '');
  assert.equal(focused, true);
  assert.equal(delivered, 'crew-open-notifications');
  await respond('message', { data: { type: 'crew-test-watch' }, source: { url: 'https://test.invalid/elsewhere/' } });
  assert.equal(watchTest, null);
  await respond('message', { data: { type: 'crew-test-watch' }, source: { url: scope + 'index.html' } });
  assert.equal(delay, 10000);
  assert.match(watchTest.title, /тест/i);
  console.log('PASS: offline navigation, cache isolation and notification click routing');
})().catch(error=>{console.error(error);process.exitCode=1;});
