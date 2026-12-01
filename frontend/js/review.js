'use strict';
const review = document.querySelector('#review');
const catalogue = [
  ['UI-001-A','Controls','Primary action','current','<button class="btn btn-primary" data-demo>Try action</button>'],
  ['UI-001-B','Controls','Waiting','current','<button disabled class="btn btn-light">Loading…</button>'],
  ['UI-002-A','Provider cards','Connected storage','current',providerOverview('active')],
  ['UI-002-B','Provider cards','Expired connection','current',providerOverview('expired')],
  ['TXT-001-A','Feedback','Empty folder','current','<div class="notice">This folder is empty.</div>'],
  ['TXT-001-B','Feedback','Retry notice','proposed','<div class="notice">Storage unavailable. Try again later.</div>'],
  ['UI-003-A','Forms','Appearance settings','current',appearanceControls()],
  ['UI-004-A','Dialogs','Confirm sample action','proposed','<button class="btn btn-light" data-confirm>Disconnect sample storage</button><dialog aria-labelledby="sample-confirm"><h3 id="sample-confirm">Disconnect sample storage?</h3><form method="dialog"><button class="btn btn-light">Cancel</button><button class="btn btn-primary" data-demo>Confirm demo</button></form></dialog>'],
  ['UI-005-A','Dashboard','Storage usage','current',statCard('Account storage used','4.8 GB')],
  ['UI-006-A','Files','Resource and action menu','current',resourceRow({id:'demo',name:'Design notes.txt',kind:'file'},'Text file','1 Dec 2026')],
  ['TXT-002-A','Messages','Permission denial','current','<p class="notice" role="status">Download unavailable for this resource.</p>'],
  ['UI-007-A','Colour tokens','Workspace palette','current','<div class="token-list"><span>Surface</span><span>Accent</span><span>Success</span></div>'],
  ['UI-009-A','Navigation','Compact navigation','current','<details><summary class="btn btn-light">'+icon('menu')+' Menu</summary><button class="btn btn-light" data-demo>My files</button></details>'],
  ['TXT-001-C','Feedback','Alpha 1 overview label','retired','<p>Workspace view · Unified</p>'],
  ['UI-008-A','Typography','Heading and supporting label','current','<h3>Cloud connections</h3><p class="muted">Google Drive · Read-only</p>'],
  ['PAGE-003-A','Layout','Narrow file name','current','<div class="sample-file">'+icon('file')+' Quarterly planning · 資料 · revised.txt</div>'],
  ['BRAND-001-A','Branding','CRiB wordmark','current',brand()],
  ['ICON-001-A','Branding','Workspace actions','current',['folder','file','cloud','settings','search','ellipsis'].map(icon).join(' ')],
  ['BTN-002-A','Controls','Provider actions','current','<button class="btn btn-light" data-demo>Browse files</button> <button class="btn btn-danger" data-demo>Disconnect</button>'],
  ['FORM-001-A','Forms','Search resources','current','<form data-search-demo class="workspace-search"><input type="search" class="search-box" aria-label="Sample filename" placeholder="Search files"><button class="btn btn-light">Search</button></form>'],
  ['SORT-001-A','Controls','Folder placement','current',choiceMenu('Folder placement','placement','first',[['first','Folders first'],['mixed','Mixed with files']])],
  ['SORT-001-B','Controls','Sort direction','current',choiceMenu('Direction','direction','desc',[['asc','Ascending'],['desc','Descending']])],
  ['FORM-002-A','Forms','Filter by type','current','<label>Type <select><option>All resources</option><option>Files</option><option>Folders</option></select></label>'],
  ['FORM-002-B','Forms','Date range','current','<details class="advanced"><summary>Advanced filters</summary><label>Modified since (UTC) <input type="date"></label></details>'],
  ['NAV-001-A','Navigation','Workspace destinations','current','<nav class="demo-nav"><a class="nav-item active" href="#dashboard">'+icon('layout-dashboard')+' Dashboard</a><a class="nav-item" href="#files">'+icon('folder')+' My files</a></nav>'],
  ['NAV-002-A','Navigation','Folder breadcrumbs','current','<nav class="file-trail"><button class="btn btn-light" data-demo aria-label="Back">'+icon('arrow-left')+'</button><a href="#files">My Drive</a> / Projects</nav>'],
  ['NAV-003-A','Menus','Profile menu','current',profileMenu('Sample account')],
  ['UI-006-B','Files','Folder row','current',resourceRow({id:'demo-folder',name:'Projects',kind:'folder'},'Folder','1 Dec 2026')],
  ['UI-006-C','Files','File grid','current','<div class="table grid-view">'+resourceRow({id:'demo-grid',name:'Release notes.txt',kind:'file'},'Text file','1 Dec 2026','2.4 KB')+'</div>'],
  ['UI-010-A','Files','File metadata','current','<div class="detail-panel"><div class="detail-row"><span>Provider</span><strong>Google Drive</strong></div><div class="detail-row"><span>Size</span><strong>2.4 KB</strong></div></div>'],
  ['UI-002-C','Provider cards','Available and planned','current',providerOverview('not_connected')],
  ['UI-005-B','Dashboard','Unknown quota','current',statCard('Available space','Unavailable')],
  ['TAG-001-A','Feedback','Authorization badges','current',tag('Read-only','violet')+tag('Connected','success')+tag('Needs attention','danger')],
  ['TXT-002-B','Feedback','Successful connection','current','<div class="notice">Google Drive is now connected.</div>'],
  ['TXT-002-C','Feedback','Low storage','current','<div class="notice">Less than 10% of Google account storage is available.</div>'],
  ['TXT-002-D','Feedback','Listing failure','current','<div class="card error-card">'+tag('Could not load files','danger')+'<button class="btn btn-light" data-demo>Try again</button></div>'],
  ['AUTH-001-A','Authorization','Read-only consent','current','<div class="authz-title">'+providerMark('Google Drive')+tag('Read-only','violet')+'</div><p>CRiB never sees your Google password.</p>'],
  ['PAGE-001-A','Layout','Landing introduction','current','<div class="demo-hero">'+brand()+'<h3>Your cloud files. One interface.</h3><button class="btn btn-primary" data-demo>Get started</button></div>'],
  ['PAGE-002-A','Layout','Sign-in form','current','<div class="field"><label>Sample email<input type="email" placeholder="example@example.test" autocomplete="off"></label></div><button class="btn btn-primary" data-demo>Continue</button>'],
  ['PAGE-004-A','Navigation','Public footer','current',footer('Alpha 3')],
  ['TXT-003-A','Feedback','Dismissible notice','current','<div class="notice"><span>Provider link copied.</span> <button class="btn btn-light" data-dismiss>Dismiss</button></div>']
];
if (location.pathname === '/__sitemap') {
  renderSitemap(review);
} else {
  const groups = [...new Set(catalogue.map(item => item[1]))].sort();
  review.innerHTML = `<h1>Design Lab</h1><p>Synthetic components and interface states.</p>
    <div class="lab-tools"><label>Find a component <input type="search" id="find"></label>
    <label>Category <select id="category"><option value="">All components</option>${groups.map(g=>'<option>'+g+'</option>').join('')}</select></label>
    <label>Preview width <select id="width"><option value="fluid">Available space</option><option value="tablet">Tablet · 768 px</option><option value="phone">Phone · 375 px</option></select></label>
    ${appearanceControls()}</div><p role="status" id="result"></p>
    <div class="map lab-grid">${catalogue.map(([id,group,name,status,markup]) =>
      `<article class="card sample" data-category="${group}"><small>${id} · ${group} · ${status}</small><h2>${name}</h2><div class="sample-body">${markup}</div></article>`).join('')}</div>`;
  const find = review.querySelector('#find');
  const category = review.querySelector('#category');
  const grid = review.querySelector('.lab-grid');
  function filter() {
    let count=0;
    for (const card of grid.children) {
      card.hidden = (category.value && card.dataset.category !== category.value) || !card.textContent.toLowerCase().includes(find.value.toLowerCase());
      if (!card.hidden) count++;
    }
    review.querySelector('#result').textContent = count + (count===1 ? ' component' : ' components');
  }
  find.oninput = category.onchange = filter;
  review.querySelector('#width').onchange = e => grid.dataset.width=e.target.value;
  filter();
  review.onsubmit = e => {
    if (e.target.matches('[data-search-demo]')) {
      e.preventDefault();
      review.querySelector('#result').textContent='Sample search completed.';
    }
  };
  review.onclick = event => {
    const target=event.target;
    const option = target.closest('[data-choice]');
    if (option) {
      const menu = option.closest('details');
      menu.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed',String(button===option)));
      menu.open=false;
      menu.querySelector('summary').focus();
    }
    if (target.closest('[data-confirm]')) review.querySelector('dialog').showModal();
    if (target.closest('[data-dismiss]')) target.closest('.notice').hidden=true;
    if (target.closest('a')) event.preventDefault();
    if (target.closest('[data-demo],[data-inspect],[data-open-item],[data-logout],a')) review.querySelector('#result').textContent='Demo action completed.';
  };
}
