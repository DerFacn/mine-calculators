import { h } from './dom.js';
import { t, lang, setLang, onLangChange, LANGS } from './i18n.js';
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
  renderChrome(route);
}

function renderChrome(route) {
  document.getElementById('nav').replaceChildren(
    ...[['', t('nav.home')], ['stress', t('nav.stress')], ['materials', t('nav.materials')]].map(([id, label]) =>
      h('a', { href: '#/' + id, class: route === id || (!routes[route] && id === '') ? 'active' : '' }, label)));

  document.getElementById('lang').replaceChildren(
    ...Object.keys(LANGS).map((l) => h('button', {
      class: l === lang() ? 'active' : '', 'aria-pressed': String(l === lang()), title: LANGS[l]['lang.name'],
      onclick: () => setLang(l),
    }, l.toUpperCase())));

  document.getElementById('footer').replaceChildren(
    h('div', null,
      'Mine Calculators v' + VERSION + ' · ',
      h('a', { href: REPO, target: '_blank', rel: 'noopener' }, 'GitHub'), ' · ',
      t('footer.license'), ' · ', t('footer.madeBy')),
    h('div', { class: 'small', style: { marginTop: '4px' } }, t('footer.disclaimer')));
}

function homeView() {
  const card = (href, icon, title, desc, points) => h('a', { class: 'card tool-card', href },
    h('div', { class: 'icon' }, icon),
    h('h2', null, title),
    h('p', null, desc),
    h('ul', null, points.map((p) => h('li', null, p))));

  return h('div', null,
    h('section', { class: 'hero' },
      h('h1', null, t('home.title')),
      h('p', null, t('home.subtitle'))),
    h('div', { class: 'grid grid-2', style: { marginTop: '16px' } },
      card('#/stress', '⚙️', t('nav.stress'), t('home.stress.desc'), [t('home.stress.p1'), t('home.stress.p2'), t('home.stress.p3')]),
      card('#/materials', '🧮', t('nav.materials'), t('home.mat.desc'), [t('home.mat.p1'), t('home.mat.p2'), t('home.mat.p3')])),
    h('div', { class: 'notice', style: { marginTop: '20px' } }, t('home.privacy')));
}

window.addEventListener('hashchange', render);
onLangChange(render);
render();
