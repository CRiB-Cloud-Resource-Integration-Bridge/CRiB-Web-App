const app = document.querySelector('#app');

// Other tabs can still have listings in memory after a session or grant changes.
const sessionUpdates = typeof BroadcastChannel === 'function' ? new BroadcastChannel('crib-session') : null;
sessionUpdates?.addEventListener('message', () => location.reload());
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

let currentUser = null;
let pendingNotice = null;
let shownNotice = null;

const RELEASE = '0.1.0-alpha.3';
let labels = {};
let buildCommit = null;
const notifications = document.querySelector('#notifications');

async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new Error('Cannot reach the CRiB server. Is it running?');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error((data.error && data.error.message) || 'Something went wrong. Please try again.');
    error.code = data.error && data.error.code;
    if (error.code === 'NOT_LOGGED_IN' && currentUser) {
      currentUser = null;
      resetDriveData();
      pendingNotice = 'Your session ended. Please sign in again.';
      navigate('signin');
    }
    throw error;
  }
  return data;
}

async function refreshUser() {
  try {
    currentUser = (await api('/auth/me')).user;
  } catch {}
}

function formatSize(bytes) {
  if (bytes === null || bytes === undefined) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

function formatDate(iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

const FILE_TYPES = {
  'application/vnd.google-apps.folder': ['Folder', 'DIR'],
  'application/vnd.google-apps.document': ['Google Doc', 'DOC'],
  'application/vnd.google-apps.spreadsheet': ['Google Sheet', 'XLS'],
  'application/vnd.google-apps.presentation': ['Google Slides', 'PPT'],
  'application/pdf': ['PDF', 'PDF'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['Word document', 'DOC'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['Excel sheet', 'XLS'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['PowerPoint', 'PPT'],
  'text/plain': ['Text file', 'TXT'],
};

function typeInfo(item) {
  if (Object.hasOwn(FILE_TYPES,item.mimeType)) return FILE_TYPES[item.mimeType];
  const group = String(item.mimeType).split('/')[0];
  if (group === 'image') return ['Image', 'IMG'];
  if (group === 'video') return ['Video', 'VID'];
  if (group === 'audio') return ['Audio', 'AUD'];
  return ['File', 'FILE'];
}

const ROOT = { id: 'root', name: 'My Drive' };

const files = {
  status: 'idle',
  path: [ROOT],
  query: '',
  kind: '',
  items: [],
  nextPageToken: null,
  loadingMore: false,
  error: null,
  request: 0,
  selected: null,
  selectedWhere: '',
};

const overview = { request: 0, status: 'idle', items: [], more: false, error: null, quota: null };

function resetDriveData() {
  locationRevision++; restoredLocation = ''; lastFileStep = 0;
  for (const key of filterKeys) files[key] = '';
  files.request += 1;
  overview.request += 1;
  Object.assign(files, { status: 'idle', path: [ROOT], query: '', kind: '', items: [], nextPageToken: null, loadingMore: false, error: null, selected: null, selectedWhere: '' });
  Object.assign(overview, { status: 'idle', items: [], more: false, error: null, quota: null });
}

async function handleDriveProblem(error) {
  if (error.code === 'DRIVE_EXPIRED' || error.code === 'DRIVE_NOT_CONNECTED') await refreshUser();
}

async function loadOverview() {
  const request = ++overview.request;
  overview.status = 'loading';
  try {
    const [data, quota] = await Promise.all([api('/auth/drive/files?folderId=root'),api('/auth/drive/quota').catch(() => null)]);
    if (request !== overview.request) return;
    overview.quota = quota;
    overview.items = data.items;
    overview.more = Boolean(data.nextPageToken);
    overview.status = 'ready';
  } catch (error) {
    if (!currentUser || request !== overview.request) return;
    overview.status = 'error';
    overview.error = error.message;
    await handleDriveProblem(error);
  }
  renderDriveResult();
}

async function loadFiles({ append = false } = {}) {
  const request = (files.request += 1);
  files.status = append ? files.status : 'loading';
  files.loadingMore = append;
  files.error = null;
  files.pageError = null;

  const params = new URLSearchParams();
  if (files.query) params.set('q', files.query);
  else params.set('folderId', files.path[files.path.length - 1].id);
  for (const key of filterKeys) if (files[key]) params.set(key, files[key]);
  if (append && files.nextPageToken) params.set('pageToken', files.nextPageToken);

  try {
    const data = await api(`/auth/drive/files?${params}`);
    if (request !== files.request) return;
    files.items = append ? [...new Map([...files.items, ...data.items].map(item => [item.id,item])).values()] : data.items;
    files.nextPageToken = data.nextPageToken;
    files.status = 'ready';
  } catch (error) {
    if (request !== files.request || !currentUser) return;
    if (append) {
      files.pageError = error.message;
      files.restartPage = ['PAGE_EXPIRED','INVALID_PAGE'].includes(error.code);
    } else {
      files.status = 'error';
      files.error = error.message;
    }
    await handleDriveProblem(error);
  }
  files.loadingMore = false;
  renderDriveResult();
}

function renderDriveResult() {
  const selector = '[data-search-form] input';
  const search = document.querySelector(selector);
  const searchFocused = document.activeElement === search;
  const choiceFocus = document.activeElement?.closest('[data-choice-menu]')?.dataset.choiceMenu;
  render();
  const replacement = document.querySelector(selector);
  if (search && replacement) {
    replacement.value = search.value;
    if (searchFocused) replacement.focus();
  }
  if (choiceFocus) document.querySelector(`[data-choice-menu="${choiceFocus}"] summary`)?.focus();
}

let restoredLocation = '';
let locationRevision = 0;
let lastFileStep = 0;
const filterKeys = ['kind', 'mime', 'after', 'before', 'sort', 'placement'];

function fileLocation(itemId = '') {
  const params = new URLSearchParams();
  files.path.filter(part => part.id !== 'root').forEach(part => params.append('folder', part.id));
  if (files.query) params.set('q', files.query);
  for (const key of filterKeys) if (files[key]) params.set(key, files[key]);
  if (itemId) params.set('item', itemId);
  return '#' + (itemId ? 'details' : 'files') + (params.size ? '?' + params : '');
}

function enterLocation(hash) {
  if (location.hash !== hash) {
    const previous = history.state?.owner === currentUser.id ? history.state.step : undefined;
    const step = previous === undefined ? 0 : previous + 1;
    lastFileStep = step;
    history.pushState({owner: currentUser.id, step}, '', hash);
  }
  restoredLocation = '';
  syncLocation();
}

function browse(path, query = '') {
  files.path = path;
  files.query = query;
  enterLocation(fileLocation());
}

function showDetails(item) {
  if (currentRoute() === 'dashboard') {
    files.path = [ROOT]; files.query = '';
    for (const key of filterKeys) files[key] = '';
  }
  files.selected = item;
  enterLocation(fileLocation(item.id));
}

async function providerPath(folder) {
  const root = await api('/auth/drive/items/root');
  const path = [];
  const seen = new Set();
  while (folder.id !== root.id && folder.id !== 'root') {
    if (seen.has(folder.id) || path.length >= 100) throw new Error('Unresolved parent');
    seen.add(folder.id);
    path.unshift({id: folder.id, name: folder.name});
    if (!folder.parentId) throw new Error('Parent unavailable');
    folder = folder.parentId === root.id ? root : await api('/auth/drive/items/' + encodeURIComponent(folder.parentId));
  }
  return [ROOT, ...path];
}

async function openItem(id) {
  const item = files.items.concat(overview.items).find(entry => entry.id === id);
  if (!item) return;
  if (currentRoute() === 'dashboard') {
    files.path = [ROOT]; files.query = '';
    for (const key of filterKeys) files[key] = '';
  }
  if (item.kind === 'folder') {
    if (files.query) {
      const revision = locationRevision;
      try {
        const path = await providerPath(item);
        if (revision === locationRevision) browse(path);
      } catch {
        pendingNotice = 'The provider could not resolve the parent path.';
        drawNotice(currentRoute());
      }
    } else browse(files.path.concat({id: item.id, name: item.name}));
  } else showDetails(item);
}

async function syncLocation() {
  const revision = ++locationRevision;
  if (!currentUser || !['files','details'].includes(currentRoute()) || !currentUser.drive.connected) {
    restoredLocation = '';
    return render();
  }
  if (history.state?.owner && history.state.owner !== currentUser.id) {
    history.replaceState(null, '', '#files');
  }
  if (restoredLocation === location.hash) return render();
  restoredLocation = location.hash;
  if (!history.state?.owner) {
    lastFileStep = 0;
    history.replaceState({owner: currentUser.id, step: 0}, '');
  }
  window.navigation?.updateCurrentEntry({state: {owner: currentUser.id, step: history.state.step}});
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const ids = params.getAll('folder');
  const known = files.path.concat(files.items, overview.items);
  files.path = [ROOT, ...ids.map(id => ({id, name: known.find(entry => entry.id === id)?.name || 'Folder'}))];
  files.query = (params.get('q') || '').slice(0,100);
  for (const key of filterKeys) files[key] = params.get(key) || '';
  files.request++;
  files.pageError = null; files.items = []; files.nextPageToken = null; files.loadingMore = false; files.status = 'idle';
  const id = params.get('item');
  if (currentRoute() === 'details' && !id) { history.replaceState(null,'',fileLocation()); return syncLocation(); }
  if (id && files.selected?.id !== id) {
    app.innerHTML = appShell('My files','File details','','<p role="status">Loading resource…</p>');
    bindActions();
    try {
      const item = await api('/auth/drive/items/' + encodeURIComponent(id));
      if (revision !== locationRevision) return;
      files.selected = item;
    } catch (error) {
      if (revision !== locationRevision || !currentUser) return;
      pendingNotice = error.message;
      history.replaceState(null, '', fileLocation()); return syncLocation();
    }
  }
  if (revision !== locationRevision) return;
  render();
  for (const part of files.path.slice(1)) {
    if (known.some(entry => entry.id === part.id && entry.name !== 'Folder')) continue;
    try {
      const meta = await api('/auth/drive/items/' + encodeURIComponent(part.id));
      if (revision !== locationRevision) return;
      part.name = meta.name;
    } catch { break; }
  }
  if (revision === locationRevision && ids.length) renderDriveResult();
}

function locationToolbar() {
  const step = history.state?.step || 0;
  const entries = window.navigation?.entries();
  const index = window.navigation?.currentEntry?.index;
  function canVisit(delta) {
    if (!entries || index === undefined) return delta < 0 ? step > 0 : step < lastFileStep;
    const entry = entries[index + delta];
    const destination = entry?.getState();
    return destination?.owner === currentUser.id && destination.step === step + delta;
  }
  const control = (label, glyph, attr, disabled) => `<button class="btn btn-light" type="button" ${attr} aria-label="${label}" title="${label}" ${disabled ? 'disabled' : ''}>${icon(glyph)}</button>`;
  return `<nav class="file-trail" aria-label="File navigation">
    ${control('Back','arrow-left','data-history="-1"',!canVisit(-1))}
    ${control('Forward','arrow-right','data-history="1"',!canVisit(1))}
    ${control('Up one level','arrow-up','data-parent',currentRoute() === 'details' ? !files.selected?.parentId : files.path.length < 2)}
    ${files.path.map((part,index) => `<a href="#files" data-crumb="${index}">${esc(part.name)}</a>`).join('<span aria-hidden="true">/</span>')}
    </nav>`;
}

async function disconnectDrive(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const result = await api('/auth/drive/disconnect', { method: 'POST' });
    sessionUpdates?.postMessage('changed');
    currentUser.drive = {connected: false, status: 'not_connected'};
    resetDriveData();
    pendingNotice = result.revocation === 'unconfirmed'
      ? 'Disconnected from CRiB. Google did not confirm revocation. Review access in your Google Account.'
      : 'Google Drive was disconnected from CRiB.';
    navigate(workspaceRoute());
  } catch (error) {
    pendingNotice = error.message;
    drawNotice(currentRoute());
  } finally {
    button.disabled = false;
  }
}

const routes = {
  landing: renderLanding,
  settings: () => appShell('','Settings','',`<div class="settings-groups">
    <section><div class="settings-heading">${icon('settings')}<h2>Appearance</h2></div>
      <p>Choose colours and spacing for this device.</p><div class="settings-fields">${appearanceControls()}</div></section>
    <section><div class="settings-heading">${icon('user-round')}<h2>Account</h2></div>
      <a class="settings-link" href="#account">Account information ${icon('arrow-right')}</a>
      <a class="settings-link" href="#manage">Cloud connections ${icon('arrow-right')}</a></section>
  </div>`),
  account: () => appShell('','Account','',`<section class="card settings-card"><h2>${esc(currentUser.name)}</h2>
    <p>${esc(currentUser.email)}</p><p>Available sign-in methods · ${[currentUser.hasPassword && 'Password',currentUser.googleLinked && 'Google'].filter(Boolean).join(', ')}</p>
    <a class="linkish" href="#manage">Manage cloud connections</a></section>`),
  privacy: () => infoPage('privacy'),
  terms: () => infoPage('terms'),
  help: () => infoPage('help'),
  changelog: renderChangelog,
  signin: () => renderAuth('signin'),
  signup: () => renderAuth('signup'),
  empty: renderEmptyDashboard,
  providers: renderProviderSelection,
  authorize: renderAuthorize,
  dashboard: renderDashboard,
  files: renderFiles,
  details: renderFileDetails,
  manage: renderProviderManagement,
  error: renderConnectionError,
};

const publicRoutes = ['landing', 'signin', 'signup', 'changelog', 'privacy','terms','help'];

function navigate(route) {
  if (route === 'files' && currentUser?.drive.connected) return enterLocation(fileLocation());
  if (currentRoute() === route) render();
  else window.location.hash = route;
}

function currentRoute() {
  return window.location.hash.slice(1).split('?')[0] || 'landing';
}

function workspaceRoute() {
  const drive = currentUser.drive;
  if (drive.connected) return 'dashboard';
  return drive.status === 'expired' ? 'error' : 'empty';
}

function detourFor(route) {
  const home = workspaceRoute();
  if (route === 'signin' || route === 'signup') return home;
  if (route === 'empty' || route === 'error') return home === route ? null : home;
  if (['dashboard', 'files', 'details'].includes(route) && home !== 'dashboard') return home;
  if (route === 'details' && !files.selected) return 'files';
  return null;
}

function render() {
  const route = currentRoute();
  if (!currentUser && !publicRoutes.includes(route)) {
    history.replaceState(null, '', '#signin');
    return render();
  }
  if (currentUser) {
    const detour = detourFor(route);
    if (detour) {
      history.replaceState(null, '', '#' + detour);
      return render();
    }
  }

  const renderer = Object.hasOwn(routes, route) ? routes[route] : renderLanding;
  app.innerHTML = renderer();
  const footerHost = app.querySelector('.app-main') || app;
  footerHost.insertAdjacentHTML('beforeend', footer(RELEASE));
  drawNotice(route);
  bindActions();

  if (currentUser && route === 'dashboard' && overview.status === 'idle') loadOverview();
  if (currentUser && route === 'files' && files.status === 'idle') loadFiles();
}

function drawNotice(route) {
  if (pendingNotice) {
    shownNotice = { text: pendingNotice, route };
    pendingNotice = null;
  }
  if (shownNotice?.route !== route) shownNotice = null;
  const text = shownNotice?.text || '';
  if (notifications.dataset.message === text) return;
  notifications.dataset.message = text;
  notifications.innerHTML = text ? `
    <div class="notice app-notice">
      <span role="status">${esc(text)}</span>
      <button type="button" class="btn btn-light" aria-label="Dismiss notice">Dismiss</button>
    </div>` : '';
  notifications.querySelector('button')?.addEventListener('click', () => {
    shownNotice = null;
    drawNotice(route);
  });
}

async function downloadFile(event, item = files.selected) {
  const button = event.currentTarget;
  const owner = currentUser?.id;
  button.disabled = true;
  try {
    const response = await fetch('/auth/drive/files/' + encodeURIComponent(item.id) + '/download');
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      if (result.error?.code === 'NOT_LOGGED_IN') {
        currentUser = null;
        resetDriveData();
        pendingNotice = 'Your session ended. Please sign in again.';
        navigate('signin');
        return;
      }
      throw new Error(result.error?.message || 'The file could not be downloaded.');
    }
    const contents = await response.blob();
    if (currentUser?.id !== owner) return;
    const url = URL.createObjectURL(contents);
    const link = document.createElement('a');
    link.href = url;
    link.download = item.name || 'download';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    pendingNotice = error.message;
    drawNotice(currentRoute());
  } finally {
    button.disabled = false;
  }
}

function bindActions() {
  document.querySelector('[data-restart-listing]')?.addEventListener('click', () => browse(files.path, files.query));
  document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => {
    gridView = button.dataset.view === 'grid';
    render();
    document.querySelector('[data-view][aria-pressed=true]').focus();
  });
  document.querySelectorAll('[data-choice]').forEach(option => option.onclick = () => {
    const {choice,value} = option.dataset;
    if (choice === 'criterion') setSort(value,direction());
    else if (choice === 'direction') setSort(criterion(),value);
    else files[choice] = value;
    browse(files.path, files.query);
    document.querySelector(`[data-choice-menu="${choice}"] summary`)?.focus();
  });
  document.querySelectorAll('[data-sort-heading]').forEach(button => button.onclick = () => {
    const by = button.dataset.sortHeading;
    setSort(by, by === criterion() && direction() === 'asc' ? 'desc' : 'asc');
    browse(files.path,files.query);
  });
  document.querySelectorAll('[data-filter]').forEach(field => field.onchange = () => {
    files[field.dataset.filter] = field.value;
    browse(files.path, files.query);
  });
  const findItem = id => files.items.concat(overview.items).find(entry => entry.id === id);
  document.querySelectorAll('[data-history]').forEach(el => el.onclick = () => history.go(Number(el.dataset.history)));
  document.querySelector('[data-parent]')?.addEventListener('click', async () => {
    if (currentRoute() !== 'details') return browse(files.path.slice(0,-1));
    const revision = locationRevision;
    try {
      const parent = await api('/auth/drive/items/' + encodeURIComponent(files.selected.parentId));
      const path = await providerPath(parent);
      if (revision === locationRevision) browse(path);
    } catch { pendingNotice = 'Parent folder unavailable.'; drawNotice(currentRoute()); }
  });
  document.querySelectorAll('[data-inspect]').forEach(el => el.onclick = () => showDetails(findItem(el.dataset.inspect)));
  document.querySelectorAll('[data-row-download]').forEach(el => el.onclick = event => downloadFile(event,findItem(el.dataset.rowDownload)));
  document.querySelectorAll('[data-copy]').forEach(el => el.onclick = async () => {
    try { await navigator.clipboard.writeText(safeUrl(findItem(el.dataset.copy).openUrl)); pendingNotice = 'Provider link copied.'; }
    catch { pendingNotice = 'Could not copy the provider link.'; }
    el.closest('details').open = false; drawNotice(currentRoute());
  });
  const toggle = document.querySelector('[data-nav]');
  toggle?.addEventListener('click', () => toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true')));
  document.querySelector('[data-download]')?.addEventListener('click', downloadFile);
  document.querySelector('[data-kind]')?.addEventListener('change', (event) => {
    files.kind = event.currentTarget.value;
    browse(files.path, files.query);
    document.querySelector('[data-kind]')?.focus();
  });
  document.querySelectorAll('[data-auth-form]').forEach((form) => {
    form.addEventListener('submit', (event) => submitAuthForm(event, form.dataset.authForm));
  });
  document.querySelectorAll('[data-logout]').forEach((element) => {
    element.addEventListener('click', logout);
  });
  document.querySelectorAll('[data-disconnect]').forEach((element) => {
    element.addEventListener('click', disconnectDrive);
  });

  document.querySelectorAll('[data-route]').forEach((element) => {
    element.addEventListener('click', (event) => {
      event.preventDefault();
      navigate(element.dataset.route);
    });
  });

  document.querySelectorAll('.resource-row').forEach(row => row.addEventListener('click', event => {
    if (!event.target.closest('a,button,details')) openItem(row.querySelector('[data-open-item]').dataset.openItem);
  }));

  document.querySelectorAll('[data-open-item]').forEach((row) => {
    row.addEventListener('click', (event) => {
      event.preventDefault();
      openItem(row.dataset.openItem);
    });
  });

  document.querySelectorAll('[data-crumb]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      browse(files.path.slice(0, Number(link.dataset.crumb) + 1));
    });
  });

  document.querySelectorAll('[data-reset-filters]').forEach(button => button.addEventListener('click', (event) => {
    event.preventDefault();
    for (const key of filterKeys) files[key] = '';
    browse(files.path);
  }));

  document.querySelectorAll('[data-clear-search]').forEach((element) => {
    element.addEventListener('click', (event) => {
      event.preventDefault();
      browse(files.path);
    });
  });

  document.querySelectorAll('[data-load-more]').forEach((element) => {
    element.addEventListener('click', () => {
      loadFiles({ append: true });
      render();
    });
  });

  document.querySelectorAll('[data-retry]').forEach((element) => {
    element.addEventListener('click', () => {
      if (element.dataset.retry === 'overview') overview.status = 'idle';
      else files.status = 'idle';
      render();
    });
  });

  document.querySelector('[data-search-form]')?.addEventListener('submit', (event) => {
    event.preventDefault();
    browse(files.path, event.currentTarget.elements.q.value.trim().slice(0, 100));
  });
}

