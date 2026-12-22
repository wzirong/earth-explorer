// 顶栏搜索框: 下拉结果 + 键盘 + 中文输入法
import { h } from './dom.js';
import { search } from './search.js';

export function createSearchBox(input, list, { getIndex, onPick }) {
  let results = [];
  let active = -1;

  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function highlight(i) {
    active = i;
    [...list.children].forEach((node, k) => node.setAttribute('aria-selected', String(k === i)));
    const node = list.children[i];
    if (!node?.id) return;
    input.setAttribute('aria-activedescendant', node.id);
    node.scrollIntoView({ block: 'nearest' });
  }

  function pick(entry) {
    if (!entry) return;
    input.value = entry.label;
    close();
    input.blur();
    onPick(entry);
  }

  async function refresh() {
    const text = input.value;
    if (!text.trim()) { results = []; close(); return; }
    const index = await getIndex();
    if (text !== input.value) return; // 等索引时又打了新字
    results = search(index, text);
    list.replaceChildren(...results.length
      ? results.map((entry, i) => h('li', {
        id: `search-option-${i}`, role: 'option', onpointerdown: (event) => { event.preventDefault(); pick(entry); },
      }, h('b', {}, entry.label), h('span', {}, entry.hint), h('i', {}, entry.kind)))
      : [h('li', { class: 'empty' }, `没有找到“${text.trim()}”，换个中文名或英文名试试`)]);
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (results.length) highlight(0);
  }

  input.addEventListener('input', refresh);
  input.addEventListener('focus', () => { getIndex(); if (input.value) { input.select(); refresh(); } });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    event.stopPropagation(); // 打字时不触发全局快捷键
    if (event.isComposing || event.keyCode === 229) return; // 输入法还没选完字
    if (event.key === 'Escape') { close(); input.blur(); }
    if (event.key === 'Enter') { event.preventDefault(); pick(results[active]); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length) highlight((active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
    }
  });
}
