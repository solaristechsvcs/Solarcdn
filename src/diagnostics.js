export function logError(event, error, context={}) {
 const code=/^[A-Z][A-Z0-9_]{1,63}$/.test(error.code)?error.code:'UNEXPECTED_ERROR';
 const missing=code==='ER_NO_SUCH_TABLE'
  ? /Table '[^']+\.(users|assets|discord_accounts|discord_admins)' doesn't exist/i.exec(error.sqlMessage||error.message)
  : null;
 const file=typeof error.path==='string'&&/^(ENOENT|ENOTDIR|EACCES|EPERM|ENOSPC|EROFS|EISDIR)$/.test(code)?error.path:undefined;
 console.error(JSON.stringify({
  event,code,...context,file,table:missing?.[1]||error.migrationTable,missingTables:error.missingTables
 }));
}
