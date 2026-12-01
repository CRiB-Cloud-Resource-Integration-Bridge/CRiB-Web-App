'use strict';

function renderSitemap(host) {
  // Each group owns a column. Rows within a column are spaced for the connecting paths.
  const groups = [
    ['Public access',0,0,[['landing','Landing'],['privacy','Privacy Policy'],['terms','Terms of Service'],['changelog','Changelog'],['help','Help & feedback']]],
    ['Authentication',1,0,[['signin','Sign in'],['signup','Register'],['google','Google sign-in']]],
    ['Workspace',2,0,[['dashboard','Dashboard'],['empty','First connection'],['profile','Profile menu']]],
    ['Files',3,0,[['files','My files'],['folder','Folder'],['details','File details']]],
    ['Provider authorization',1,320,[['manage','Cloud connections'],['providers','Choose provider'],['authorize','Authorize Drive'],['consent','Google consent']]],
    ['Account',2,320,[['account','Account'],['settings','Settings'],['appearance','Appearance']]],
    ['Recovery',0,475,[['error','Expired connection']]],
    ['Future',3,320,[['preview','File preview']]],
    ['Review tools',3,500,[['lab','Design Lab'],['map','Visual sitemap']]]
  ];
  const edges = {
    landing:['signin','signup','privacy','terms','changelog','help'], signin:['google','dashboard','empty'],
    signup:['dashboard','empty'], google:['dashboard','empty','signin'], dashboard:['files','profile','manage'],
    empty:['providers'], files:['folder','details'], folder:['files','details'], details:['files','preview'],
    manage:['providers','files','empty'], providers:['authorize','manage'], authorize:['consent','providers'],
    consent:['manage','error'], error:['consent','manage'], profile:['account','settings','help','landing'],
    account:['manage'], settings:['appearance','account']
  };
  const nodes = new Map();
  groups.forEach(([group,column,top,items]) => items.forEach(([id,label],row) =>
    nodes.set(id,{id,label,group,x:40+column*255,y:top+60+row*68})));
  const nodeWidth = 177, nodeHeight = 48;
  const full = {x:0,y:0,w:1030,h:700};
  let view = {...full};
  const linkPath = (a,b) => {
    if (a.x === b.x) {
      if (Math.abs(a.y-b.y) === 68) {
        const down = b.y > a.y;
        return `M${a.x+88} ${a.y+(down?48:0)} V${b.y+(down?0:48)}`;
      }
      return `M${a.x+177} ${a.y+24} h13 V${b.y+24} H${b.x+177}`;
    }
    const right = a.x < b.x;
    const start = a.x + (right ? nodeWidth : 0), end = b.x + (right ? 0 : nodeWidth);
    const bend = start + (right ? 18 : -18);
    return `M${start} ${a.y+25} H${bend} V${b.y+23} H${end}`;
  };
  const arrows = Object.entries(edges).flatMap(([from,targets]) => targets.map(to =>
    `<path data-from="${from}" data-to="${to}" d="${linkPath(nodes.get(from),nodes.get(to))}" marker-end="url(#arrow)"/>`)).join('');
  const bands = groups.map(([name,column,top,items]) =>
    `<g class="map-group"><rect x="${22+column*255}" y="${top+18}" width="214" height="${items.length*68+40}" rx="16"/>
    <text x="${40+column*255}" y="${top+44}">${name}</text></g>`).join('');
  const nodeMarkup = [...nodes.values()].map(({id,label,group,x,y}) =>
    `<g class="map-node" data-node="${id}" data-planned="${group==='Future'}" role="button" tabindex="0" aria-label="${label}, ${group}" transform="translate(${x} ${y})">
    <rect width="${nodeWidth}" height="${nodeHeight}" rx="9"/><text x="12" y="20">${label}</text><text class="map-ref" x="12" y="37">ROUTE · ${id}</text></g>`).join('');
  host.innerHTML = `<h1>Visual sitemap</h1><div class="map-controls"><button data-map="out" aria-label="Zoom out">−</button>
    <output id="map-scale">100%</output><button data-map="in" aria-label="Zoom in">+</button>
    <button data-map="fit">Fit to view</button><button data-map="reset">Reset</button></div>
    <svg id="route-canvas" viewBox="0 0 1030 700" tabindex="0" aria-label="Application routes. Drag or use arrow keys to pan. Select a node to highlight its paths.">
    <defs><marker id="arrow" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 Z"/></marker></defs>
    ${bands}<g class="map-edges">${arrows}</g>${nodeMarkup}</svg>
    <p id="node-info" role="status">Select a route to inspect its connections. Dashed outlines indicate planned features.</p>
    <details><summary>Text route directory</summary><dl>${[...nodes.values()].map(({id,label,group}) =>
      `<dt>ROUTE · ${id} — ${label}</dt><dd>${group}. ${(edges[id] || []).map(target=>nodes.get(target).label).join(' · ') || 'No outgoing path shown.'}</dd>`).join('')}</dl></details>`;
  const svg = host.querySelector('svg');
  function paint() {
    svg.setAttribute('viewBox', [view.x,view.y,view.w,view.h].join(' '));
    host.querySelector('output').value = Math.round(full.w/view.w*100)+'%';
  }
  function select(id) {
    svg.querySelectorAll('[data-from]').forEach(edge => {
      edge.classList.toggle('related',edge.dataset.from===id || edge.dataset.to===id);
    });
    svg.classList.toggle('selected',!!id);
    svg.querySelectorAll('[data-node]').forEach(n => n.setAttribute('aria-pressed',String(n.dataset.node===id)));
    if (id) {
      const links = (edges[id] || []).map(to=>nodes.get(to).label);
      host.querySelector('#node-info').textContent = nodes.get(id).label + ' · ' + (links.length ? 'Leads to ' + links.join(', ') : nodes.get(id).group);
    }
  }
  host.onclick = e => {
    const id = e.target.closest('[data-node]')?.dataset.node;
    if (id) return select(id);
    const cmd = e.target.closest('[data-map]')?.dataset.map;
    if (!cmd) return;
    if (cmd==='fit' || cmd==='reset') {
      view = {...full};
      if (cmd==='reset') {
        select(null);
        host.querySelector('#node-info').textContent='Select a route to inspect its connections.';
      }
    } else {
      const w = Math.max(260, Math.min(1545, view.w*(cmd==='in'?.8:1.25)));
      const h = w*full.h/full.w;
      view = {x:view.x+(view.w-w)/2,y:view.y+(view.h-h)/2,w,h};
    }
    paint();
  };
  svg.onkeydown = e => {
    const id = e.target.closest('[data-node]')?.dataset.node;
    if (id && ['Enter',' '].includes(e.key)) { e.preventDefault(); return select(id); }
    const dir = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if (dir) { e.preventDefault(); view.x+=dir[0]*view.w/12; view.y+=dir[1]*view.h/12; paint(); }
  };
  let drag;
  svg.onpointerdown = e => {
    if (e.button!==0 || e.target.closest('[data-node]')) return;
    svg.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,view:{...view},scale:svg.getScreenCTM().a};
  };
  svg.onpointermove = e => {
    if (!drag) return;
    view.x=drag.view.x-(e.clientX-drag.x)/drag.scale;
    view.y=drag.view.y-(e.clientY-drag.y)/drag.scale;
    paint();
  };
  svg.onlostpointercapture=()=>{drag=null;};
}
