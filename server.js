const express=require('express'),path=require('path'),crypto=require('crypto'),{Pool}=require('pg'),bcrypt=require('bcryptjs');
const app=express(),PORT=process.env.PORT||3000;
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_URL?{rejectUnauthorized:false}:false});
const TTL=1000*60*60*24*30,COOKIE='hv_session';

async function initDB(){
  await pool.query(`
    CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,cat TEXT NOT NULL,data JSONB NOT NULL DEFAULT '{}',updated BIGINT NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,expires BIGINT NOT NULL);
  `);
  await pool.query('DELETE FROM sessions WHERE expires < $1',[Date.now()]);
  console.log('DB ready');
}

function makeToken(){return crypto.randomBytes(32).toString('hex');}

app.use((req,res,next)=>{
  req.cookies={};
  const h=req.headers.cookie;
  if(h)h.split(';').forEach(p=>{const[k,...v]=p.trim().split('=');req.cookies[k.trim()]=decodeURIComponent(v.join('='));});
  next();
});
app.use(express.json({limit:'4mb'}));
app.use((_req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Service-Worker-Allowed','/');next();});
app.use(express.static(path.join(__dirname,'public'),{setHeaders(res,fp){
  if(fp.endsWith('index.html')||fp.endsWith('sw.js'))res.setHeader('Cache-Control','no-cache,no-store,must-revalidate');
}}));

function getToken(req){return req.cookies[COOKIE]||req.headers['x-vault-token']||null;}

async function isAuthed(req){
  const tok=getToken(req);
  if(!tok)return false;
  try{
    const r=await pool.query('SELECT expires FROM sessions WHERE token=$1',[tok]);
    if(r.rowCount===0)return false;
    if(Date.now()>Number(r.rows[0].expires)){
      await pool.query('DELETE FROM sessions WHERE token=$1',[tok]);
      return false;
    }
    await pool.query('UPDATE sessions SET expires=$1 WHERE token=$2',[Date.now()+TTL,tok]);
    return true;
  }catch{return false;}
}

async function createSession(res){
  const token=makeToken();
  await pool.query('INSERT INTO sessions(token,expires) VALUES($1,$2) ON CONFLICT(token) DO UPDATE SET expires=$2',[token,Date.now()+TTL]);
  res.setHeader('Set-Cookie',`${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(TTL/1000)}`);
  return token;
}
function clearCookie(res){res.setHeader('Set-Cookie',`${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);}

app.get('/api/session',async(req,res)=>{
  try{res.json({authed:await isAuthed(req)});}catch{res.json({authed:false});}
});
app.get('/api/status',async(req,res)=>{
  try{const r=await pool.query("SELECT 1 FROM config WHERE key='pin_hash'");res.json({configured:r.rowCount>0});}
  catch(e){res.status(500).json({error:'db_error',detail:e.message});}
});
app.post('/api/setup',async(req,res)=>{
  try{
    const ex=await pool.query("SELECT 1 FROM config WHERE key='pin_hash'");
    if(ex.rowCount>0)return res.status(409).json({error:'already_set'});
    const{pin}=req.body;
    if(!pin||String(pin).length<4)return res.status(400).json({error:'too_short'});
    const hash=await bcrypt.hash(String(pin),10);
    await pool.query('INSERT INTO config(key,value) VALUES($1,$2)',['pin_hash',hash]);
    await createSession(res);
    res.json({ok:true});
  }catch(e){res.status(500).json({error:'db_error',detail:e.message});}
});
app.post('/api/unlock',async(req,res)=>{
  try{
    const r=await pool.query("SELECT value FROM config WHERE key='pin_hash'");
    if(r.rowCount===0)return res.status(404).json({error:'no_pin'});
    const ok=await bcrypt.compare(String(req.body.pin||''),r.rows[0].value);
    if(!ok)return res.status(401).json({error:'wrong_pin'});
    await createSession(res);
    res.json({ok:true});
  }catch(e){res.status(500).json({error:'db_error',detail:e.message});}
});
app.post('/api/lock',async(req,res)=>{
  const tok=getToken(req);
  if(tok)await pool.query('DELETE FROM sessions WHERE token=$1',[tok]).catch(()=>{});
  clearCookie(res);res.json({ok:true});
});
app.get('/api/records',async(req,res)=>{
  if(!await isAuthed(req))return res.status(401).json({error:'unauth'});
  try{
    const r=await pool.query('SELECT id,cat,data FROM records ORDER BY updated DESC');
    const out={};
    r.rows.forEach(row=>{if(!out[row.cat])out[row.cat]=[];out[row.cat].push({id:row.id,cat:row.cat,...row.data});});
    res.json(out);
  }catch(e){res.status(500).json({error:'db_error',detail:e.message});}
});
app.put('/api/records/:id',async(req,res)=>{
  if(!await isAuthed(req))return res.status(401).json({error:'unauth'});
  try{
    const{cat,...fields}=req.body;
    if(!cat)return res.status(400).json({error:'missing_cat'});
    await pool.query(
      `INSERT INTO records(id,cat,data,updated) VALUES($1,$2,$3,EXTRACT(EPOCH FROM NOW())::BIGINT)
       ON CONFLICT(id) DO UPDATE SET data=$3,updated=EXTRACT(EPOCH FROM NOW())::BIGINT`,
      [req.params.id,cat,JSON.stringify(fields)]
    );
    res.json({ok:true});
  }catch(e){res.status(500).json({error:'db_error',detail:e.message});}
});
app.delete('/api/records/:id',async(req,res)=>{
  if(!await isAuthed(req))return res.status(401).json({error:'unauth'});
  try{await pool.query('DELETE FROM records WHERE id=$1',[req.params.id]);res.json({ok:true});}
  catch(e){res.status(500).json({error:'db_error',detail:e.message});}
});
app.get('*',(_req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));

initDB()
  .then(()=>app.listen(PORT,()=>console.log(`Vault :${PORT}`)))
  .catch(e=>{console.error('DB fail:',e.message);process.exit(1);});