function button(label, route, type = 'primary') {
  return `<a class="btn btn-${type}" href="#${route}" data-route="${route}">${label}</a>`;
}

function appShell(active, title, subtitle, body, actions = '', searchPlaceholder = 'Search files and folders', searchText = '') {
  const nav = [
    [labels.dashboard || 'Dashboard', 'dashboard'],
    [labels.files || 'My files', 'files'],
    [labels.connections || 'Cloud connections', 'manage'],
  ];

  return `
    <div class="screen app-shell">
      <aside class="sidebar">
        ${brand()}

        <button type="button" class="btn btn-light nav-toggle" data-nav aria-expanded="false" aria-controls="workspace-nav">${icon('menu')} Menu</button>
        <nav id="workspace-nav" class="sidebar-nav" aria-label="Main navigation">
          ${nav.map(([label, route]) => `
            <a class="nav-item ${label === active ? 'active' : ''}" href="#${route}" data-route="${route}" ${label === active ? 'aria-current="page"' : ''}>
              ${icon({dashboard:'layout-dashboard',files:'folder',manage:'cloud'}[route])} ${label}
            </a>
          `).join('')}
        </nav>

        ${profileMenu(currentUser.name)}
      </aside>

      <main class="app-main">
        <header class="topbar">
          ${currentUser.drive.connected ? `
            <form class="workspace-search" role="search" data-search-form>
              <input class="search-box topbar-search" name="q" type="search" maxlength="100"
                aria-label="Search files and folders" placeholder="${esc(searchPlaceholder)}" value="${esc(searchText)}">
              <button class="btn btn-light" type="submit">Search</button>
            </form>` : ''}
          <div class="topbar-spacer"></div>
          ${releaseLink()}
        </header>

        <section class="content">
          <div class="page-head">
            <div>

              <h1>${title}</h1>
              ${subtitle ? `<p>${subtitle}</p>` : ''}
            </div>
            <div>${actions}</div>
          </div>
          ${body}
        </section>
      </main>
    </div>
  `;
}

