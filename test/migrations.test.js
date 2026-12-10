import test from 'node:test';
import assert from 'node:assert/strict';
import {migrateDatabase} from '../src/migrations.js';

function database(tables, {acquired=1}={}){
 const operations=[];
 return {
  operations,
  async execute(sql){
   if(sql.includes('GET_LOCK')){operations.push('lock');return [[{acquired}]];}
   if(sql.includes('RELEASE_LOCK')){operations.push('release');return [[{}]];}
   if(sql.includes('information_schema.TABLES'))return [tables.map(TABLE_NAME=>({TABLE_NAME}))];
   if(sql.includes('information_schema.COLUMNS')){
    return [[{COLUMN_TYPE:"enum('admin','user','staff')",IS_NULLABLE:'NO',COLUMN_DEFAULT:"'user'"}]];
   }
   if(sql.includes('COUNT(*)'))return [[{count:0}]];
   assert.fail(sql);
  },
  async query(sql){
   operations.push(sql.trim());
   const name=/^\s*CREATE TABLE IF NOT EXISTS (discord_\w+)/.exec(sql)?.[1];
   assert.ok(name,sql);
   tables.push(name);
  }
 };
}

test('startup migration repairs a partial Discord schema and reruns without DDL',async()=>{
 const db=database(['users','assets','discord_accounts']);
 await migrateDatabase(db);
 assert.match(db.operations[1],/^CREATE TABLE IF NOT EXISTS discord_admins/);
 await migrateDatabase(db);
 assert.deepEqual(db.operations.slice(2),['release','lock','release']);
});

test('startup migration refuses missing core tables or an unavailable lock',async()=>{
 const db=database(['users']);
 await assert.rejects(migrateDatabase(db),{code:'MISSING_CORE_TABLES',missingTables:['assets']});
 assert.deepEqual(db.operations,['lock','release']);
 const locked=database(['users','assets'],{acquired:0});
 await assert.rejects(migrateDatabase(locked),{code:'MIGRATION_LOCK_TIMEOUT'});
 assert.deepEqual(locked.operations,['lock']);
});
