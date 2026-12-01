'use strict';

function icon(name) {
  return `<span aria-hidden="true" class="ui-icon icon-${name}"></span>`;
}

const providerMarks = {'Google Drive':'google-drive.png', OneDrive:'onedrive.svg', Dropbox:'dropbox.svg'};
function providerMark(name) {
  return `<img class="provider-mark" src="/providers/${providerMarks[name]}" alt="" width="32" height="32">`;
}
function providerOverview(status, driveAction = '', driveDetail = '') {
  return `<div class="provider-list">${Object.keys(providerMarks).map(name => {
    const planned = name !== 'Google Drive';
    const active = !planned && status === 'active';
    const label = planned ? 'Planned' : active ? 'Connected' : status === 'expired' ? 'Reconnect needed' : 'Available';
    return `<article class="provider-tile ${planned ? 'planned' : ''}"><div class="provider-heading">${providerMark(name)}
      <strong>${name}</strong>${active ? '<span class="account-count" aria-label="1 active account">1</span>' : ''}</div>
      <small>${label}</small>${!planned && driveDetail ? '<p>' + esc(driveDetail) + '</p>' : ''}
      ${planned ? '' : driveAction}</article>`;
  }).join('')}</div>`;
}

function appearanceControls() {
  const selector = (key, values) => `<label class="pref-field">${key === 'theme' ? 'Theme' : 'Interface style'}
    <select data-pref="${key}">${values.map(value =>
      `<option value="${value}" ${preferences[key] === value ? 'selected' : ''}>${value[0].toUpperCase()+value.slice(1)}</option>`).join('')}</select></label>`;
  return selector('theme', ['system','light','dark']) + selector('style', ['standard','minimal']);
}

const preferences = {theme: 'system', style: 'standard'};
const choices = {theme: ['system','light','dark'], style: ['standard','minimal']};
for (const key of Object.keys(choices)) {
  try {
    const saved = localStorage.getItem('crib.' + key);
    if (choices[key].includes(saved)) preferences[key] = saved;
  } catch {}
}
const systemDark = matchMedia('(prefers-color-scheme: dark)');
function applyAppearance() {
  document.documentElement.dataset.theme = preferences.theme === 'system' ? (systemDark.matches ? 'dark' : 'light') : preferences.theme;
  document.documentElement.dataset.style = preferences.style;
}
applyAppearance();
systemDark.addEventListener('change', applyAppearance);
document.addEventListener('change', event => {
  const key = event.target.dataset.pref;
  if (!Object.hasOwn(choices, key) || !choices[key].includes(event.target.value)) return;
  preferences[key] = event.target.value;
  document.querySelectorAll('select[data-pref="'+key+'"]').forEach(select => { select.value=preferences[key]; });
  applyAppearance();
  if (!location.pathname.startsWith('/__')) {
    try { localStorage.setItem('crib.' + key, preferences[key]); } catch {}
  }
});

function dismissMenus(keep, returnFocus) {
  document.querySelectorAll('details.action-menu[open],details.profile-menu[open]').forEach(menu => {
    if (menu === keep) return;
    menu.open = false;
    if (returnFocus) menu.querySelector('summary').focus();
  });
}
document.addEventListener('click', event => dismissMenus(event.target.closest('details'), false));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') dismissMenus(null, true);
});

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['drive.google.com', 'docs.google.com'].includes(url.host)
      && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}


function statCard(label, value) {
  return `<article class="card stat-card" data-component="UI-005-A"><div class="stat-label">${label}</div><strong class="stat-value">${value}</strong></article>`;
}


