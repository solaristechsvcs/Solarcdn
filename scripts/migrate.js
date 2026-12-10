import mysql from 'mysql2/promise';
import config from '../config.js';
import {migrateDatabase} from '../src/migrations.js';
import {logError} from '../src/diagnostics.js';

let db;
try {
 db=await mysql.createConnection(config.database);
 await migrateDatabase(db);
 console.log('User roles and Discord tables are ready.');
} catch(error) {
 logError('migration_failed',error);
 process.exitCode=1;
} finally {
 await db?.end();
}