let gridView = false;
function criterion() { return ['newest','oldest'].includes(files.sort) ? 'date' : 'name'; }
function direction() { return ['newest','descending'].includes(files.sort) ? 'desc' : 'asc'; }
function setSort(by, order) {
  files.sort = by === 'date' ? (order === 'desc' ? 'newest' : 'oldest') : (order === 'desc' ? 'descending' : 'name');
  files.placement ||= 'first';
}
function sortHeading(label, by) {
  if (currentRoute() !== 'files') return label;
  const current = criterion() === by;
  const order = direction() === 'asc' ? 'ascending' : 'descending';
  return `<button data-sort-heading="${by}" aria-label="Sort by ${label}${current ? ', '+order : ''}">${label}${current ? icon(direction() === 'asc' ? 'arrow-up' : 'arrow-down') : ''}</button>`;
}

function fileTable(items) {
  return `
    <div class="table ${gridView && currentRoute() === 'files' ? 'grid-view' : ''}">
      <div class="table-row table-head"><div>${sortHeading('Name','name')}</div><div>Type</div><div class="row-date">${sortHeading('Modified','date')}</div><div class="row-size">Size</div><div>Actions</div></div>
      ${items.map(item => resourceRow(item,typeInfo(item)[0],formatDate(item.modifiedAt),formatSize(item.size))).join('')}
    </div>
  `;
}

