// The language of the page, by the same rule as https://siriz.github.io: ?lang= wins, then a choice made with
// the buttons before, then the first language of the browser if it is Japanese or Korean, and otherwise English.
export const LANGUAGES = { en: 'English', ja: '日本語', ko: '한국어' };
const KEY = 'lang', known = (code) => Object.hasOwn(LANGUAGES, code ?? '');

let words = {}, asked = 0;
const later = new Map(); // elements whose words were set while the page was in use

export const t = (key, values = {}) => (words[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');

// Puts words into an element, and again whenever the language changes. Without a key the element is emptied.
export function write(element, key, values) {
  if (key) later.set(element, [key, values]); else later.delete(element);
  const text = key ? t(key, values) : '';
  if (element.textContent !== text) element.textContent = text;
}

export function firstLanguage() {
  let chosen = null;
  try { chosen = localStorage.getItem(KEY); } catch { /* storage can be blocked */ }
  return [new URLSearchParams(location.search).get(KEY), chosen, navigator.language?.slice(0, 2)].find(known) ?? 'en';
}

export async function setLanguage(code, remember = false) {
  const turn = ++asked, { default: loaded } = await import(`../lang/${code}.js`);
  if (turn !== asked) return; // another language was chosen while this one was on its way
  words = loaded;
  document.documentElement.lang = code;
  document.title = t('title');
  for (const element of document.querySelectorAll('[data-t]')) element.textContent = t(element.dataset.t);
  for (const element of document.querySelectorAll('[data-t-label]')) element.setAttribute('aria-label', t(element.dataset.tLabel));
  for (const [element, [key, values]] of later) element.textContent = t(key, values);
  if (!remember) return;
  try { localStorage.setItem(KEY, code); } catch { /* the choice then lasts for this visit */ }
  const address = new URL(location); // an address with ?lang= follows the choice
  if (address.searchParams.has(KEY)) { address.searchParams.set(KEY, code); history.replaceState(history.state, '', address); }
}
