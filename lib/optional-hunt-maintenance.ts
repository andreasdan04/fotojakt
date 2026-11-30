import {diagnosticOperation,reportRecoveredFailure} from './diagnostics';

// Description backfill is enrichment, not authorization, timing or scoring.
// A failed enrichment must not prevent loading the existing hunt. Explicit
// start/update operations and moderation settlement still fail closed.
export async function refreshDescriptionsForRead(backfill:()=>Promise<void>):Promise<void>{
 try{await diagnosticOperation('hunt.word_descriptions',backfill)}
 catch(error){reportRecoveredFailure(error)}
}
