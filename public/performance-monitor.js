export function createPerformanceMonitor(panel, probe) {
  const fields = Object.fromEntries([...panel.querySelectorAll('[data-metric]')].map(node => [node.dataset.metric, node]));
  const intervals = [];
  const switches = [...panel.querySelectorAll('[data-system]')];
  const systems = Object.fromEntries(switches.map(input => [input.dataset.system, input]));
  const debugPanel = panel.querySelector('#ecology-dev');
  const dev = debugPanel && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const debug = { density: 1, weather: '', period: '', ranges: false, disabled: new Set() };
  if (dev) {
    debugPanel.hidden = false;
    debugPanel.querySelector('#ecology-density').oninput = event => { debug.density = event.target.valueAsNumber; };
    debugPanel.querySelector('#ecology-ranges').onchange = event => { debug.ranges = event.target.checked; };
    for (const key of ['weather','season','hour']) debugPanel.querySelector('#ecology-' + key).onchange = event => { debug[key] = event.target.value; };
    const list = debugPanel.querySelector('#ecology-types');
    list.innerHTML = Object.entries({ bird: '鸟类', insect: '昆虫', land: '陆地', fish: '水生' })
      .map(([id, name]) => `<label><input type="checkbox" data-habitat="${id}" checked>${name}</label>`).join('');
    list.onchange = event => {
      const group = event.target.dataset.habitat;
      if (group) event.target.checked ? debug.disabled.delete(group) : debug.disabled.add(group);
    };
  }
  let sceneTime, messages = 0, lastRefresh, latest;
  let active = false, timer, previousFrame, lastProbe = -Infinity, probing = false, run = 0;
  let cpuTotal = 0, renders = 0, calls = 0, triangles = 0, scale = 1, rtt, actionRtt;
  const metric = (key, value) => { if (fields[key]?.textContent !== value && fields[key]) fields[key].textContent = value; };
  const milliseconds = value => Number.isFinite(value) ? value.toFixed(1) + ' ms' : '—';

  function refresh() {
    if (intervals.length) {
      const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
      const sorted = intervals.slice().sort((a, b) => a - b);
      metric('fps', (1000 / mean).toFixed(1));
      metric('frame', milliseconds(mean));
      metric('p95', milliseconds(sorted[Math.ceil(sorted.length * .95) - 1]));
      metric('drops', String(intervals.filter(value => value >= 50).length));
    }
    if (renders) {
      metric('cpu', milliseconds(cpuTotal / renders));
      metric('calls', String(calls));
      metric('triangles', triangles.toLocaleString('zh-CN'));
      metric('scale', Math.round(scale * 100) + '%');
      metric('gpu', milliseconds(latest.gpu));
      metric('submit', milliseconds(latest.submitMs));
      metric('physics', milliseconds(latest.pathMs));
      metric('ai', milliseconds(latest.actorMs));
      metric('resources', `${latest.modelCount} / ${latest.memory.geometries} / ${latest.materialCount} / ${latest.memory.textures}`);
      metric('npc', String(latest.activeNpc));
      metric('wildlife', String(latest.activeWildlife ?? 0));
      if (dev && debugPanel.open && latest.ecosystem?.states) {
        const { states, typeCounts, sleeping } = latest.ecosystem;
        debugPanel.querySelector('#ecology-states').textContent =
          [states.join(' / '), Object.entries(typeCounts).map(([name, count]) => name + ' ' + count).join(' · '), `休眠或离屏 ${sleeping}`].filter(Boolean).join('｜');
      }
      metric('chunks', latest.activeChunks === undefined ? '整图' : String(latest.activeChunks));
      metric('quality', ({ ultra:'极致', high: '高清', medium: '均衡', low: '流畅', auto: '自动' })[latest.quality]);
      const heap = performance.memory?.usedJSHeapSize;
      metric('heap', Number.isFinite(heap) ? (heap / 1048576).toFixed(1) + ' MiB' : '—');
    }
    const now = performance.now();
    metric('messages', lastRefresh === undefined ? '—' : (messages * 1000 / Math.max(1, now - lastRefresh)).toFixed(1) + ' / 秒');
    lastRefresh = now;
    messages = 0;
    metric('scene', milliseconds(sceneTime));
    metric('network', milliseconds(rtt));
    metric('action', milliseconds(actionRtt));
    intervals.length = 0;
    cpuTotal = renders = 0;
    if (!document.hidden && !probing && performance.now() - lastProbe >= 2000) {
      const currentRun = run;
      const start = lastProbe = performance.now();
      probing = true;
      void probe().then(() => { if (currentRun === run) rtt = performance.now() - start; })
        .catch(() => { if (currentRun === run) rtt = undefined; })
        .finally(() => { if (currentRun === run) probing = false; });
    }
  }
  function toggle() {
    active = !active;
    panel.hidden = !active;
    run++;
    if (!active) {
      clearInterval(timer);
      previousFrame = undefined;
      intervals.length = 0;
      cpuTotal = renders = 0;
      lastRefresh = undefined;
      messages = 0;
      return;
    }
    lastProbe = -Infinity;
    probing = false;
    rtt = actionRtt = undefined;
    for (const node of Object.values(fields)) node.textContent = '—';
    refresh();
    timer = setInterval(refresh, 500);
  }
  panel.querySelector('button').onclick = toggle;
  window.addEventListener('keydown', event => {
    if (event.key !== 'F8' || event.repeat) return;
    event.preventDefault();
    toggle();
  });
  window.addEventListener('pagehide', event => { if (!event.persisted && active) toggle(); });
  return {
    get active() { return active; },
    frame(timestamp, cpu, render, renderScale, metrics) {
      latest = metrics;
      const elapsed = timestamp - previousFrame;
      if (elapsed > 0) intervals.push(elapsed);
      previousFrame = timestamp;
      cpuTotal += cpu;
      renders++;
      calls = render.calls;
      triangles = render.triangles;
      scale = renderScale;
    },
    sceneReady(duration) { sceneTime = duration; },
    message() { if (active) messages++; },
    action(duration) { actionRtt = duration; },
    enabled(name) { return !active || systems[name]?.checked !== false; },
    ecologyDebug() { return active && dev && debugPanel.open ? debug : null; }
  };
}