function loadingTable() {
  const skeleton = Array.from({ length: 6 }, () => `
    <div class="loading-row">
      <div class="loading-line"></div><div class="loading-line"></div><div class="loading-line"></div><div class="loading-line"></div>
    </div>
  `).join('');

  return `
    <div class="table">
      <div class="table-row table-head"><div>NAME</div><div>TYPE</div><div class="row-date">Modified</div><div class="row-size">Size</div><div></div></div>
      ${skeleton}
    </div>
  `;
}

function problemCard(message, retryWhat) {
  return `
    <div class="card error-card">
      <div class="error-mark">!</div>
      <div>
        ${tag('Could not load files', 'danger')}
        <h2 class="error-title">Something went wrong</h2>
        <p class="muted error-copy">${esc(message)}</p>
        <div class="hero-actions error-actions">
          <button class="btn btn-primary" type="button" data-retry="${retryWhat}">Try again</button>
        </div>
      </div>
    </div>
  `;
}

function releaseLink() {
  return `<a class="tag violet" href="#changelog" data-route="changelog">${RELEASE}</a>`;
}

function renderChangelog() {
  return `
    <div class="screen landing-screen">
      <header class="landing-nav">${brand()}${button('Back to CRiB', currentUser ? workspaceRoute() : 'landing', 'light')}</header>
      <main class="content">
        <h1>Changelog</h1>
        <section class="card release-card">
          <h2>${RELEASE}</h2>
          <p>1 December 2026 · Build ${esc(buildCommit || 'unavailable')}</p>
          <ul>
            <li>Desktop file lists scroll while search, profile and footer stay in view.</li>
            <li>Folders appear first by default. File rows show sizes and offer separate actions in list and grid views.</li>
            <li>Improved dark-mode contrast, provider identification, settings and public pages.</li>
          </ul>
        </section>
      </main>
    </div>`;
}

