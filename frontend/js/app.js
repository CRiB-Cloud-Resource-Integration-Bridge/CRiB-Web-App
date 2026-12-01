const app = document.querySelector('#app');

let currentUser = null;
let pendingNotice = null;
let shownNotice = null;

const RELEASE = '0.1.0-alpha.2';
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
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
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
  if (FILE_TYPES[item.mimeType]) return FILE_TYPES[item.mimeType];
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

  const params = new URLSearchParams();
  if (files.query) params.set('q', files.query);
  else params.set('folderId', files.path[files.path.length - 1].id);
  for (const key of filterKeys) if (files[key]) params.set(key, files[key]);
  if (append && files.nextPageToken) params.set('pageToken', files.nextPageToken);

  try {
    const data = await api(`/auth/drive/files?${params}`);
    if (request !== files.request) return;
    files.items = append ? files.items.concat(data.items) : data.items;
    files.nextPageToken = data.nextPageToken;
    files.status = 'ready';
  } catch (error) {
    if (request !== files.request || !currentUser) return;
    files.status = 'error';
    files.error = error.message;
    await handleDriveProblem(error);
  }
  files.loadingMore = false;
  renderDriveResult();
}

function renderDriveResult() {
  const selector = '[data-search-form] input';
  const search = document.querySelector(selector);
  const searchFocused = document.activeElement === search;
  const filterFocused = document.activeElement?.matches('[data-kind]');
  render();
  const replacement = document.querySelector(selector);
  if (search && replacement) {
    replacement.value = search.value;
    if (searchFocused) replacement.focus();
  }
  if (filterFocused) document.querySelector('[data-kind]')?.focus();
}

let restoredLocation = '';
let locationRevision = 0;
let lastFileStep = 0;
const filterKeys = ['kind', 'mime', 'after', 'before', 'sort'];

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
  files.selected = item;
  enterLocation(fileLocation(item.id));
}

