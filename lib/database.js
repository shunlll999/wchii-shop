import {DatabaseSync} from 'node:sqlite'
import {readFileSync,mkdirSync,readdirSync} from 'node:fs'
import path from 'node:path'
function migrationFiles(){return readdirSync(path.join(process.cwd(),'migrations')).filter(name=>name.endsWith('.sql')).sort()}
function applyMigrations(sql,names){
 const dir=path.join(process.cwd(),'migrations')
 sql.exec('BEGIN IMMEDIATE')
 try{
  for(const name of names){
   if(sql.prepare('SELECT name FROM applied_migrations WHERE name=?').get(name))continue
   sql.exec(readFileSync(path.join(dir,name),'utf8'))
   sql.prepare('INSERT INTO applied_migrations VALUES(?)').run(name)
  }
  sql.exec('COMMIT')
 }catch(error){sql.exec('ROLLBACK');throw error}
}
export function openDatabase(file){
 if(file!==':memory:')mkdirSync(path.dirname(file),{recursive:true})
 const sql=new DatabaseSync(file)
 sql.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS applied_migrations(name TEXT PRIMARY KEY)')
 const names=migrationFiles()
 try{applyMigrations(sql,names)}catch(error){sql.close();throw error}
 const DB={
  prepare(q){return {bind(...a){const stmt=sql.prepare(q);return {first:async()=>stmt.get(...a),all:async()=>({results:stmt.all(...a)}),run:()=>stmt.run(...a)}}}},
  async batch(statements){sql.exec('BEGIN');try{for(const statement of statements)statement.run();sql.exec('COMMIT')}catch(error){sql.exec('ROLLBACK');throw error}}
 }
 return {DB,sql,migrations:names.join('|')}
}
export function getDatabase(){
 const database=(globalThis.wiiwaveDatabase??=openDatabase(process.env.DATABASE_PATH||'./data/shop.sqlite'))
 // Next dev preserves this connection across hot reloads. Apply newly added migrations
 // in place instead of leaving the cached connection on an outdated schema.
 if(process.env.NODE_ENV!=='production'){
  const names=migrationFiles(),signature=names.join('|')
  if(database.migrations!==signature){applyMigrations(database.sql,names);database.migrations=signature}
 }
 return database.DB
}
