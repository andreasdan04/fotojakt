import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const vite=await createServer({configFile:false,root:process.cwd(),plugins:[react()],resolve:{alias:{'@':process.cwd()}},server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await vite.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:390,height:700},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const ada={id:'fixture-b',a:'fixture-a',b:'fixture-b',name:'Ada',username:'ada',status:'accepted',requester:'fixture-b'}, bo={id:'fixture-c',a:'fixture-a',b:'fixture-c',name:'Bó',username:'bo',status:'pending',requester:'fixture-c'}, lia={id:'fixture-d',name:'Lia',username:'lia'};
 let friends=[ada,bo],messages=[],calls=[];
 const publicRoom={id:'public',name:'Felles chat',unread:0,lastActivity:1};
 const group={id:'fixture-group',name:'Gruppa',kind:'group',unread:0,lastActivity:2};
 const room={id:'dm:fixture-a:fixture-b',name:'Ada',kind:'friend',unread:0,lastActivity:3};
 await page.route('**/api/social**',route=>{
  const req=route.request();const q=new URL(req.url()).searchParams.get('q');
  if(q){assert.equal(q,'li');return route.fulfill({json:{users:[lia]}})}
  if(req.method()==='POST'){
   const body=req.postDataJSON();calls.push(body);
   if(body.action==='answer-friend')friends=friends.map(f=>f.id===bo.id?{...f,status:'accepted'}:f);
   if(body.action==='friend-request')friends=[...friends,{...lia,status:'pending',requester:'fixture-a'}];
   if(body.action==='remove-friend')friends=friends.filter(f=>f.id!==body.user);
   return route.fulfill({json:{ok:true}});
  }
  return route.fulfill({json:{friends,groups:[],invitations:[],reports:[]}});
 });
 await page.route('**/api/chat**',route=>{
  const req=route.request();const q=new URL(req.url()).searchParams;
  if(req.method()==='POST'){const body=req.postDataJSON();calls.push(body);if(body.action==='send')messages.push({...body,user:'fixture-a',name:'Alex',created:Date.now(),reactions:[]});if(body.action==='delete')messages=[];return route.fulfill({json:{ok:true}})}
  if(q.get('summary')){calls.push({action:'summary'});return route.fulfill({json:{publicRoom,groups:[group,room],unread:0}})}
  assert.equal(q.get('room'),room.id);
  calls.push({action:'open-dm'});
  return route.fulfill({json:{name:'Ada',room:room.id,publicRoom,groups:[group],friends:[room],messages,hasMore:false}});
 });
 const button=name=>page.getByRole('button',{name,exact:true});
 const shown=loc=>loc.waitFor({timeout:12000});
 const base=`http://127.0.0.1:${vite.httpServer.address().port}`;
 await page.goto(base+'/tests/fixtures/social-chat-v57/index.html');
 await shown(button('Chat med Ada'));
 await page.getByRole('searchbox',{name:'Filtrer vennelista'}).fill('@unknown');
 await shown(page.getByText('Ingen venner passer med søket.'));
 await page.getByRole('searchbox',{name:'Filtrer vennelista'}).fill('@ada');
 await shown(button('Chat med Ada'));
 assert.equal(await button('Chat med Bó').count(),0);
 await button('Godta Bó som venn').click();
 await page.getByRole('searchbox',{name:'Filtrer vennelista'}).fill('');
 await shown(button('Chat med Bó'));
 await button('Finn venner').click();
 await page.getByRole('searchbox',{name:'Søk etter nye venner'}).fill('@li');
 await button('Legg til venn').click();
 await shown(page.getByText('Sendte forespørsler (1)'));
 await button('Chat med Ada').click();
 await shown(page.getByRole('heading',{name:'Ada',exact:true}));
 await shown(page.getByText('Start samtalen'));
 assert.equal(calls.some(c=>c.action==='open-dm'),true);
 const input=page.getByRole('textbox',{name:'Skriv melding'});
 await input.fill('Syntetisk testmelding');
 await button('Send melding').click();
 await shown(page.getByText('Syntetisk testmelding',{exact:true}));
 assert.equal(calls.find(c=>c.action==='send').room,room.id);
 await page.getByLabel('Flere meldingsvalg',{exact:true}).click();
 page.once('dialog',d=>d.accept());
 await button('Slett melding').click();
 await shown(page.getByText('Start samtalen'));
 await button('Tilbake til samtaler').click();
 await shown(page.getByRole('searchbox',{name:'Søk i samtaler'}));
 await shown(page.getByRole('button',{name:/Gruppa/}));
 assert.equal(calls.some(c=>c.action==='summary'),true);
 await page.getByRole('searchbox',{name:'Søk i samtaler'}).fill('ada');
 await shown(page.getByRole('button',{name:/Ada/}));
 assert.equal(await page.getByRole('button',{name:/Gruppa/}).count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);
 console.log('PASS: 390px friends filter, accept, new search, friend request, direct DM, send/delete, summary-only overview and conversation search.');
}finally{await browser?.close();await vite.close()}
