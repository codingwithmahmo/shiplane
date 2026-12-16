/* ShipLane dashboard: plain JavaScript, no build step. */
const $ = (sel) => document.querySelector(sel);

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return node;
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

async function refresh() {
  const [projects, deployments] = await Promise.all([api('/api/projects'), api('/api/deployments')]);

  $('#stat-projects').textContent = projects.length;
  $('#stat-deploys').textContent = deployments.length;
  $('#stat-live').textContent = deployments.filter((d) => d.status === 'live').length;

  const list = $('#projects');
  list.replaceChildren(
    ...projects.map((p) =>
      el('div', { class: 'project' }, [
        el('div', {}, [el('strong', {}, p.name), el('div', { class: 'muted' }, `${p.repo} @ ${p.branch}`)]),
        el('div', { class: 'actions' }, [
          el('button', { onclick: () => act(`/api/projects/${p.id}/deploy`) }, 'Deploy'),
          el('button', { class: 'secondary', onclick: () => act(`/api/projects/${p.id}/rollback`) }, 'Rollback'),
        ]),
      ]),
    ),
  );

  $('#deployments').replaceChildren(
    ...deployments.slice(0, 15).map((d) =>
      el('tr', {}, [
        el('td', {}, d.id),
        el('td', {}, d.project),
        el('td', {}, el('code', {}, d.commit)),
        el('td', {}, d.trigger),
        el('td', {}, d.steps.map((s) => s.name).join(' → ')),
        el('td', {}, el('span', { class: `badge ${d.status}` }, d.status)),
        el('td', {}, new Date(d.createdAt).toLocaleTimeString()),
      ]),
    ),
  );
}

async function act(path) {
  try {
    await api(path, { method: 'POST', body: '{}' });
    $('#form-error').textContent = '';
  } catch (err) {
    $('#form-error').textContent = err.message;
  }
  refresh();
}

$('#project-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  try {
    await api('/api/projects', { method: 'POST', body: JSON.stringify(data) });
    e.target.reset();
    $('#form-error').textContent = '';
  } catch (err) {
    $('#form-error').textContent = err.message;
  }
  refresh();
});

refresh();
setInterval(refresh, 5000);
