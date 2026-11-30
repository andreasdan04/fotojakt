import Hunt from './hunt';
import {staffTotpEnabled} from '@/lib/staff-login-config';
import LandingHome from './landing-home';

const legacyAppParams=['hunt','season','chat','message','social','lightning'];
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const params=await searchParams;
 if(params.source==='app'||legacyAppParams.some(key=>params[key]!==undefined))return <Hunt staffCodeRequired={staffTotpEnabled()}/>;
 return <LandingHome/>;
}
