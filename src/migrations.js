import fs from 'node:fs/promises';

export async function migrateDatabase(db) {
 const [[lock]]=await db.execute("SELECT GET_LOCK(CONCAT('solarcdn:', MD5(DATABASE())),30) AS acquired");
 if(Number(lock.acquired)!==1){
  throw Object.assign(new Error('Could not acquire migration lock'),{code:'MIGRATION_LOCK_TIMEOUT'});
 }
 try {
  const [rows]=await db.execute("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND TABLE_NAME IN ('users','assets','discord_accounts','discord_admins')");
  const tables=new Set(rows.map(row=>row.TABLE_NAME));
  const missingTables=['users','assets'].filter(table=>!tables.has(table));
  if(missingTables.length){
   throw Object.assign(new Error('Select the existing SolarCDN database or import schema.sql for a fresh installation'),{code:'MISSING_CORE_TABLES',missingTables});
  }
  await migrateRoles(db);
  await db.query('CREATE TABLE IF NOT EXISTS asset_recovery (asset_id CHAR(36) PRIMARY KEY, content LONGBLOB NOT NULL, FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE)');
  const discordTables=['discord_accounts','discord_admins'];
  if(discordTables.some(table=>!tables.has(table))){
   const sql=await fs.readFile(new URL('../discord-schema.sql',import.meta.url),'utf8');
   const statements=sql.split(';').filter(statement=>statement.trim());
   for(const [index,table] of discordTables.entries()){
    if(!tables.has(table)){
     try { await db.query(statements[index]); }
     catch(error){error.migrationTable=table;throw error;}
    }
   }
  }
 } finally {
  await db.execute("SELECT RELEASE_LOCK(CONCAT('solarcdn:', MD5(DATABASE())))");
 }
}

export async function migrateRoles(db) {
 const [[column]]=await db.execute("SELECT COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='role'");
 if(!column)throw Object.assign(new Error('Missing users.role; review schema manually'),{code:'MISSING_ROLE_COLUMN',migrationTable:'users'});
 const type=column.COLUMN_TYPE;
 // Preserve every existing ENUM ordinal; append staff rather than reorder values.
 if(!/^enum\('(admin|user|staff)'(?:,'(admin|user|staff)')*\)$/.test(type))throw Object.assign(new Error('Unexpected users.role type; review schema manually'),{code:'UNEXPECTED_ROLE_TYPE',migrationTable:'users'});
 const values=[...type.matchAll(/'([^']+)'/g)].map(m=>m[1]);
 if(!values.includes('admin')||!values.includes('user'))throw new Error('Expected admin and user roles');
 const [[invalid]]=await db.execute("SELECT COUNT(*) AS count FROM users WHERE role IS NULL OR role='' OR role NOT IN ('admin','user','staff')");
 if(Number(invalid.count))throw Object.assign(new Error('Invalid existing roles; repair before migrating'),{code:'INVALID_EXISTING_ROLES',migrationTable:'users'});
 if(!values.includes('staff'))values.push('staff');
 if(!type.includes("'staff'")||column.IS_NULLABLE!=='NO'||!['user',"'user'"].includes(column.COLUMN_DEFAULT)){
  try { await db.query(`ALTER TABLE users MODIFY COLUMN role ENUM(${values.map(v=>"'"+v+"'").join(',')}) NOT NULL DEFAULT 'user'`); }
  catch(error){error.migrationTable='users';throw error;}
 }
}
