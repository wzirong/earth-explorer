import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex, cityWeight, normalize, search } from '../js/search.js';

const { rows } = JSON.parse(readFileSync(new URL('../data/cities.json', import.meta.url), 'utf8'));
const index = buildIndex(rows.map(([zh, en, pinyin, country, , , , pop]) => ({
  label: zh, hint: country, keys: [zh, en, pinyin], weight: cityWeight(pop),
})));
const first = (query) => search(index, query)[0]?.label;

test('中文、拼音、英文都能找到同一座城市', () => {
  for (const query of ['巴黎', 'paris', 'PARIS', 'par']) assert.equal(first(query), '巴黎', query);
  for (const query of ['拉萨', '苏州', 'suzhou']) assert.ok(first(query), query);
  assert.equal(first('sao paulo'), '圣保罗');
});

test('同样匹配时人口多的排前面', () => {
  for (const [query, city] of [['shang', '上海'], ['bei', '北京'], ['lon', '伦敦'], ['东', '东京'], ['圣', '圣保罗']]) assert.equal(first(query), city, query);
  assert.equal(search(index, 'san').length, 8);
});

test('空输入、只有符号、查不到的词都不报错', () => {
  assert.deepEqual(search(index, ''), []);
  assert.deepEqual(search(index, ' - '), []);
  assert.deepEqual(search(index, '不存在的城市名'), []);
  assert.equal(normalize('São Paulo'), 'saopaulo');
});
