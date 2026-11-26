import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { accountStore } from '../accounts.mjs';
import { createMysqlRepository, databaseError, loadLocalEnv } from '../database.mjs';

loadLocalEnv();
const username = (process.env.ADMIN_USERNAME ?? '').trim().toLowerCase();
const driver = process.env.ACCOUNT_STORAGE || 'mysql';
if (!/^[a-z0-9_]{3,24}$/.test(username)) throw Error('请在 .env 中填写一个有效的 ADMIN_USERNAME');
if (!['mysql', 'json'].includes(driver)) throw Error('ACCOUNT_STORAGE 只能为 mysql 或 json');
if (!process.stdin.isTTY) throw Error('请在交互式终端运行，以隐藏密码输入');

const output = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
const prompt = createInterface({ input: process.stdin, output, terminal: true });
prompt.on('SIGINT', () => process.exit(130));
async function readPassword(message) {
  process.stdout.write(message);
  try { return await prompt.question(''); }
  finally { process.stdout.write('\n'); }
}
const repository = driver === 'mysql' ? createMysqlRepository() : null;
try {
  const password = await readPassword(`为 ${username} 设置密码（至少 8 位）：`);
  if (password !== await readPassword('再次输入密码：')) throw Error('两次输入的密码不一致');
  const directory = fileURLToPath(new URL('../data/', import.meta.url));
  await accountStore(directory, repository).register(username, password);
  console.log(`管理员 ${username} 已创建。请用该账号登录 /admin。`);
} catch (error) {
  console.error(error.code ? databaseError(error) : error.message);
  process.exitCode = 1;
} finally {
  prompt.close();
  await repository?.close();
}