function resourceRow(item, typeName, modified, size = '—') {
  const id = esc(item.id);
  const url = safeUrl(item.openUrl);
  return `<div class="table-row resource-row" data-component="UI-006-A">
    <a class="file-cell" href="#files" data-open-item="${id}">${icon(item.kind === 'folder' ? 'folder' : 'file')}<span>${esc(item.name)}</span></a>
    <div class="muted">${esc(typeName)}</div><div class="muted row-date">${esc(modified)}</div><div class="muted row-size">${esc(size)}</div>
    <details class="action-menu"><summary aria-label="Actions for ${esc(item.name)}">${icon('ellipsis')}</summary>
      <div class="menu-panel"><button data-inspect="${id}">Details</button>
        ${item.kind === 'folder' ? `<button data-open-item="${id}">Open folder</button>` : ''}
        ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open in Google Drive</a><button data-copy="${id}">Copy provider link</button>` : ''}
        ${item.canDownload ? `<button data-row-download="${id}">Download file</button>` : ''}
      </div></details></div>`;
}

// Keep an open action menu inside the visible part of its scroll pane.
function fitActionMenu(menu) {
  const anchor = menu.querySelector('summary').getBoundingClientRect();
  const pane = menu.closest('.content')?.getBoundingClientRect();
  const above = anchor.top - Math.max(0, pane?.top || 0);
  const below = Math.min(innerHeight, pane?.bottom ?? innerHeight) - anchor.bottom;
  const panel = menu.querySelector('.menu-panel');
  panel.style.translate = '';
  const bounds = panel.getBoundingClientRect();
  const left = Math.max(8, pane?.left || 0);
  const right = Math.min(document.documentElement.clientWidth - 8, pane?.right ?? innerWidth);
  const shift = Math.max(0,left-bounds.left) - Math.max(0,bounds.right-right);
  if (shift) panel.style.translate = shift + 'px';
  const up = below < panel.scrollHeight + 8 && above > below;
  menu.classList.toggle('opens-up', up);
  panel.style.maxHeight = Math.max(44, (up ? above : below) - 8) + 'px';
}
document.addEventListener('toggle', event => {
  if (event.target.matches('details.action-menu[open]')) fitActionMenu(event.target);
}, true);
function fitOpenMenus() {
  document.querySelectorAll('details.action-menu[open]').forEach(fitActionMenu);
}
window.addEventListener('resize', fitOpenMenus);
document.addEventListener('scroll', fitOpenMenus, true);

function profileMenu(name) {
  return `<details class="profile-menu"><summary class="btn btn-light">${icon('user-round')} My profile</summary>
    <div class="menu-panel"><strong>${esc(name)}</strong>
      <a href="#account">Account</a><a href="#settings">Settings</a><a href="#help">Help &amp; feedback</a>
      <button type="button" data-logout>Sign out</button>
    </div></details>`;
}

function tag(label, style = '') {
  return `<span class="tag ${style}">${label}</span>`;
}

function brand() {
  return `
    <a class="brand" href="#landing" data-route="landing">
      <span class="brand-mark">C</span>
      <span>CRiB</span>
    </a>
  `;
}


function footer(version) {
  return `<footer class="global-footer"><span>CRiB · ${esc(version)}</span><nav aria-label="Footer">
    <a href="#privacy">Privacy Policy</a><a href="#terms">Terms of Service</a><a href="#changelog">Changelog</a><a href="#help">Help &amp; feedback</a></nav></footer>`;
}

function choiceMenu(label,key,current,options) {
  return `<details class="action-menu choice-menu" data-choice-menu="${key}">
    <summary class="btn btn-light" aria-label="${esc(label)}">${esc(options.find(([value]) => value === current)?.[1] || label)} ${icon('chevron-down')}</summary>
    <div class="menu-panel" role="group" aria-label="${esc(label)}">${options.map(([value,text]) =>
      `<button type="button" data-choice="${key}" data-value="${value}" aria-pressed="${current === value}">${esc(text)}${current === value ? icon('check') : ''}</button>`).join('')}</div>
  </details>`;
}

document.addEventListener('keydown', event => {
  const menu = event.target.closest('.choice-menu[data-choice-menu]');
  if (!menu || !['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
  event.preventDefault();
  menu.open = true;
  const options = [...menu.querySelectorAll('button')];
  const index = options.indexOf(event.target);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
    : event.key === 'ArrowDown' ? (index + 1) % options.length
    : index <= 0 ? options.length - 1 : index - 1;
  options[next]?.focus();
});
