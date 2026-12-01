'use strict';
const review = document.querySelector('#review');
const catalogue = [
  ['UI-001-A','Controls','Primary action','approved','<button class="btn btn-primary" data-demo>Try action</button>'],
  ['UI-001-B','Controls','Waiting','approved','<button disabled class="btn btn-light">Loading…</button>'],
  ['UI-002-A','Provider cards','Connected storage','approved',providerOverview('active')],
  ['UI-002-B','Provider cards','Expired connection','approved',providerOverview('expired')],
  ['TXT-001-A','Feedback','Empty folder','approved','<div class="notice">This folder is empty.</div>'],
  ['TXT-001-B','Feedback','Retry notice','proposed','<div class="notice">Storage unavailable. Try again later.</div>'],
  ['UI-003-A','Forms','Appearance settings','approved',appearanceControls()],
  ['UI-004-A','Dialogs','Confirm sample action','proposed','<button class="btn btn-light" data-confirm>Disconnect sample storage</button><dialog aria-labelledby="sample-confirm"><h3 id="sample-confirm">Disconnect sample storage?</h3><form method="dialog"><button class="btn btn-light">Cancel</button><button class="btn btn-primary" data-demo>Confirm demo</button></form></dialog>'],
  ['UI-005-A','Dashboard','Storage usage','approved',statCard('Account storage used','4.8 GiB')],
  ['UI-006-A','Files','Resource and action menu','approved',resourceRow({id:'demo',name:'Design notes.txt',kind:'file'},'Text file','1 Dec 2026')],
  ['TXT-002-A','Messages','Permission denial','approved','<p class="notice" role="status">Download unavailable for this resource.</p>'],
  ['UI-007-A','Colour tokens','Workspace palette','approved','<div class="token-list"><span>Surface</span><span>Accent</span><span>Success</span></div>'],
  ['UI-009-A','Navigation','Compact navigation','approved','<details><summary class="btn btn-light">'+icon('menu')+' Menu</summary><button class="btn btn-light" data-demo>My files</button></details>'],
  ['TXT-001-C','Feedback','Alpha 1 overview label','retired','<p>Workspace view · Unified</p>'],
  ['UI-008-A','Typography','Heading and supporting label','approved','<h3>Cloud connections</h3><p class="muted">Google Drive · Read-only</p>'],
  ['PAGE-003-A','Layout','Narrow file name','approved','<div class="sample-file">'+icon('file')+' Quarterly planning · 資料 · revised.txt</div>']
];
const paths = [
  ['Public','Landing','Sign in / Register','Dashboard or connect storage'],
  ['Public','Footer','Privacy / Terms / Help / Changelog','Return to workspace'],
  ['Account','Profile menu','Settings','Appearance / Account'],
  ['Workspace','Dashboard','My files','Folder → File details → My files'],
  ['Connections','Cloud connections','Provider selection','Authorize → Google consent → Connections'],
  ['External','Sign in','Google authentication','CRiB callback → Dashboard'],
  ['Recovery','Expired connection','Reconnect','Google consent → Connections'],
  ['Planned','File details','Provider-native previews','Future release']
];
if (location.pathname === '/__sitemap') {
  review.innerHTML = '<h1>Visual sitemap</h1><p>Follow each route from left to right. Dashed rows indicate planned features.</p><label>Map size <select id="scale"><option>Comfortable</option><option>Compact</option><option>Large</option></select></label><div class="route-map">'+paths.map(([group,entry,step,end],i) =>
    `<article class="card route-line ${group === 'Planned' ? 'planned' : ''}"><small>MAP-00${i+1} · ${group}</small>
       <strong>${entry}</strong><span>→</span><strong>${step}</strong><span>→</span><strong>${end}</strong></article>`).join('')+'</div>';
  document.querySelector('#scale').onchange = event => review.dataset.size = event.target.value;

} else {
  review.innerHTML = '<h1>Design Lab</h1><p>Synthetic component examples for team review.</p><label>Find a component <input type="search" id="find"></label><p role="status" id="result"></p><div class="map">'+catalogue.map(([id,group,name,status,markup]) =>
    `<article class="card"><small>${id} · ${group} · ${status}</small><h2>${name}</h2>${markup}</article>`).join('')+'</div>';
  document.querySelector('#find').oninput = event => {
    for (const card of review.querySelectorAll('article.card')) card.hidden = !card.textContent.toLowerCase().includes(event.target.value.toLowerCase());
  };
  review.onclick = event => {
    if (event.target.closest('[data-confirm]')) review.querySelector('dialog').showModal();
    if (event.target.closest('[data-open-item]')) event.preventDefault();
    if (event.target.closest('[data-demo],[data-inspect],[data-open-item]')) document.querySelector('#result').textContent = 'Demo action completed.';
  };
}