function quotaLabel(value) {
  return value == null ? labels.quotaUnknown || 'Unavailable' : formatSize(value);
}

const information = {
  privacy: ['Privacy Policy', 'Draft for team review',
    '<p>CRiB stores account identity, password hashes where applicable, Google subject identifiers, session records and connection details in PostgreSQL on Neon. Refresh tokens are encrypted on the server. An essential cookie identifies your CRiB session. Appearance choices are saved on this device.</p><p>Render serves the application. Google provides identity and read-only Drive access. Listings, searches and downloads are processed temporarily. Your browser history can contain search terms and resource identifiers from file navigation. CRiB creates no persistent cloud file or metadata archive. Infrastructure providers may operate request logs.</p><p>Disconnect storage in Cloud connections to remove the local grant and request revocation at Google. Signing out ends the CRiB session. Review permissions in your Google Account if revocation is unconfirmed.</p>'],
  terms: ['Terms of Service', 'Draft for team review',
    '<p>This educational alpha supports test accounts and files you have permission to access. Google controls resource permissions and availability. Downloads of eligible binary files are limited to 20 MiB.</p><p>Use a dedicated account for evaluation. Service availability and uninterrupted access are not guaranteed. Contact the team through Help &amp; feedback.</p>'],
  help: ['Help & feedback', '',
    '<p>Connect Google Drive in Cloud connections, then open My files to browse or search. If authorization expires, reconnect from Cloud connections.</p><p>Report a reproducible issue using synthetic examples. GitHub issues are public. Keep personal files, account identifiers and credentials out of reports.</p><a class="btn btn-primary" href="https://github.com/CRiB-Cloud-Resource-Integration-Bridge/CRiB-Web-App/issues/new" target="_blank" rel="noopener noreferrer">Open a feedback issue</a>']
};
function infoPage(key) {
  const [title, subtitle, copy] = information[key];
  if (currentUser) return appShell('', title, subtitle, `<article class="reading">${copy}</article>`);
  return `<div class="screen"><header class="landing-nav">${brand()}${button('Sign in','signin','light')}</header>
    <main class="reading"><h1>${title}</h1><p>${subtitle}</p>${copy}</main></div>`;
}

