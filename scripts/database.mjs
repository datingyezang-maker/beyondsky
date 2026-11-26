import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { loadLocalEnv, mysqlConfig, createMysqlRepository, databaseError } from '../database.mjs';
loadLocalEnv(); const config = mysqlConfig(), command = process.argv[2] || 'check';
let repository, connection;
try {
  if (command === 'check') {
    connection = await mysql.createConnection(config);
    const [rows] = await connection.query('SELECT DATABASE() AS db, VERSION() AS version');
    console.log(`MySQL connected: ${rows[0].db} (${rows[0].version})`);
  } else {
    repository = createMysqlRepository(config); await repository.init();
    if (command === 'migrate') {
      let data; try { data = JSON.parse(await readFile(new URL('../data/accounts.json', import.meta.url), 'utf8')); } catch (error) { if (error.code === 'ENOENT') data = { users: [] }; else throw error; }
      let imported = 0, skipped = 0;
      for (const user of data.users) {
        if (await repository.findById(user.id) || await repository.findByUsername(user.username)) { skipped++; continue; }
        await repository.saveUser(user); imported++;
      }
      console.log(`Migration complete: ${imported} imported, ${skipped} existing accounts skipped. Original JSON preserved.`);
    } else if (command !== 'init') throw Error('Use check, init, or migrate.');
    console.log('BeyondSky tables ready:', JSON.stringify(await repository.stats()));
  }
} catch (error) { console.error(databaseError(error)); process.exitCode = 1; }
finally { await connection?.end(); await repository?.close(); }
