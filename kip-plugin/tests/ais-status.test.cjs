const test = require('node:test');
const assert = require('node:assert/strict');
const { AisStatusService, AIS_CLASS_THRESHOLDS, aisClassFromContext } = require('../../plugin/ais-status.service.js');

const SELF = 'vessels.urn:mrn:signalk:uuid:self';
const VESSEL = 'vessels.urn:mrn:imo:mmsi:123456789';
const ATON = 'atons.urn:mrn:imo:mmsi:993456789';

/**
 * Minimal Signal K server: keeps the last value of each path like the
 * server's delta cache, records what the service publishes.
 */
function createServer() {
  const store = new Map();
  const published = [];
  return {
    store,
    published,
    getPath(path) {
      if (path === 'self') return SELF;
      return store.get(path);
    },
    handleMessage(pluginId, delta) {
      delta.updates.forEach((update) => {
        update.values.forEach((v) => {
          store.set(`${delta.context}.${v.path}`, { value: v.value, $source: pluginId });
          published.push({ context: delta.context, status: v.value });
        });
      });
    },
    subscriptionmanager: {
      subscribe(command, unsubscribes, onError, callback) {
        this.callbacks.push(callback);
        unsubscribes.push(() => {
          this.callbacks = this.callbacks.filter((c) => c !== callback);
        });
      },
      callbacks: []
    },
    debug() {},
    error() {}
  };
}

function createService(server, options = {}) {
  const clock = { now: 1_000_000 };
  const service = new AisStatusService(server, 'kip', { now: () => clock.now, checkIntervalMs: 60_000, ...options });
  return { service, clock };
}

const statusOf = (server, context) => server.store.get(`${context}.sensors.ais.status`)?.value;
const positionDelta = (context) => ({
  context,
  updates: [{ values: [{ path: 'navigation.position', value: { latitude: 45, longitude: -73 } }] }]
});

test('derives the AIS class from the context', () => {
  assert.equal(aisClassFromContext(VESSEL), 'B');
  assert.equal(aisClassFromContext(ATON), 'ATON');
  assert.equal(aisClassFromContext('shore.basestations.urn:x'), 'BASE');
  assert.equal(aisClassFromContext('sar.urn:x'), 'SAR');
  assert.equal(aisClassFromContext('aircraft.urn:x'), 'AIRCRAFT');
});

test('class B target is unconfirmed until its third position report', () => {
  const server = createServer();
  const { service, clock } = createService(server);

  service.onPosition(VESSEL);
  assert.equal(statusOf(server, VESSEL), 'unconfirmed');
  clock.now += 10_000;
  service.onPosition(VESSEL);
  assert.equal(statusOf(server, VESSEL), 'unconfirmed');
  clock.now += 10_000;
  service.onPosition(VESSEL);
  assert.equal(statusOf(server, VESSEL), 'confirmed');
});

test('uses sensors.ais.class when present: class A confirms after two reports', () => {
  const server = createServer();
  server.store.set(`${VESSEL}.sensors.ais.class`, { value: 'A' });
  const { service, clock } = createService(server);

  service.onPosition(VESSEL);
  clock.now += 5_000;
  service.onPosition(VESSEL);
  assert.equal(statusOf(server, VESSEL), 'confirmed');
});

test('aid to navigation is confirmed on its first report', () => {
  const server = createServer();
  const { service } = createService(server);

  service.onPosition(ATON);
  assert.equal(statusOf(server, ATON), 'confirmed');
});

test('confirmation restarts when reports are too far apart', () => {
  const server = createServer();
  const { service, clock } = createService(server);
  const tooLong = Math.round(AIS_CLASS_THRESHOLDS.B.confirmMaxAge * 1.1) + 1;

  service.onPosition(VESSEL);
  clock.now += 10_000;
  service.onPosition(VESSEL);
  clock.now += tooLong;
  service.onPosition(VESSEL);
  assert.equal(statusOf(server, VESSEL), 'unconfirmed');
});