function renderLanding() {
  return `
    <div class="screen landing-screen">
      <header class="landing-nav">
        ${brand()}
        <div class="landing-status">${releaseLink()}</div>
        <div class="landing-actions">
          ${currentUser
            ? button('Open your workspace', workspaceRoute())
            : `${button('Sign in', 'signin', 'light')}${button('Create account', 'signup')}`}
        </div>
      </header>

      <section class="landing-main landing-main-v2">
        <div class="hero-copy">
          ${tag('Cloud Resource Integration Bridge', 'violet')}
          <h1>Your cloud files.<br><span class="accent-word">One interface.</span></h1>

          <p class="hero-lead">Browse, search and download files from your Google Drive in one read-only workspace.</p>
          <div class="hero-actions">${currentUser ? button('Open your workspace',workspaceRoute()) : button('Get started','signup')}</div>
        </div>
        <div class="purpose-panel">
          <div class="purpose-panel-head"><h2>Supported storage</h2>${tag('Read-only','success')}</div>
          ${providerOverview(currentUser?.drive.status || 'not_connected')}
        </div>
      </section>
      <section class="about-crib" aria-labelledby="about-title">
        <div><h2 id="about-title">About CRiB</h2><p>CRiB connects your workspace to the files you already keep in Google Drive.</p></div>
        <div>${icon('cloud')}<h3>Connect your storage</h3><p>Sign in to CRiB, then choose the Google account that holds your files. You can disconnect it at any time.</p></div>
        <div>${icon('folder')}<h3>Work with the original</h3><p>Open folders, search by name or download an eligible file. Your Drive stays read-only, and CRiB keeps no separate file library or search history.</p></div>
      </section>
    </div>
  `;
}

function renderAuth(mode) {
  const signup = mode === 'signup';

  return `
    <div class="screen auth-layout">
      <section class="auth-left">
        ${brand()}
        <form class="auth-form" data-auth-form="${signup ? 'signup' : 'signin'}">
          <div class="eyebrow">${signup ? 'Create your workspace' : 'Welcome back'}</div>
          <h1>${signup ? 'Create a CRiB account' : 'Sign in to CRiB'}</h1>
          <p>${signup ? 'Create an account to keep your cloud connections together in one place.' : 'Access your connected storage.'}</p>

          ${signup ? `
            <div class="field">
              <label for="auth-name">Display name</label>
              <input type="text" id="auth-name" name="name" maxlength="80" autocomplete="name" required>
            </div>
          ` : ''}

          <div class="field">
            <label for="auth-email">Email</label>
            <input type="email" id="auth-email" name="email" maxlength="254" autocomplete="email" required>
          </div>

          <div class="field">
            <label for="auth-password">Password</label>
            <input type="password" id="auth-password" name="password" autocomplete="${signup ? 'new-password' : 'current-password'}" ${signup ? 'minlength="8" aria-describedby="password-hint"' : ''} required>
          </div>

          ${signup ? `<p class="field-hint" id="password-hint">Use at least eight characters with a number and a symbol.</p>` : ''}

          <button class="btn btn-primary form-submit" type="submit">${signup ? 'Create account' : 'Sign in'}</button>

          <a class="btn btn-light form-submit google-button" href="/auth/google">Continue with Google</a>

          <div class="form-footer">
            ${signup
              ? `Already registered? <a class="linkish" href="#signin" data-route="signin">Sign in</a>`
              : `New to CRiB? <a class="linkish" href="#signup" data-route="signup">Create account</a>`}
          </div>
        </form>
      </section>

      <aside class="auth-right">
        <div class="auth-orb violet"></div>
        <div class="auth-orb lime"></div>
        <div class="auth-content">
          ${tag('CRiB')}
          <h2>${signup ? 'Set up one<br>cloud workspace.' : 'Less switching.<br>More finding.'}</h2>
          <p>Connect a Google Drive account after signing in. Your files stay in Drive.</p>
          <div class="feature-list">
            <div class="feature-row"><span>Connect</span><strong>Google Drive</strong></div>
            <div class="feature-row"><span>Browse</span><strong>Folders and files</strong></div>
            <div class="feature-row"><span>Manage</span><strong>Connections in one place</strong></div>
          </div>
        </div>
      </aside>
    </div>
  `;
}

function renderEmptyDashboard() {
  const body = `
    <div class="card empty-state">
      <div class="empty-mark">+</div>
      <h2>No cloud storage connected yet.</h2>
      <p>Connect Google Drive to browse your files with read-only access.</p>
      ${button('Connect cloud storage', 'providers')}
    </div>

    ${providerOverview(currentUser.drive.status)}
  `;

  return appShell('Dashboard', `Welcome, ${esc(currentUser.name)}.`, '', body);
}

function renderProviderSelection() {
  const drive = currentUser.drive;
  const action = drive.connected ? button('Manage connection','manage','light') : button('Connect provider','authorize');
  const body = `
    ${providerOverview(drive.status, action)}

    <div class="notice">CRiB asks Google for read-only access. It cannot change, delete or upload anything in your Drive.</div>
  `;

  return appShell('Cloud connections', 'Add a cloud provider', 'Choose a supported storage provider to connect to the CRiB workspace.', body, button('Back to connections', 'manage', 'light'));
}

