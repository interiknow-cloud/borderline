// Run with: node borderline-server.cjs
const http=require('http');
const fs=require('fs');
const path=require('path');
const {randomInt,randomUUID}=require('crypto');
const rooms=new Map();
const scopes=['World','Africa','Asia','Europe','North America','South America','Oceania'];
const modes=['all','shape','flags','route','caps'];
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const port=Number(process.env.PORT||8080);
function makeCode(){
 let code;
 do{code=Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('')}while(rooms.has(code));
 return code;
}
function configOf(c={}){
 return {m:modes.includes(c.m)?c.m:'all',s:scopes.includes(c.s)?c.s:'World',
  t:[0,180,300,600].includes(Number(c.t))?Number(c.t):300};
}
function playerOf(name){return {id:randomUUID(),name:String(name||'Player').trim().slice(0,14)||'Player',score:0,done:false}}
function snapshot(room,id){
 return {code:room.code,player:id,host:room.host===id,config:room.config,started:room.started,
  revision:room.revision,players:[...room.players.values()]};
}
function reply(res,status,value){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(JSON.stringify(value));
}
function handle(action,d,res){
 if(action==='create'){
  const code=makeCode(),p=playerOf(d.name);
  const room={code,host:p.id,config:configOf(d.config),players:new Map([[p.id,p]]),started:false,revision:1,touched:Date.now()};
  rooms.set(code,room);return reply(res,200,snapshot(room,p.id));
 }
 const room=rooms.get(String(d.code||'').toUpperCase());
 if(!room)return reply(res,404,{error:'Party code not found.'});
 room.touched=Date.now();
 if(action==='join'){
  if(room.started)return reply(res,409,{error:'This match has already started.'});
  if(room.players.size>=16)return reply(res,409,{error:'This party is full.'});
  const p=playerOf(d.name);room.players.set(p.id,p);room.revision++;
  return reply(res,200,snapshot(room,p.id));
 }
 const p=room.players.get(d.player);
 if(!p)return reply(res,404,{error:'Player is no longer in this party.'});
 if(action==='state')return reply(res,200,snapshot(room,p.id));
 if(action==='start'){
  if(room.host!==p.id||room.started)return reply(res,409,{error:'Only the host can start an open party.'});
  room.config.seed=String(d.seed||'').slice(0,10);room.started=true;room.revision++;
  return reply(res,200,snapshot(room,p.id));
 }
 if(action==='score'){
  if(room.started){p.score=Math.max(0,Math.floor(Number(d.score)||0));p.done=!!d.done;room.revision++}
  return reply(res,200,snapshot(room,p.id));
 }
 if(action==='leave'){
  room.players.delete(p.id);room.revision++;
  if(!room.players.size)rooms.delete(room.code);
  else if(room.host===p.id)room.host=room.players.keys().next().value;
  return reply(res,200,{ok:true});
 }
 reply(res,404,{error:'Unknown party action.'});
}
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(req.method==='GET'&&(pathname==='/'||pathname==='/borderline.html')){
  fs.readFile(path.join(__dirname,'borderline.html'),(err,html)=>{
   if(err){res.writeHead(500);return res.end('Game file unavailable.')}
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);
  });return;
 }
 if(req.method!=='POST'||!pathname.startsWith('/api/')){res.writeHead(404);return res.end()}
 let body='';
 req.on('data',chunk=>{body+=chunk;if(body.length>16384)req.destroy()});
 req.on('end',()=>{try{handle(pathname.slice(5),JSON.parse(body||'{}'),res)}catch{reply(res,400,{error:'Could not process party request.'})}});
});
setInterval(()=>{
 const cutoff=Date.now()-3*60*60*1000;
 for(const [code,room] of rooms)if(room.touched<cutoff)rooms.delete(code);
},60000).unref();
server.listen(port,'0.0.0.0',()=>{
 console.log('Borderline is running at http://localhost:'+port);
 console.log('Friends must open the same server address to join your party.');
});
