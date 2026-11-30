import {applyChristmasHunts} from './lib/christmas-hunts';
import {activeChristmasNotice} from './lib/christmas-notice-times';
import {dispatchChristmasNotice} from './lib/christmas-notices';
import handler from 'vinext/server/fetch-handler';
import {runRetention} from './lib/retention';
import {withScheduledDiagnostics} from './lib/diagnostics';
import {preventStaleDocument} from './lib/document-cache';

export default {...handler,
 async fetch(...args:Parameters<typeof handler.fetch>){
  const [req,,ctx]=args;
  // Deployment-defined, fixed notices only; this path accepts no campaign data.
  if(req.method==='GET' && new URL(req.url).pathname==='/api/hunt' && activeChristmasNotice())ctx?.waitUntil(dispatchChristmasNotice().catch(()=>{}));
  return preventStaleDocument(await handler.fetch(...args));
 },
 scheduled(_event:ScheduledController,_env:unknown,ctx:ExecutionContext){
  ctx.waitUntil(withScheduledDiagnostics(async()=>{
   await applyChristmasHunts().catch(()=>{});
   await dispatchChristmasNotice().catch(()=>{});
   return runRetention();
  }));
 }
};
