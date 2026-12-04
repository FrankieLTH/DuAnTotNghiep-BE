const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
  }).outputText;
  new Function('require', 'module', 'exports', js)(dep => load(path.resolve(path.dirname(file), dep + '.ts')), module, module.exports);
  return module.exports;
}
const rules = load(path.join(__dirname, '../../shared/helpers/clientBooking.ts'));
assert.equal(rules.guestOccupancy(1, [8]).capacityGuests, 1);
assert.equal(rules.guestOccupancy(1, [8, 12]).capacityGuests, 2);
assert.equal(rules.guestOccupancy(1, [8, 9]).chargeableChildren, 1);
assert.equal(rules.guestOccupancy(1, [8, 9, 12]).valid, false);
assert.equal(rules.guestOccupancy(2, [8, 9, 12]).capacityGuests, 3);
assert.equal(rules.guestOccupancy(1, [10]).capacityGuests, 2);
assert.equal(rules.suggestedRooms(5, []), 3);
assert.equal(rules.roomsAfterGuestChange(2, 3, 3, true), 2);
assert.equal(rules.roomsAfterGuestChange(2, 3, 4, true), 4);
assert.equal(rules.roomsAfterGuestChange(4, 2, 3, true), 4);
assert.equal(rules.isValidIdentityNumber('079200001234'), true);
for (const value of ['12345', '0792000012345', '07920000123a']) assert.equal(rules.isValidIdentityNumber(value), false);
const { suggestRoomTypes } = load(path.join(__dirname, '../../shared/helpers/roomSuggestion.ts'));
const room = { id: 1, name: 'Double', maxGuests: 2, price: 800000, availableCount: 5 };
assert.equal(suggestRoomTypes([room], { adults: 1, children: 2, childrenAges: [8, 12], roomsWanted: 1 })[0].capacityGuests, 2);
assert.equal(suggestRoomTypes([room], { adults: 2, children: 2, childrenAges: [10, 14], roomsWanted: 1 })[0].fitStatus, 'not_enough_capacity');
load(path.join(__dirname, '../../shared/helpers/roomSuggestion.spec.ts'));
console.log('Client booking scenarios passed');
