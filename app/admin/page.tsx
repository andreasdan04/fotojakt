import Hunt from '../hunt';
import {staffTotpEnabled} from '@/lib/staff-login-config';
export const dynamic='force-dynamic';
export default function Page(){return <Hunt adminPage staffCodeRequired={staffTotpEnabled()}/>}