function renderAuthorize() {
  return `
    <div class="screen authz-wrap">
      <div class="card authz-card">
        <div class="authz-head">
          <div class="authz-title">
            ${providerMark('Google Drive')}
            <div>
              <div class="eyebrow">Authorization</div>
              <h2 class="authz-heading">Connect Google Drive</h2>
            </div>
          </div>
          ${tag('Read-only', 'violet')}
        </div>

        <p class="authz-copy">CRiB will send you to Google, where you approve the access. Google then sends you back here. CRiB never sees your Google password.</p>

        <div class="permission-list">
          <div class="card permission">
            <div class="check">✓</div>
            <div>
              <h4>Identify the connected Google account</h4>
              <p>Lets CRiB show which Google account is connected to this workspace.</p>
            </div>
          </div>

          <div class="card permission">
            <div class="check">✓</div>
            <div>
              <h4>Read your files and folders</h4>
              <p>Lets CRiB display your Drive in the unified file browser. CRiB cannot change or delete anything.</p>
            </div>
          </div>
        </div>

        <div class="notice">You can disconnect at any time in CRiB, or at myaccount.google.com/permissions.</div>

        <div class="authz-actions">
          ${button('Cancel', 'providers', 'light')}
          <a class="btn btn-primary" href="/auth/drive/connect">Continue to Google</a>
        </div>
      </div>
    </div>
  `;
}

function renderDashboard() {
  const drive = currentUser.drive;
  const busy = overview.status === 'idle' || overview.status === 'loading';

  let list;
  if (busy) list = loadingTable();
  else if (overview.status === 'error') list = problemCard(overview.error, 'overview');
  else if (!overview.items.length) list = `<div class="notice">Your Google Drive has no files at the top level yet.</div>`;
  else list = fileTable(overview.items.slice(0, 5));

  const count = busy || overview.status === 'error' ? '…' : `${overview.items.length}${overview.more ? '+' : ''}`;

  const body = `
    <div class="stats-grid">
      ${statCard('Connected accounts', drive.connected ? 1 : 0)}
      ${statCard('Google account storage used', quotaLabel(overview.quota?.used))}
      ${statCard('Available space', quotaLabel(overview.quota?.available))}
      ${statCard('Root resources', count)}
    </div>
    <div class="section-head"><h2>Connected storage</h2></div>
    ${providerOverview(drive.status)}
    ${overview.quota?.limit > 0 && overview.quota.available !== null && overview.quota.available / overview.quota.limit < .1 ? '<p class="notice">Less than 10% of Google account storage is available.</p>' : ''}
    <div class="section-head">
      <h3>Files in My Drive</h3>
      <a class="linkish" href="#files" data-route="files">Browse all files</a>
    </div>

    ${list}
  `;

  return appShell('Dashboard', 'Dashboard', '', body);
}