function openItem(id) {
  const item = files.items.concat(overview.items).find(entry => entry.id === id);
  if (!item) return;
  if (currentRoute() === 'dashboard') {
    files.path = [ROOT]; files.query = '';
    for (const key of filterKeys) files[key] = '';
  }
  if (item.kind === 'folder') {
    browse((files.query ? [] : files.path).concat({id: item.id, name: item.name}));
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
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const ids = params.getAll('folder');
  const known = files.path.concat(files.items, overview.items);
  files.path = [ROOT, ...ids.map(id => ({id, name: known.find(entry => entry.id === id)?.name || 'Folder'}))];
  files.query = (params.get('q') || '').slice(0,100);
  for (const key of filterKeys) files[key] = params.get(key) || '';
  files.request++;
  files.items = []; files.nextPageToken = null; files.loadingMore = false; files.status = 'idle';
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
  const control = (label, glyph, attr, disabled) => `<button class="btn btn-light" type="button" ${attr} aria-label="${label}" title="${label}" ${disabled ? 'disabled' : ''}>${icon(glyph)}</button>`;
  return `<nav class="file-trail" aria-label="File navigation">
    ${control('Back','arrow-left','data-history="-1"',!step)}
    ${control('Forward','arrow-right','data-history="1"',step >= lastFileStep)}
    ${control('Up one level','arrow-up','data-parent',files.path.length < 2 && !files.selected?.parentId)}
    ${files.path.map((part,index) => `<a href="#files" data-crumb="${index}">${esc(part.name)}</a>`).join('<span aria-hidden="true">/</span>')}
    </nav>`;
}

async function disconnectDrive(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const result = await api('/auth/drive/disconnect', { method: 'POST' });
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
  settings: () => appShell('','Settings','',`<section class="card settings-card"><h2>Appearance</h2>${appearanceControls()}
    <p>These preferences apply to this device.</p><a class="linkish" href="#account">Account information</a></section>`),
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
  footerHost.insertAdjacentHTML('beforeend', footer());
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
  document.querySelectorAll('[data-filter]').forEach(field => field.onchange = () => {
    files[field.dataset.filter] = field.value;
    browse(files.path, files.query);
  });
  const findItem = id => files.items.concat(overview.items).find(entry => entry.id === id);
  document.querySelectorAll('[data-history]').forEach(el => el.onclick = () => history.go(Number(el.dataset.history)));
  document.querySelector('[data-parent]')?.addEventListener('click', () => browse(files.path.slice(0,-1).length ? files.path.slice(0,-1) : [ROOT]));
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

        <details class="profile-menu"><summary class="btn btn-light">${icon('user-round')} My profile</summary>
          <div class="menu-panel"><strong>${esc(currentUser.name)}</strong>
            <a href="#account">Account</a><a href="#settings">Settings</a><a href="#changelog">What's new</a>
            <a href="#privacy">Privacy</a><a href="#terms">Terms</a><a href="#help">Help &amp; feedback</a>
            <button type="button" data-logout>Sign out</button>
          </div></details>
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

function fileTable(items) {
  return `
    <div class="table">
      <div class="table-row table-head"><div>Name</div><div>Type</div><div>Modified</div><div>Actions</div></div>
      ${items.map(item => {
        const [typeName] = typeInfo(item);
        const id = esc(item.id);
        const url = safeUrl(item.openUrl);
        return `<div class="table-row resource-row">
          <a class="file-cell" href="#files" data-open-item="${id}">${icon(item.kind === 'folder' ? 'folder' : 'file')}<span>${esc(item.name)}</span></a>
          <div class="muted">${esc(typeName)}</div><div class="muted">${esc(formatDate(item.modifiedAt))}</div>
          <details class="action-menu"><summary aria-label="Actions for ${esc(item.name)}">${icon('ellipsis')}</summary>
            <div class="menu-panel"><button data-inspect="${id}">Details</button>
              ${item.kind === 'folder' ? `<button data-open-item="${id}">Open folder</button>` : ''}
              ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open in Google Drive</a><button data-copy="${id}">Copy provider link</button>` : ''}
              ${item.canDownload ? `<button data-row-download="${id}">Download file</button>` : ''}
            </div></details></div>`;
      }).join('')}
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
      <div class="table-row table-head"><div>NAME</div><div>TYPE</div><div>PROVIDER</div><div>MODIFIED</div><div></div></div>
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
  return `<a class="tag violet" href="#changelog" data-route="changelog">Alpha ${RELEASE}</a>`;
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
            <li>Added adaptive navigation, account settings and device appearance preferences.</li>
            <li>Added file history, row actions, storage usage, date and format filters, and sorting.</li>
            <li>Google sign-in and Drive use the existing read-only integration.</li>
          </ul>
        </section>
      </main>
    </div>`;
}

function quotaLabel(value) {
  return value == null ? labels.quotaUnknown || 'Unavailable' : formatSize(value);
}

function statCard(label, value) {
  return `<article class="card stat-card"><div class="stat-label">${label}</div><strong class="stat-value">${value}</strong></article>`;
}

function footer() {
  return `<footer class="global-footer"><span>CRiB · ${RELEASE}</span><nav aria-label="Footer">
    <a href="#privacy">Privacy Policy</a><a href="#terms">Terms of Service</a><a href="#changelog">Changelog</a><a href="#help">Help &amp; feedback</a></nav></footer>`;
}

const information = {
  privacy: ['Privacy Policy', 'Draft for team review',
    '<p>CRiB stores account identity, password hashes where applicable, Google subject identifiers, session records and connection details in PostgreSQL on Neon. Refresh tokens are encrypted on the server. An essential cookie identifies your CRiB session. Appearance choices are saved on this device.</p><p>Render serves the application. Google provides identity and read-only Drive access. Listings, searches and downloads are processed temporarily. CRiB creates no persistent cloud file or metadata archive. Infrastructure providers may operate request logs.</p><p>Disconnect storage in Cloud connections to remove the local grant and request revocation at Google. Signing out ends the CRiB session. Review permissions in your Google Account if revocation is unconfirmed.</p>'],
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

          <p class="hero-lead">
            CRiB is designed to connect supported cloud-storage accounts and present their permitted files
            through one consistent browser, so users do not have to keep switching between separate provider interfaces.
          </p>

          <p class="hero-support">
            Connect Google Drive with read-only access to browse, search and download eligible files.
          </p>

          <div class="hero-actions">
            ${currentUser ? button('Open your workspace', workspaceRoute()) : button('Open CRiB', 'signin')}
            ${button('View providers', currentUser ? 'providers' : 'signin', 'light')}
          </div>

          <div class="prototype-scope">
            <strong>Available in this release</strong>
            <span>Connect a provider, browse permitted resources, search, inspect file details and download eligible files.</span>
          </div>

          <div class="future-note">
            Future product direction may include additional providers, storage-to-storage transfers and local/NAS connections.
            Those capabilities are intentionally outside this alpha.
          </div>
        </div>

        <div class="purpose-panel">
          <div class="purpose-panel-head">
            <div>
              <div class="eyebrow">What CRiB demonstrates</div>
              <h2>One workspace for supported cloud storage</h2>
            </div>
            ${tag('Google Drive first', 'success')}
          </div>

          <div class="purpose-grid">
            <article class="card purpose-card">
              <span class="purpose-number">01</span>
              <h3>Connect accounts</h3>
              <p>Authorize supported providers from one application instead of managing each service separately.</p>
            </article>

            <article class="card purpose-card">
              <span class="purpose-number">02</span>
              <h3>Browse consistently</h3>
              <p>Use one normalized file-browser layout for permitted folders and files from connected providers.</p>
            </article>

            <article class="card purpose-card">
              <span class="purpose-number">03</span>
              <h3>Access files</h3>
              <p>Inspect file information and open or download an eligible resource.</p>
            </article>
          </div>

          <div class="unified-preview">
            <div class="unified-preview-top">
              <strong>Unified file browser</strong>
              ${tag('Provider availability', 'violet')}
            </div>

            <div class="unified-provider-row">
              <span class="provider-icon small-provider-icon">GD</span>
              <div><strong>Google Drive</strong><span>Available with authorization</span></div>
            </div>

            <div class="unified-provider-row planned">
              <span class="provider-icon small-provider-icon">OD</span>
              <div><strong>OneDrive</strong><span>Planned provider</span></div>
            </div>

            <div class="unified-provider-row planned">
              <span class="provider-icon small-provider-icon">DB</span>
              <div><strong>Dropbox</strong><span>Planned provider</span></div>
            </div>
          </div>
        </div>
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
          <p>${signup ? 'Create an account to keep your cloud connections together in one place.' : 'Continue to your unified cloud workspace.'}</p>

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
          <p>CRiB brings supported cloud-storage connections into one interface so files can be browsed through the same workflow.</p>
          <div class="feature-list">
            <div class="feature-row"><span>Connect</span><strong>Supported providers</strong></div>
            <div class="feature-row"><span>Browse</span><strong>Unified resource view</strong></div>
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
      <p>Connect Google Drive to start building your unified CRiB workspace. CRiB only gets permission to read your files.</p>
      ${button('Connect cloud storage', 'providers')}
    </div>

    ${providerOverview(currentUser.drive.status)}
  `;

  return appShell('Dashboard', `Welcome, ${esc(currentUser.name)}.`, 'Connect your first cloud provider to start browsing files through CRiB.', body);
}

