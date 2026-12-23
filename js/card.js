// 右侧资料卡 (手机上是底部抽屉)
import { h } from './dom.js';

const link = ([label, href]) => h('a', { class: 'link', href, target: '_blank', rel: 'noopener' }, label);

/** card: { title, subtitle, facts: [[名称, 值]], text, note, links: [[文字, 网址]], related: [{ label, run }], actions: [{ label, run }] } */
export function renderCard(root, card, onClose) {
  root.replaceChildren(
    h('button', { class: 'card-close', type: 'button', 'aria-label': '关闭资料卡', onclick: onClose }, '×'),
    h('h3', {}, card.title),
    card.subtitle && h('p', { class: 'card-subtitle' }, card.subtitle),
    card.text && h('p', { class: 'card-text' }, card.text),
    card.facts?.length && h('dl', { class: 'facts' }, card.facts.map(([name, value]) => h('div', {}, h('dt', {}, name), h('dd', {}, value)))),
    card.note && h('p', { class: 'card-note' }, card.note),
    card.related?.length && h('div', { class: 'card-related' }, card.related.map(({ label, run }) => h('button', { type: 'button', onclick: run }, label))),
    card.actions?.length && h('div', { class: 'card-actions' }, card.actions.map(({ label, run }) => h('button', { class: 'primary', type: 'button', onclick: run }, label))),
    card.links?.length && h('p', { class: 'card-links' }, card.links.map(link)),
  );
  // replaceChildren 会把 false/undefined 写成文字, 这里去掉
  for (const node of [...root.childNodes]) if (node.nodeType === Node.TEXT_NODE) node.remove();
  root.hidden = false;
  root.scrollTop = 0;
}

/** 维基百科条目名与显示名可能不同 (繁简、消歧义), 所以分开传 */
export const referenceLinks = (wiki, title = wiki, language = 'zh') => [
  ['维基百科', `https://${language}.wikipedia.org/wiki/${encodeURIComponent(wiki.replace(/ /g, '_'))}`],
  ['百度百科', `https://baike.baidu.com/item/${encodeURIComponent(title)}`],
];
