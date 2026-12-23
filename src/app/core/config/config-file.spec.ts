import { describe, expect, it } from 'vitest';
import { LATEST_CONFIG_VERSION, whyUnusable } from './config-file';

describe('whyUnusable (R4 in session-scenarios.md)', () => {
  it.each([
    ['the current version', { app: { configVersion: LATEST_CONFIG_VERSION }, dashboards: [] }],
    ['a version KIP upgrades by itself', { app: { configVersion: LATEST_CONFIG_VERSION - 1 }, dashboards: [] }],
    ['dashboards without settings', { dashboards: [] }],
    ['nothing in it yet', {}]
  ])('KIP can use %s', (_, document) => {
    expect(whyUnusable(document)).toBeNull();
  });

  it.each([
    ['a newer version', { app: { configVersion: LATEST_CONFIG_VERSION + 1 }, dashboards: [] }, 'newer, unsupported version of KIP'],
    ['a version that is too old', { app: { configVersion: 9 }, dashboards: [] }, 'too old'],
    ['something else', { hello: 'world' }, 'not a KIP configuration'],
    ['settings without a version', { app: {}, dashboards: [] }, 'not a KIP configuration'],
    ['a list', [], 'not a KIP configuration'],
    ['a text', 'broken', 'not a KIP configuration'],
    ['damaged dashboards', { app: { configVersion: LATEST_CONFIG_VERSION }, dashboards: [null] }, 'not a KIP configuration']
  ])('says why it cannot use %s', (_, document, why) => {
    expect(whyUnusable(document)).toContain(why);
  });
});
