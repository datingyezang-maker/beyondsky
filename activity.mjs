import path from 'node:path';
import { appendFile, mkdir, readFile } from 'node:fs/promises';

const dayMs = 86_400_000;
const beijingOffset = 28_800_000;
export const devices = ['mobile', 'desktop', 'unknown'];
const dayIndex = at => Math.floor((at + beijingOffset) / dayMs);
const dayLabel = index => new Date(index * dayMs).toISOString().slice(0, 10);

export function deviceType(headers, touchScreen = false) {
  const agent = headers['user-agent'] ?? '';
  const mobile = headers['sec-ch-ua-mobile'];
  if (mobile === '?1' || /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Windows Phone/i.test(agent)
    || (touchScreen === true && /Macintosh/i.test(agent))) return 'mobile';
  if (mobile === '?0' || /Windows NT|Macintosh|X11|Linux|CrOS/i.test(agent)) return 'desktop';
  return 'unknown';
}

export function createActivityStore(dataDir, repository) {
  const directory = path.join(dataDir, 'sign-ins');
  const filename = index => path.join(directory, dayLabel(index) + '.jsonl');
  let writes = Promise.resolve();

  async function record(entry) {
    if (repository) return repository.recordSignIn(entry);
    const write = writes.then(async () => {
      await mkdir(directory, { recursive: true });
      await appendFile(filename(dayIndex(entry.at)), JSON.stringify(entry) + '\n', { mode: 0o600 });
    });
    writes = write.catch(() => {});
    return write;
  }

  async function readDay(index) {
    try {
      const content = await readFile(filename(index), 'utf8');
      return content.split('\n').filter(Boolean).map(line => JSON.parse(line));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return [];
    }
  }

  async function report(days, now = Date.now()) {
    const today = dayIndex(now);
    const first = today - days + 1;
    const trend = Array.from({ length: days }, (_, index) => ({
      date: dayLabel(first + index), mobile: 0, desktop: 0, unknown: 0
    }));
    let unique, latest;
    if (repository) {
      const result = await repository.signInStats(first * dayMs - beijingOffset, now, beijingOffset, dayMs);
      for (const row of result.daily) trend[row.dayIndex - first][row.device] = Number(row.count);
      ({ unique, latest } = result);
    } else {
      await writes;
      const entries = (await Promise.all(trend.map((_, index) => readDay(first + index))))
        .flat().filter(entry => entry.at <= now).sort((a, b) => b.at - a.at);
      for (const entry of entries) trend[dayIndex(entry.at) - first][entry.device]++;
      unique = new Set(entries.map(entry => entry.username)).size;
      latest = entries.slice(0, 100);
    }
    const totals = Object.fromEntries(devices.map(device => [device, trend.reduce((sum, day) => sum + day[device], 0)]));
    return { trend, totals, unique, latest };
  }
  return { record, report };
}
