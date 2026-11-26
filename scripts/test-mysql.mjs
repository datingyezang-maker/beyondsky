import { spawn } from 'node:child_process';
const child = spawn(process.execPath, ['--test', 'tests/mysql.test.mjs'], { stdio: 'inherit', env: { ...process.env, RUN_MYSQL_TESTS: '1' } });
child.on('error', () => { console.error('无法启动 MySQL 集成测试'); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
