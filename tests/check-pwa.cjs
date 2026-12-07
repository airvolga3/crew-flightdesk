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
const env = { URL,caches,self:{
  registration:{ scope },clients:{ async claim() { claimed = true; }},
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
  console.log('PASS: offline install/cache/activation, offline navigation and cache isolation');
})().catch(error=>{console.error(error);process.exitCode=1;});
