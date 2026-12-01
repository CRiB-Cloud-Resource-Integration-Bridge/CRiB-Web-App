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
  ['UI-004-A','Menus','Confirm action','approved','<details><summary>Disconnect sample storage</summary><button class="btn btn-light" data-demo>Confirm demo</button></details>'],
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
  review.innerHTML = '<h1>Visual sitemap</h1><p>Current navigation and external handoffs. Dashed cards indicate planned destinations.</p><div class="map">'+paths.map(([group,entry,step,end],i) =>
    `<article class="card ${group === 'Planned' ? 'planned' : ''}"><small>MAP-00${i+1} · ${group}</small><h2>${entry}</h2><p>${step} → ${end}</p></article>`).join('')+'</div>';
} else {
  review.innerHTML = '<h1>Design Lab</h1><p>Synthetic component examples for team review.</p><label>Find a component <input type="search" id="find"></label><p role="status" id="result"></p><div class="map">'+catalogue.map(([id,group,name,status,markup]) =>
    `<article class="card"><small>${id} · ${group} · ${status}</small><h2>${name}</h2>${markup}</article>`).join('')+'</div>';
  document.querySelector('#find').oninput = event => {
    for (const card of review.querySelectorAll('article.card')) card.hidden = !card.textContent.toLowerCase().includes(event.target.value.toLowerCase());
  };
  review.onclick = event => {
    if (event.target.closest('[data-demo]')) document.querySelector('#result').textContent = 'Demo action completed.';
  };
}
