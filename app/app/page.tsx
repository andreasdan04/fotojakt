import Hunt from '../hunt';
import {staffTotpEnabled} from '@/lib/staff-login-config';
import type {Metadata} from 'next';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Foto Jakt – Åpne appen',robots:{index:false,follow:true}};
export default function AppPage(){return <Hunt staffCodeRequired={staffTotpEnabled()}/>}
