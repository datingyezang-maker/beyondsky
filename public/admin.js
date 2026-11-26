const get = id => document.getElementById(id);
const deviceLabels = { mobile: '移动端', desktop: '桌面端', unknown: '未知设备' };
const devices = Object.keys(deviceLabels);
const number = new Intl.NumberFormat('zh-CN');
const time = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
const total = row => devices.reduce((sum, device) => sum + row[device], 0);
let pending, authorized = false;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function table(id, records, fields, empty) {
  if (!records.length) {
    const row = element('tr');
    const cell = element('td', empty);
    cell.colSpan = fields.length;
    row.append(cell);
    get(id).replaceChildren(row);
    return;
  }
  const rows = records.map(record => {
    const row = element('tr');
    for (const field of fields) {
      row.append(field === 'device'
        ? element('td', deviceLabels[record.device], `device ${record.device}`)
        : element('td', typeof field === 'function' ? field(record) : record[field] ?? '—'));
    }
    return row;
  });
  get(id).replaceChildren(...rows);
}

function showTrend(trend) {
  const maximum = Math.max(1, ...trend.map(total));
  get('trend').replaceChildren(...trend.map(day => {
    const row = element('div', undefined, 'trend-row');
    const track = element('div', undefined, 'trend-track');
    const breakdown = devices.map(device => deviceLabels[device] + ' ' + number.format(day[device])).join(' · ');
    track.setAttribute('role', 'img');
    track.setAttribute('aria-label', day.date + ' ' + breakdown);
    track.title = breakdown;
    for (const device of devices) {
      const bar = element('span', undefined, device);
      bar.style.width = (day[device] / maximum * 100) + '%';
      track.append(bar);
    }
    row.append(element('time', day.date.slice(5)), track, element('span', number.format(total(day)), 'trend-total'));
    return row;
  }));
}

function render(data) {
  const logins = total(data.totals);
  get('online-count').textContent = number.format(data.online.length);
  get('online-devices').textContent = devices.map(device => deviceLabels[device] + ' ' + number.format(data.onlineDevices[device])).join(' · ');
  get('login-count').textContent = number.format(logins);
  get('unique-count').textContent = number.format(data.unique);
  get('mobile-count').textContent = number.format(data.totals.mobile);
  get('mobile-share').textContent = logins ? `占登录次数 ${(data.totals.mobile / logins * 100).toFixed(1)}%` : '本期暂无登录记录';
  showTrend(data.trend);
  table('online', data.online, [row => row.username ?? '访客', 'name', 'room', 'device', row => time.format(row.joinedAt)], '目前没有在线玩家。');
  table('logins', data.latest, ['username', 'displayName', 'device', row => row.kind === 'register' ? '首次登录' : '账号登录', row => time.format(row.at)], '这段时间还没有登录记录。');
  get('status').textContent = `北京时间 · 更新于 ${time.format(data.updatedAt)}`;
  get('controls').hidden = get('dashboard').hidden = false;
}

async function refresh() {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  try {
    const response = await fetch('/api/admin/activity?days=' + get('days').value, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]), cache: 'no-store'
    });
    if (controller.signal.aborted) return;
    if (response.status === 401 || response.status === 403) {
      authorized = false;
      get('controls').hidden = get('dashboard').hidden = true;
      get('sign-in').hidden = response.status !== 401;
      get('status').textContent = response.status === 401 ? '请先登录管理账号。' : '当前游戏账号没有管理权限。';
      return;
    }
    if (!response.ok) throw Error('暂时无法读取数据，请刷新页面重试。');
    const report = await response.json();
    if (controller.signal.aborted) return;
    authorized = true;
    render(report);
  } catch {
    if (!controller.signal.aborted) get('status').textContent = '暂时无法读取数据，请刷新重试。';
  } finally {
    if (pending === controller) pending = null;
  }
}

get('refresh').onclick = refresh;
get('days').onchange = refresh;
setInterval(() => { if (authorized && !document.hidden && !pending) void refresh(); }, 30000);
void refresh();