function filterSelect(key,label,options) {
  return `<label>${label} <select data-filter="${key}">${options.map(([value,name]) =>
    `<option value="${value}" ${files[key] === value ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`;
}
function renderFiles() {
  const busy = files.status === 'idle' || files.status === 'loading';
  const folder = files.path[files.path.length - 1];
  const searching = files.query !== '';

  let list;
  if (busy) list = loadingTable();
  else if (files.status === 'error') list = problemCard(files.error, 'files');
  else if (!files.items.length) {
    list = searching || filterKeys.some(key => files[key])
      ? `<div class="card empty-state compact-empty">
           <div class="empty-mark neutral-empty">0</div>
           <h2>No matching resources.</h2>
           <p>Try a different search term or resource type.</p>
           <a class="btn btn-light" href="#files" data-reset-filters>Clear filters</a>
         </div>`
      : `<div class="notice">This folder is empty.</div>`;
  } else {
    list = fileTable(files.items) + (files.nextPageToken
      ? `<div class="load-more"><button class="btn btn-light" type="button" data-load-more ${files.loadingMore || (files.pageError && files.restartPage) ? 'disabled' : ''}>${files.loadingMore ? 'Loading…' : 'Load more'}</button></div>`
      : '');
  }

  const body = `
    ${locationToolbar()}
    <div class="toolbar file-toolbar">
      <div class="file-filters">
      ${choiceMenu('Type','kind',files.kind,[['','All resources'],['file','Files'],['folder','Folders']])}
      <details class="action-menu choice-menu advanced" ${files.before || files.mime ? 'open' : ''}><summary class="btn btn-light">Advanced filters</summary><div class="menu-panel filter-panel">
        ${filterSelect('mime','File format',[['','Any format'],['application/pdf','PDF'],['text/plain','Plain text'],['application/vnd.google-apps.document','Google Doc']])}
        <label>Modified since (UTC) <input type="date" data-filter="after" value="${esc(files.after || '')}"></label>
        <label>Through (UTC) <input type="date" data-filter="before" value="${esc(files.before || '')}"></label>
      </div></details>
      ${filterKeys.some(key => files[key]) ? '<button class="btn btn-light" data-reset-filters>Reset filters</button>' : ''}
      ${searching ? tag(`Search: ${esc(files.query)}`, 'violet') + `<a class="tag" href="#files" data-clear-search>Clear search ✕</a>` : ''}
      </div><div class="file-order">
        ${choiceMenu('Sort by','criterion',criterion(),[['name','Name'],['date','Date modified']])}
        ${choiceMenu('Direction','direction',direction(),[['asc','Ascending'],['desc','Descending']])}
        ${choiceMenu('Folder placement','placement',files.placement || 'first',[['first','Folders first'],['mixed','Mixed with files']])}
        <div class="view-switch" role="group" aria-label="File view">
          <button data-view="list" aria-label="List view" aria-pressed="${!gridView}">${icon('list')}<span>List</span></button>
          <button data-view="grid" aria-label="Grid view" aria-pressed="${gridView}">${icon('layout-grid')}<span>Grid</span></button>
        </div></div>

    </div>

    ${list}
    ${files.pageError ? `<div class="notice" role="status">${esc(files.pageError)}
      ${files.restartPage ? '<button class="btn btn-light" data-restart-listing>Restart listing</button>' : ''}</div>` : ''}
  `;

  const title = searching ? 'Search results' : files.path.length > 1 ? esc(folder.name) : 'My files';
  const subtitle = searching ? `Drive name matches for “${esc(files.query)}”` : 'Google Drive';
  return appShell('My files', title, subtitle, body, '', 'Search files and folders', files.query);
}

function renderFileDetails() {
  const item = files.selected;
  const [typeName, badge] = typeInfo(item);
  const link = safeUrl(item.openUrl);

  const detailRows = [
    ['Provider', 'Google Drive'],
    ['Type', typeName],
    ['Modified', formatDate(item.modifiedAt)],
    ['Size', formatSize(item.size)],
    ['Location', files.query ? 'Search result · parent not displayed' : files.path.at(-1).name],
  ];

  const body = `
    ${locationToolbar()}
    <div><aside class="card detail-panel">
        <div class="detail-list">
          ${detailRows.map(([key, value]) => `<div class="detail-row"><span>${key}</span><strong>${esc(value)}</strong></div>`).join('')}
        </div>
        <div class="detail-actions">
          ${link
            ? `<a class="btn btn-primary" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open in Google Drive</a>`
            : `<span class="btn btn-light btn-disabled" aria-disabled="true">No link available</span>`}
          ${item.canDownload
            ? `<button class="btn btn-light" type="button" data-download>Download file</button>`
            : '<span class="muted">Download unavailable in CRiB</span>'}
          ${button('Back to files', 'files', 'light')}
        </div>
      </aside>
    </div>
  `;

  return appShell('My files', esc(item.name), '', body);
}

function renderProviderManagement() {
  const drive = currentUser.drive;
  const expired = drive.status === 'expired';

  let action = button('Connect','authorize');
  if (expired) action = '<a class="btn btn-primary" href="/auth/drive/connect">Reconnect</a>';
  else if (drive.connected) action = button('Browse files','files','light');
  const detail = drive.status === 'not_connected' ? '' : [drive.accountEmail, formatDate(drive.connectedAt)].filter(Boolean).join(' · ');
  const driveRow = providerOverview(drive.status, action, detail);

  const disconnectCard = drive.status === 'not_connected' ? '' : `
    <div class="section-head"><h3>Connection actions</h3></div>

    <div class="card provider-row disconnect-card">
      <div class="provider-row-copy">
        <h3>Disconnect Google Drive?</h3>
        <p>CRiB forgets its access and asks Google to cancel it. Nothing is deleted from Google Drive.</p>
      </div>
      <details><summary class="btn btn-light">Disconnect Google Drive</summary><button class="btn btn-danger" type="button" data-disconnect>Confirm disconnect</button></details>
    </div>
  `;

  const body = `
    ${driveRow}
    ${disconnectCard}


  `;

  return appShell('Cloud connections', 'Cloud connections', '', body);
}

function renderConnectionError() {
  const body = `
    <div class="card error-card">
      <div class="error-mark">!</div>
      <div>
        ${tag('Connection expired', 'danger')}

        <p class="muted error-copy">CRiB cannot access your Google Drive right now. Your files are still in Google Drive. Reconnect your account to restore access in CRiB.</p>
        <div class="hero-actions error-actions">
          <a class="btn btn-primary" href="/auth/drive/connect">Reconnect Google Drive</a>
          ${button('Back to connected providers', 'manage', 'light')}
        </div>
      </div>
    </div>
  `;

  return appShell('Cloud connections', 'Google Drive needs attention', '', body + providerOverview('expired'));
}

async function submitAuthForm(event, mode) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  const values = Object.fromEntries(new FormData(form));

  form.querySelector('.form-error')?.remove();
  submit.disabled = true;
  try {
    const result = await api(mode === 'signup' ? '/auth/register' : '/auth/login', { method: 'POST', body: values });
    sessionUpdates?.postMessage('changed');
    currentUser = result.user;
    resetDriveData();
    navigate(workspaceRoute());
  } catch (error) {
    form.insertAdjacentHTML('afterbegin', `<p class="form-error" role="alert">${esc(error.message)}</p>`);
    submit.disabled = false;
  }
}

async function logout() {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch (error) {
    pendingNotice = error.message;
    drawNotice(currentRoute());
    return;
  }
  currentUser = null;
  resetDriveData();
  sessionUpdates?.postMessage('changed');
  pendingNotice = 'Signed out of CRiB.';
  navigate('landing');
}

const notices = {
  use_existing_login: 'Use your existing CRiB sign-in method for this email.',
  signed_in: 'You are signed in with Google.',
  google_denied: 'Google sign-in was cancelled.',
  google_failed: 'Google sign-in failed. Please try again.',
  google_email_unverified: 'Google says your email address is not verified, so we cannot sign you in with it.',
  session_expired: 'Your sign-in attempt expired. Please try again.',
  drive_connected: 'Google Drive is now connected.',
  drive_denied: 'Connecting Google Drive was cancelled.',
  drive_scope_missing: 'Please allow access to your Drive files to connect it.',
  drive_failed: 'Connecting Google Drive failed. Please try again.',
};

function handleNotice() {
  const code = new URLSearchParams(window.location.search).get('notice');
  if (!code) return;
  if (code === 'signed_in' || code === 'drive_connected') sessionUpdates?.postMessage('changed');
  let route = currentRoute();
  if (currentUser && code === 'signed_in') route = workspaceRoute();
  if (currentUser && code === 'drive_connected') route = 'manage';
  history.replaceState(null, '', `${window.location.pathname}#${route}`);
  if (Object.hasOwn(notices, code)) pendingNotice = notices[code];
}

async function start() {
  try {
    currentUser = (await api('/auth/me')).user;
  } catch (error) {
    currentUser = null;
    if (error.code !== 'NOT_LOGGED_IN') pendingNotice = error.message;
  }
  [labels, buildCommit] = await Promise.all([
    fetch('/locales/en.json').then(r => r.json()).catch(() => ({})),
    api('/release').then(r => r.commit).catch(() => null)
  ]);
  handleNotice();
  syncLocation();
}

window.addEventListener('hashchange', syncLocation);
window.addEventListener('DOMContentLoaded', start);
