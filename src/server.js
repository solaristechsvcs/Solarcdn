import mysql from 'mysql2/promise';
import path from 'node:path';
import config from '../config.js';
import {createApp} from './app.js';
import {migrateDatabase} from './migrations.js';
import {logError} from './diagnostics.js';

const db=mysql.createPool({...config.database,waitForConnections:true,connectionLimit:10});
let phase='configuration';
try {
 const storageDir=path.resolve(config.storageDir);
 console.log(JSON.stringify({event:'startup_configuration',storageDir}));
 phase='migration';
 const connection=await db.getConnection();
 try { await migrateDatabase(connection); }
 finally { connection.release(); }
 phase='application';
 const app=await createApp({...config,storageDir},db);
 phase='listen';
 await new Promise((resolve,reject)=>{
  const server=app.listen(config.port,config.host,resolve);
  server.once('error',reject);
 });
 console.log(`SolarCDN listening on ${config.host}:${config.port}`);
} catch(error) {
 logError('startup_failed',error,{phase});
 process.exitCode=1;
 await db.end();
}
