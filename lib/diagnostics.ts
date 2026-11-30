import {AsyncLocalStorage} from 'node:async_hooks';

// Deployment marker, not a user/session identifier. Change with diagnostic releases.
export const DIAGNOSTICS_RELEASE='2026-10-23.d1-diagnostics.1';
const operations=new Set([
 'request.handler','hunt.repair_upload','auth.current_user','hunt.member','hunt.access',
 'hunt.ensure_games','hunt.difficulty_polls','hunt.upgrade_daily','hunt.approved_words',
 'hunt.word_descriptions','hunt.reports','hunt.profile','hunt.bonuses','hunt.game',
 'hunt.response','retention.scheduled',
]);
const dbPhases=new Set(['binding','prepare','bind','first','all','run','raw','batch','exec','session']);
const routes=new Set([
 '/api/admin-access','/api/admin-submissions','/api/appeals','/api/auth','/api/avatar',
 '/api/bugs','/api/chat','/api/chat/attachments','/api/chat/moderation','/api/chat/moderation/words',
 '/api/extras','/api/hunt','/api/hunt/upload-check','/api/judging','/api/notifications',
 '/api/photo-reports','/api/privacy/delete','/api/privacy/export','/api/privacy/maintenance',
 '/api/privacy','/api/push','/api/push/tick','/api/rules','/api/social','/api/usage','/api/word-dictionary',
]);
const dynamicRoutes=[['/api/avatar/','/api/avatar/[id]'],['/api/bugs/','/api/bugs/[id]'],
 ['/api/chat/attachments/','/api/chat/attachments/[id]'],['/api/chat/photo/','/api/chat/photo/[id]'],
 ['/api/favorite/','/api/favorite/[token]'],['/api/photo/','/api/photo/[id]']];
const names=new Set(['Error','TypeError','RangeError','ReferenceError','SyntaxError','URIError',
 'EvalError','AggregateError','DOMException','AbortError','TimeoutError']);
const codes=new Set(['D1_ERROR','D1_EXEC_ERROR','D1_TYPE_ERROR','D1_COLUMN_NOTFOUND','D1_SESSION_ERROR',
 'SQLITE_BUSY','SQLITE_LOCKED','SQLITE_CONSTRAINT','SQLITE_ERROR','SQLITE_FULL','SQLITE_IOERR',
 'SQLITE_TOOBIG','SQLITE_NOMEM','SQLITE_READONLY','SQLITE_CORRUPT','SQLITE_MISMATCH',
 'SQLITE_RANGE','SQLITE_MISUSE','SQLITE_NOTADB','SQLITE_INTERRUPT',
 'ECONNRESET','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT',
 'UND_ERR_HEADERS_TIMEOUT','UND_ERR_SOCKET','ERR_STREAM_PREMATURE_CLOSE']);
