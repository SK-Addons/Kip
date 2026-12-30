const test = require('node:test');
const assert = require('node:assert/strict');
const { isInDistress } = require('../../plugin/distress.js');

const VESSEL = 'vessels.urn:mrn:imo:mmsi:316000001';
const BEACON = 'vessels.urn:mrn:imo:mmsi:972123456';
const notification = (state) => ({ value: { state, method: ['visual'], message: '' }, $source: 'dsc', timestamp: '2026-01-01T00:00:00.000Z' });

/** The notifications Signal K holds, by vessel, and ours. */
const serverWith = (others, own) => ({
  getPath: (path) => others?.[path.replace(/\.notifications$/, '')],
  getSelfPath: () => own
});

test('a vessel is in distress while it has an emergency, at any depth', () => {
  assert.equal(isInDistress(serverWith({ [VESSEL]: { sinking: notification('emergency') } }), VESSEL), true);
  assert.equal(isInDistress(serverWith({ [VESSEL]: { mob: { a987be59: notification('emergency') } } }), VESSEL), true);
});

test('a vessel is not in distress without an emergency, or once it ended', () => {
  assert.equal(isInDistress(serverWith(), VESSEL), false);
  assert.equal(isInDistress(serverWith({ [VESSEL]: { sinking: notification('normal'), steering: notification('alarm') } }), VESSEL), false);
  assert.equal(isInDistress(serverWith({ [VESSEL]: { sinking: { value: null } } }), VESSEL), false);
});

test('an older value of another source does not count', () => {
  const sinking = { ...notification('normal'), values: { old: { value: { state: 'emergency' } } } };
  assert.equal(isInDistress(serverWith({ [VESSEL]: { sinking } }), VESSEL), false);
});

test('a beacon is in distress when our boat has the emergency, with its MMSI in the path', () => {
  const own = { mob: { 972123456: notification('emergency') } };
  assert.equal(isInDistress(serverWith({}, own), BEACON), true);
  assert.equal(isInDistress(serverWith({}, own), VESSEL), false);

  const urn = { mob: { 'urn:mrn:imo:mmsi:972123456': notification('emergency') } };
  assert.equal(isInDistress(serverWith({}, urn), BEACON), true);
  assert.equal(isInDistress(serverWith({}, urn), VESSEL), false);
});

test('an emergency of our boat alone keeps no other vessel', () => {
  assert.equal(isInDistress(serverWith({}, { fire: notification('emergency') }), VESSEL), false);
});