function renderProviderSelection() {
  const drive = currentUser.drive;
  const providerCard = (code, name, description, status, action) => `
    <article class="card provider-card">
      <div class="provider-card-top">
        <div class="provider-icon">${code}</div>
        ${status}
      </div>
      <h3>${name}</h3>
      <p>${description}</p>
      ${action}
    </article>
  `;

  const driveCard = drive.connected
    ? providerCard('GD', 'Google Drive', `Connected as ${esc(drive.accountEmail || 'your Google account')}. Browse your files or manage the connection.`, tag('Connected', 'success'), button('Manage connection', 'manage', 'light'))
    : providerCard('GD', 'Google Drive', 'Connect your Google Drive account, then browse your folders and files through CRiB. CRiB can only read your files.', tag('Available', 'violet'), button('Connect provider', 'authorize'));

  const body = `
    <div class="provider-grid">
      ${driveCard}
      ${providerCard('OD', 'OneDrive', 'Planned provider for a later implementation stage. It would use the same CRiB browsing interface.', tag('Planned'), `<span class="btn btn-light btn-disabled" aria-disabled="true">Planned</span>`)}
      ${providerCard('DB', 'Dropbox', 'Planned provider for a later implementation stage. It would use the same CRiB browsing interface.', tag('Planned'), `<span class="btn btn-light btn-disabled" aria-disabled="true">Planned</span>`)}
    </div>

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
            <div class="provider-icon authz-icon">GD</div>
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
      ? `<div class="load-more"><button class="btn btn-light" type="button" data-load-more ${files.loadingMore ? 'disabled' : ''}>${files.loadingMore ? 'Loading…' : 'Load more'}</button></div>`
      : '');
  }

  const body = `
    ${locationToolbar()}
    <div class="toolbar">
      <label for="resource-kind">Type</label>
      <select class="search-box" id="resource-kind" data-kind>
        ${[['', 'All resources'], ['file', 'Files'], ['folder', 'Folders']].map(([value, name]) =>
          `<option value="${value}" ${files.kind === value ? 'selected' : ''}>${name}</option>`).join('')}
      </select>
      ${filterSelect('sort','Sort',[['','Name A–Z'],['descending','Name Z–A'],['newest','Newest first'],['oldest','Oldest first']])}
      <label>Modified since (UTC) <input type="date" data-filter="after" value="${esc(files.after || '')}"></label>
      <details class="advanced" ${files.before || files.mime ? 'open' : ''}><summary>${esc(labels.advanced || 'Advanced filters')}</summary>
        ${filterSelect('mime','File format',[['','Any format'],['application/pdf','PDF'],['text/plain','Plain text'],['application/vnd.google-apps.document','Google Doc']])}
        <label>Through (UTC) <input type="date" data-filter="before" value="${esc(files.before || '')}"></label>
      </details>
      ${filterKeys.some(key => files[key]) ? '<button class="btn btn-light" data-reset-filters>Reset filters</button>' : ''}
      ${searching ? tag(`Search: ${esc(files.query)}`, 'violet') + `<a class="tag" href="#files" data-clear-search>Clear search ✕</a>` : ''}
      <div class="toolbar-spacer"></div>

    </div>

    ${list}
  `;

  const title = searching ? 'Search results' : files.path.length > 1 ? esc(folder.name) : 'Browse files';
  const subtitle = searching ? `Google Drive · results for “${esc(files.query)}”` : 'Google Drive · view your files and folders through the CRiB interface.';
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

  const driveRow = drive.status === 'not_connected'
    ? `<div class="card provider-row">
         <div class="provider-icon">GD</div>
         <div class="provider-row-copy">
           <h3>Google Drive</h3>
           <p>Not connected yet.</p>
         </div>
         ${tag('Not connected')}
         ${button('Connect', 'authorize')}
       </div>`
    : `<div class="card provider-row">
         <div class="provider-icon">GD</div>
         <div class="provider-row-copy">
           <h3>Google Drive</h3>
           <p>${esc(drive.accountEmail || 'Google account')} · connected ${esc(formatDate(drive.connectedAt))}</p>
         </div>
         ${expired ? tag('Needs attention', 'danger') : tag('Connected', 'success')}
         ${expired ? `<a class="btn btn-primary" href="/auth/drive/connect">Reconnect</a>` : button('Browse files', 'files', 'light')}
       </div>`;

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
        <h2 class="error-title">Google Drive connection needs to be restored</h2>
        <p class="muted error-copy">CRiB cannot access your Google Drive right now. Your files are still in Google Drive. Reconnect your account to restore access in CRiB.</p>
        <div class="hero-actions error-actions">
          <a class="btn btn-primary" href="/auth/drive/connect">Reconnect Google Drive</a>
          ${button('Back to connected providers', 'manage', 'light')}
        </div>
      </div>
    </div>
  `;

  return appShell('Cloud connections', 'Google Drive needs attention', 'Your Google Drive connection has ended or was removed.', body);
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