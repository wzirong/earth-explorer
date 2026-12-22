import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { formatState, parseState } from '../js/url-state.js';

test('旧链接继续有效', () => {
  assert.equal(parseState('?view=china').region, 'china');
  assert.equal(parseState('?view=中国').region, 'china');
  assert.deepEqual(parseState('?view=39.9,116.4,500000').camera, { lat: 39.9, lon: 116.4, height: 5e5 });
  assert.equal(parseState('?view=39.9,116.4').camera.height, 5e6);
  assert.deepEqual([parseState('?solar=1&solarFocus=Jupiter')].map(({ scale, focus }) => [scale, focus]), [['solar', 'jupiter']]);
  assert.deepEqual([parseState('?galaxy=1&panel=sgr&back=1')].map(({ scale, focus, back }) => [scale, focus, back]), [['galaxy', 'sgr', true]]);
  assert.equal(parseState('?lighting=1').lighting, true);
});

test('乱写的参数落回默认画面', () => {
  for (const query of ['', '?scale=nowhere', '?view=abc', '?view=999,0,1', '?view=,']) {
    const state = parseState(query);
    assert.equal(state.scale, 'earth');
    assert.equal(state.camera, undefined);
    assert.equal(state.region, undefined);
  }
});

test('写出去再读回来是同一个画面', () => {
  const states = [
    { scale: 'solar', focus: 'mars' }, { scale: 'observable', focus: null },
    { scale: 'earth', focus: '圣何塞,美国', camera: { lat: 37.34, lon: -121.89, height: 5e5 }, layer: 'viirs', lighting: false },
  ];
  for (const state of states) {
    const back = parseState(formatState(state));
    for (const [key, value] of Object.entries(state)) assert.deepEqual(back[key], value, key);
  }
  assert.equal(formatState({ scale: 'earth' }), '');
});

test('桌面版的启动环境变量能走到对应画面', () => {
  const { startUrl } = createRequire(import.meta.url)('../desktop/assets.js');
  const state = (env) => parseState(new URL(startUrl(env)).search);
  assert.equal(state({ EARTH_SOLAR: '1', EARTH_SOLAR_FOCUS: 'saturn' }).focus, 'saturn');
  assert.equal(state({ EARTH_SCALE: 'laniakea' }).scale, 'laniakea');
  assert.equal(state({ EARTH_VIEW: 'europe' }).region, 'europe');
});