test('silent target becomes lost, then removed and forgotten', () => {
  const server = createServer();
  server.store.set(`${VESSEL}.sensors.ais.class`, { value: 'A' });
  const { service, clock } = createService(server);

  service.onPosition(VESSEL);
  service.onPosition(VESSEL);
  assert.equal(statusOf(server, VESSEL), 'confirmed');

  clock.now += AIS_CLASS_THRESHOLDS.A.lostAfter;
  service.checkStatus();
  assert.equal(statusOf(server, VESSEL), 'lost');

  clock.now += AIS_CLASS_THRESHOLDS.A.removeAfter - AIS_CLASS_THRESHOLDS.A.lostAfter;
  service.checkStatus();
  assert.equal(statusOf(server, VESSEL), 'remove');
  assert.equal(service.trackedTargetCount, 0);
});

test('silent target in distress stays lost, and is removed once the distress is over', () => {
  const server = createServer();
  let distressed = VESSEL;
  const { service, clock } = createService(server, { isInDistress: (context) => context === distressed });

  service.onPosition(VESSEL);
  service.onPosition(ATON);
  clock.now += 2 * AIS_CLASS_THRESHOLDS.ATON.removeAfter;
  service.checkStatus();
  service.checkStatus();
  assert.equal(statusOf(server, VESSEL), 'lost');
  assert.equal(server.published.filter(({ status }) => status === 'lost').length, 1);
  assert.equal(statusOf(server, ATON), 'remove');

  distressed = null;
  service.checkStatus();
  assert.equal(statusOf(server, VESSEL), 'remove');
  assert.equal(service.trackedTargetCount, 0);
});

test('lost target must be confirmed again when it reappears', () => {
  const server = createServer();
  server.store.set(`${VESSEL}.sensors.ais.class`, { value: 'A' });
  const { service, clock } = createService(server);

  service.onPosition(VESSEL);
  service.onPosition(VESSEL);
  clock.now += AIS_CLASS_THRESHOLDS.A.lostAfter;
  service.checkStatus();
  service.onPosition(VESSEL);
  assert.equal(statusOf(server, VESSEL), 'unconfirmed');
  service.onPosition(VESSEL);
  assert.equal(statusOf(server, VESSEL), 'confirmed');
});

test('publishes only when the status changes', () => {
  const server = createServer();
  const { service } = createService(server);

  service.onPosition(ATON);
  service.onPosition(ATON);
  service.onPosition(ATON);
  assert.deepEqual(server.published, [{ context: ATON, status: 'confirmed' }]);
});

test('publishes regardless of values written by other sources', () => {
  const server = createServer();
  server.store.set(`${ATON}.sensors.ais.status`, { value: 'confirmed', $source: 'sk-ais-status' });
  const { service } = createService(server);

  service.onPosition(ATON);
  assert.deepEqual(server.published, [{ context: ATON, status: 'confirmed' }]);
});

test('subscribes to position reports and ignores the own vessel', () => {
  const server = createServer();
  const { service } = createService(server);

  service.start();
  assert.equal(server.subscriptionmanager.callbacks.length, 5);
  server.subscriptionmanager.callbacks[0](positionDelta(SELF));
  server.subscriptionmanager.callbacks[0](positionDelta(ATON));
  assert.equal(statusOf(server, SELF), undefined);
  assert.equal(statusOf(server, ATON), 'confirmed');

  service.stop();
  assert.equal(server.subscriptionmanager.callbacks.length, 0);
  assert.equal(service.trackedTargetCount, 0);
});

test('ignores deltas without a position', () => {
  const server = createServer();
  const { service } = createService(server);

  service.onDelta({ context: ATON, updates: [{ values: [{ path: 'navigation.speedOverGround', value: 3 }] }] });
  assert.equal(service.trackedTargetCount, 0);
});
