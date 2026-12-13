// "Where are my files?" guide: default locations of the Minecraft client jar, mods,
// datapacks and schematics for common launchers, per operating system.
import { h, copyText, toast } from '../dom.js';
import { t } from '../i18n.js';
import { icon } from '../ui-icons.js';

const OSES = ['windows', 'macos', 'linux'];

function detectOs() {
  const p = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
  if (p.includes('mac')) return 'macos';
  if (p.includes('linux') || p.includes('x11')) return 'linux';
  return 'windows';
}

// Launcher roots. `null` = launcher not available on that OS.
const ROOTS = {
  official: { windows: '%APPDATA%\\.minecraft', macos: '~/Library/Application Support/minecraft', linux: '~/.minecraft' },
  prism: { windows: '%APPDATA%\\PrismLauncher', macos: '~/Library/Application Support/PrismLauncher', linux: '~/.local/share/PrismLauncher' },
  curseforge: { windows: '%USERPROFILE%\\curseforge\\minecraft', macos: '~/Documents/curseforge/minecraft', linux: null },
  modrinth: { windows: '%APPDATA%\\ModrinthApp', macos: '~/Library/Application Support/ModrinthApp', linux: '~/.local/share/ModrinthApp' },
};

// Paths inside a launcher root (forward slashes, converted for Windows).
const LAUNCHERS = [
  { id: 'official', rows: [
    ['jar', 'versions/<version>/<version>.jar'],
    ['mods', 'mods'],
    ['saves', 'saves/<world>/datapacks'],
    ['schematics', 'schematics'],
  ] },
  { id: 'prism', rows: [
    ['jar', 'libraries/com/mojang/minecraft/<version>/minecraft-<version>-client.jar'],
    ['loader', 'libraries/net/neoforged/neoforge/<version>/neoforge-<version>-universal.jar'],
    ['mods', 'instances/<instance>/minecraft/mods'],
    ['automodpack', 'instances/<instance>/minecraft/automodpack/modpacks/<server>/mods'],
    ['saves', 'instances/<instance>/minecraft/saves/<world>/datapacks'],
    ['schematics', 'instances/<instance>/minecraft/schematics'],
  ] },
  { id: 'curseforge', rows: [
    ['jar', 'Install/versions/<version>/<version>.jar'],
    ['mods', 'Instances/<profile>/mods'],
    ['saves', 'Instances/<profile>/saves/<world>/datapacks'],
    ['schematics', 'Instances/<profile>/schematics'],
  ] },
  { id: 'modrinth', rows: [
    ['jar', 'meta/versions/<version>/<version>.jar'],
    ['mods', 'profiles/<profile>/mods'],
    ['saves', 'profiles/<profile>/saves/<world>/datapacks'],
    ['schematics', 'profiles/<profile>/schematics'],
  ] },
];

const join = (root, rel, os) => (os === 'windows' ? root + '\\' + rel.replaceAll('/', '\\') : root + '/' + rel);

function pathCell(path) {
  return h('div', { class: 'path' },
    h('code', null, path),
    h('button', { class: 'btn square ghost', type: 'button', title: t('common.copy'), 'aria-label': t('common.copy'),
      onclick: async () => { await copyText(path); toast(t('guide.copied')); } }, icon('copy', 14)));
}

/** Full guide for the recipe sources tab. `only` limits the rows, e.g. ['schematics']. */
export function filesGuide(only = null) {
  let os = detectOs();
  const box = h('div', { class: 'guide' });
  const render = () => {
    const seg = h('div', { class: 'segmented small-seg' }, OSES.map((o) => h('button', {
      type: 'button', class: o === os ? 'active' : '', onclick: () => { os = o; render(); },
    }, t('guide.os.' + o))));
    const blocks = LAUNCHERS.filter((l) => ROOTS[l.id][os]).map((l) => {
      const rows = l.rows.filter(([k]) => !only || only.includes(k));
      if (!rows.length) return null;
      return h('div', { class: 'guide-launcher' },
        h('div', { class: 'guide-name' }, t('guide.l.' + l.id)),
        h('div', { class: 'guide-rows' }, rows.map(([k, rel]) => h('div', { class: 'guide-row' },
          h('div', { class: 'guide-what' }, t('guide.k.' + k)),
          pathCell(join(ROOTS[l.id][os], rel, os))))));
    });
    box.replaceChildren(...[
      h('div', { class: 'guide-top' }, seg, h('span', { class: 'small muted' }, t('guide.os.' + os + '.tip'))),
      ...blocks,
      only ? null : h('div', { class: 'prose small' }, t('guide.notes').split('\n').map((p) => h('p', null, p))),
    ].filter(Boolean));
  };
  render();
  return box;
}