type Failure={operation:string;dbPhase?:string};
type Context={requestId:string;route:string;method:string;started:number;operation:string;dbPhase?:string;failures:WeakMap<object,Failure>};
const scope=new AsyncLocalStorage<Context>();
const object=(value:unknown):value is object=>value!==null&&(typeof value==='object'||typeof value==='function');
function property(value:unknown,key:string):unknown{try{return object(value)?Reflect.get(value,key):undefined}catch{return undefined}}
export function errorStatus(error:unknown){const status=property(error,'status');return typeof status==='number'&&Number.isInteger(status)&&status>=400&&status<=599?status:500}
export function publicErrorMessage(error:unknown){const message=property(error,'message');return property(error,'status')===errorStatus(error)&&typeof message==='string'?message:'Noe gikk galt. Prøv igjen om litt.'}
function routeFor(request:Request){
 try{const path=new URL(request.url).pathname.replace(/\/$/,'');if(routes.has(path))return path;
 for(const [prefix,template] of dynamicRoutes)if(path.startsWith(prefix)&&!path.slice(prefix.length).includes('/')&&path.length>prefix.length)return template;
 }catch{}return 'unknown';
}
function remember(error:unknown){const context=scope.getStore();if(context&&object(error)&&!context.failures.has(error))context.failures.set(error,{operation:context.operation,dbPhase:context.dbPhase})}
export async function diagnosticOperation<T>(operation:string,task:()=>Promise<T>):Promise<T>{
 const parent=scope.getStore();if(!parent)return task();
 return scope.run({...parent,operation:operations.has(operation)?operation:'request.handler',dbPhase:undefined},async()=>{try{return await task()}catch(error){remember(error);throw error}});
}
function databaseCall<T>(phase:string,task:()=>T):T{
 const invoke=()=>{try{const result=task();if(result&&typeof (result as any).then==='function')return Promise.resolve(result).catch(error=>{remember(error);throw error}) as T;return result}catch(error){remember(error);throw error}};
 const parent=scope.getStore();return parent?scope.run({...parent,dbPhase:dbPhases.has(phase)?phase:'binding'},invoke):invoke();
}
const wrapped=new WeakMap<object,any>(),original=new WeakMap<object,any>();
// Keep native receivers and unwrap batch statements. No SQL, bind values or results are inspected.
export function diagnosticDatabase<T>(database:T):T{
 if(!object(database))return database;
 if(wrapped.has(database))return wrapped.get(database);
 const proxy=new Proxy(database,{get(target,key){
  const value=Reflect.get(target,key,target);if(typeof value!=='function')return value;
  if(key==='prepare'||key==='bind'||key==='withSession')return (...args:any[])=>databaseCall(key==='withSession'?'session':key,()=>diagnosticDatabase(value.apply(target,args)));
  if(key==='batch')return (statements:any[])=>databaseCall('batch',()=>value.call(target,statements.map(s=>object(s)?original.get(s)||s:s)));
  if(['first','all','run','raw','exec'].includes(String(key)))return (...args:any[])=>databaseCall(String(key),()=>value.apply(target,args));
  return value.bind(target);
 }});
 wrapped.set(database,proxy);original.set(proxy,database);return proxy;
}
export function diagnosticBinding<T>(task:()=>T):T{return databaseCall('binding',task)}
function errorCode(error:unknown):string|undefined{
 const code=property(error,'code');if(typeof code==='string'&&codes.has(code))return code;
 // Messages are used only for fixed classification; never emitted or interpolated.
 const message=property(error,'message');if(typeof message==='string'){
  const prefix=message.slice(0,512);for(const known of codes)if(new RegExp('(?:^|[^A-Z_])'+known+'(?:$|[^A-Z_])').test(prefix))return known;
  if(/too many (?:SQL )?(?:queries|subrequests)/i.test(prefix))return 'SUBREQUEST_LIMIT';
  if(/(?:database|D1).*(?:overloaded|overload)|(?:overloaded|overload).*(?:database|D1)/i.test(prefix))return 'DATABASE_OVERLOADED';
  if(/CPU time limit/i.test(prefix))return 'CPU_LIMIT';
 }
}
// Fixed diagnostic categories only. Never return the matching text, SQL, identifiers
// or bindings. A category is a troubleshooting hint, not proof of root cause.
function errorReason(error:unknown):string|undefined{
 const raw=property(error,'message');if(typeof raw!=='string')return;
 const message=raw.slice(0,1024);
 if(/\bno such table\s*:/i.test(message))return 'D1_MISSING_TABLE';
 if(/\bno such column\s*:|\bhas no column named\b/i.test(message))return 'D1_MISSING_COLUMN';
 if(/\b(?:incorrect number of bindings|wrong number of parameter bindings|number of bindings supplied|bind or column index out of range)\b/i.test(message))return 'D1_BINDING_MISMATCH';
 if(/\b(?:UNIQUE|NOT NULL|CHECK|FOREIGN KEY) constraint failed\b/i.test(message))return 'D1_CONSTRAINT';
 if(/\b(?:too many (?:SQL )?(?:queries|subrequests)|too many SQL variables|exceeded (?:the )?maximum number of (?:SQL )?(?:queries|subrequests))\b/i.test(message))return 'D1_QUERY_LIMIT';
 if(/\b(?:D1 DB is overloaded|database is overloaded)\b/i.test(message))return 'D1_OVERLOADED';
 if(/\bstorage (?:operation exceeded timeout which )?caused object to be reset\b|\bD1 DB reset because its code was updated\b/i.test(message))return 'D1_STORAGE_RESET';
 if(/\bNetwork connection lost\b/i.test(message))return 'NETWORK_CONNECTION_LOST';
}
function safeException(error:unknown){
 const name=property(error,'name');const message=property(error,'message');const stack=property(error,'stack');
 // Never include message, function names, paths, URLs, SQL, bindings or arbitrary properties.
 // Numeric source coordinates can be matched to this release's deployed bundle.
 const frames: {source:string;line:number;column:number}[]=[];
 // An Error message can contain fake frame lines. Remove its ENTIRE native header,
 // including embedded newlines, and fail closed if the header cannot be verified.
 const header=typeof name==='string'&&name.length<=64&&typeof message==='string'&&message.length<=4096?name+(message?': '+message:''):undefined;
 const trace=header&&typeof stack==='string'&&stack.startsWith(header+'\n')?stack.slice(header.length+1,header.length+8193):'';
 for(const line of trace.split('\n').slice(0,30)){
  const match=line.match(/^\s+at .+:(\d{1,7}):(\d{1,7})\)?\s*$/);if(!match)continue;
  frames.push({source:'worker',line:Number(match[1]),column:Number(match[2])});if(frames.length===6)break;
 }
 const causes:{type:string;code?:string;reason?:string}[]=[];const seen=new Set<unknown>([error]);let cause=property(error,'cause');
 while(cause&&causes.length<3&&!seen.has(cause)){seen.add(cause);const name=property(cause,'name');causes.push({type:typeof name==='string'&&names.has(name)?name:'UnknownError',code:errorCode(cause),reason:errorReason(cause)});cause=property(cause,'cause')}
 return {type:typeof name==='string'&&names.has(name)?name:'UnknownError',code:errorCode(error),reason:errorReason(error),frames,causes};
}
function emit(error:unknown,status:number|undefined,recovered=false){
 // Logging must never change the response, even with unusual thrown values or a broken logger.
 try{const context=scope.getStore();if(!context)return;const failure=object(error)?context.failures.get(error):undefined;
 console.error(JSON.stringify({event:recovered?'fotojakt.maintenance_failed':'fotojakt.request_failed',schema:1,release:DIAGNOSTICS_RELEASE,
  requestId:context.requestId,route:context.route,method:context.method,...(recovered?{recovered:true}:{status}),
  durationMs:Math.max(0,Math.min(86400000,Date.now()-context.started)),
  operation:failure?.operation||context.operation,dbPhase:failure?.dbPhase,
  exception:safeException(error)}));
 }catch{}
}
// Only for optional maintenance whose failure does not change the response.
// The original diagnostic operation/DB phase remains attached to the error.
export function reportRecoveredFailure(error:unknown):void{emit(error,undefined,true)}
export function withRequestDiagnostics(fn:(req:Request,ctx:any)=>Promise<Response>|Response){return async(req:Request,ctx:any)=>{
 const context:Context={requestId:crypto.randomUUID(),route:routeFor(req),method:['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(req.method)?req.method:'OTHER',started:Date.now(),operation:'request.handler',failures:new WeakMap()};
 return scope.run(context,async()=>{
  let response:Response;
  try{response=await fn(req,ctx);if(response.status>=500)emit(undefined,response.status)}
  catch(error){const status=errorStatus(error);if(status>=500)emit(error,status);response=Response.json({error:publicErrorMessage(error),...(status>=500?{requestId:context.requestId}:{})},{status,headers:{'Cache-Control':'no-store'}})}
  try{response.headers.set('X-Fotojakt-Request-Id',context.requestId)}catch{const headers=new Headers(response.headers);headers.set('X-Fotojakt-Request-Id',context.requestId);response=new Response(response.body,{status:response.status,statusText:response.statusText,headers})}
  return response;
 });
}}
export async function withScheduledDiagnostics(task:()=>Promise<unknown>){
 return scope.run({requestId:crypto.randomUUID(),route:'scheduled',method:'SCHEDULED',started:Date.now(),operation:'retention.scheduled',failures:new WeakMap()},async()=>{try{await task()}catch(error){emit(error,500)}});
}
