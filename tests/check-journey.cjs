const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = ['flight-data.js', 'model.js', 'journey-model.js'].map(name => fs.readFileSync('src/' + name, 'utf8')).join('\n');
const sandbox = vm.createContext({ structuredClone });
vm.runInContext(source + '\nglobalThis.test = { newJourney, makeBasis, fuelRequest, reviewMetrics, reviewAttention, readActual, sampleFlight, flightAggregate };', sandbox);
const { newJourney, makeBasis, fuelRequest, reviewMetrics, reviewAttention, readActual, sampleFlight, flightAggregate } = sandbox.test;
const leg = newJourney();
const basis = makeBasis({type:'il76',aircraft:'ДЕМО-01',number:1,cargoMass:22400}, 0);
leg.basis = basis;
assert.equal(reviewMetrics(leg,basis).find(m=>m.id==='trip').actual, null);
assert.equal(fuelRequest(basis,{extra:300,onBoard:1500}).uplift,basis.block+300-1500);
assert.equal(fuelRequest(basis,{extra:null,onBoard:null}).uplift,null);
assert.throws(()=>readActual({takeoff:'2027-01-18T23:59',landing:'2027-01-18T00:01'}),/UTC/);
assert.throws(()=>readActual({takeoffFuel:'2000',landingFuel:'2100'}),/топлив/i);
assert.throws(()=>readActual({dispatch:'2027-02-30T12:00',offblock:'2027-02-30T12:00'}),/UTC/);
leg.actual = readActual({offblock:'2027-01-18T23:50',takeoff:'2027-01-18T23:59',landing:'2027-01-19T00:18',onblock:'2027-01-19T00:23',takeoffFuel:'24000',landingFuel:'10000'});
assert.equal(reviewMetrics(leg,basis).find(m=>m.id==='airtime').actual,19);
assert.equal(reviewMetrics(leg,basis).find(m=>m.id==='trip').actual,14000);
assert.equal(flightAggregate([leg,newJourney()],[basis,basis]).find(m=>m.id==='trip').actual,null);
assert.ok(reviewAttention(leg,basis,{...basis,version:2}).some(note=>note.includes('v1') && note.includes('v2')));
for (const type of ['il76','an124','b737','b747']) for (const n of [0,1]) {
 const p=makeBasis({type,aircraft:'ДЕМО-01',number:1,cargoMass:22400},n);
 const sample=sampleFlight(p,n);
 leg.actual=readActual(sample.actual);
 assert.equal(reviewMetrics(leg,p).find(m=>m.id==='trip').actual,p.trip+320);
}
console.log('PASS: fuel bases, missing values, UTC/date boundaries, all aircraft and legs, frozen OFP comparison');
