import { h } from './dom.js';
import { t, lang, setLang, onLangChange, LANGS } from './i18n.js';
import { icon } from './ui-icons.js';
import { stressView } from './stress/view.js';
import { materialsView } from './materials/view.js';
import { VERSION, REPO } from './version.js';

const routes = {
  '': { view: homeView, title: () => 'Mine Calculators' },
  stress: { view: stressView, title: () => t('nav.stress') },
  materials: { view: materialsView, title: () => t('nav.materials') },
};

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  return { route: path.split('/')[0], query: new URLSearchParams(qs || '') };
}

function render() {
  const { route, query } = parseHash();
  const r = routes[route] || routes[''];
  const main = document.getElementById('main');
  main.replaceChildren(r.view(query));
  document.title = route && routes[route] ? `${r.title()} · Mine Calculators` : 'Mine Calculators';
  renderChrome(routes[route] ? route : '');
}

function renderChrome(route) {
  const links = [['', 'nav.home', null], ['stress', 'nav.stress', 'gear'], ['materials', 'nav.materials', 'grid']];
  document.getElementById('nav').replaceChildren(...links.map(([id, key, ic]) =>
    h('a', { href: '#/' + id, class: route === id ? 'active' : '' }, ic ? icon(ic, 16) : null, t(key))));

  document.getElementById('lang').replaceChildren(
    ...Object.keys(LANGS).map((l) => h('button', {
      class: l === lang() ? 'active' : '', 'aria-pressed': String(l === lang()), title: LANGS[l]['lang.name'],
      onclick: () => setLang(l),
    }, l.toUpperCase())));

  document.getElementById('footer').replaceChildren(
    h('span', null, `Mine Calculators v${VERSION} · ${t('footer.madeBy')} · `,
      h('a', { href: REPO, target: '_blank', rel: 'noopener' }, 'GitHub')),
    h('span', null, `${t('footer.license')} · ${t('footer.disclaimer')}`));
}

function homeView() {
  const card = (href, ic, title, desc, points) => h('a', { class: 'card tool-card', href },
    h('div', { class: 'tile' }, icon(ic, 24)),
    h('h2', null, title),
    h('p', null, desc),
    h('ul', null, points.map((p) => h('li', null, icon('check', 14), h('span', null, p)))),
    h('span', { class: 'go' }, t('home.open'), icon('arrow', 16)));

  return h('div', { class: 'stack' },
    h('section', { class: 'hero' },
      h('h1', null, t('home.title')),
      h('p', null, t('home.subtitle'))),
    h('div', { class: 'grid grid-2' },
      card('#/stress', 'gear', t('nav.stress'), t('home.stress.desc'), [t('home.stress.p1'), t('home.stress.p2'), t('home.stress.p3')]),
      card('#/materials', 'grid', t('nav.materials'), t('home.mat.desc'), [t('home.mat.p1'), t('home.mat.p2'), t('home.mat.p3')])),
    h('div', { class: 'notice' }, icon('info', 16), h('span', null, t('home.privacy'))));
}

window.addEventListener('hashchange', render);
onLangChange(render);
render();
window.__appReady = true;
