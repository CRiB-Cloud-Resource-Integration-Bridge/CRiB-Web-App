'use strict';

function icon(name) {
  return `<img class="ui-icon" src="/icons/${name}.svg" alt="" width="20" height="20">`;
}

function providerOverview(status) {
  return `<div class="provider-list">${['Google Drive', 'OneDrive', 'Dropbox'].map((name, i) => {
    const active = i === 0 && status === 'active';
    const label = i ? 'Planned' : active ? 'Connected' : status === 'expired' ? 'Reconnect needed' : 'Available';
    return `<article class="provider-tile ${i ? 'planned' : ''}">${icon(i ? 'cloud' : 'hard-drive')}
      <strong>${name}</strong>${active ? '<span class="account-count" aria-label="1 active account">1</span>' : ''}
      <small>${label}</small></article>`;
  }).join('')}</div>`;
}

function appearanceControls() {
  const selector = (key, values) => `<label class="pref-field">${key === 'theme' ? 'Theme' : 'Interface style'}
    <select data-pref="${key}">${values.map(value =>
      `<option value="${value}" ${preferences[key] === value ? 'selected' : ''}>${value}</option>`).join('')}</select></label>`;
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
