import {env} from 'cloudflare:workers';

// Only serialize whether the extra code is needed, never any credential.
export function staffTotpEnabled(){
 return Boolean((env as {ADMIN_TOTP_SECRET?:string}).ADMIN_TOTP_SECRET);
}
