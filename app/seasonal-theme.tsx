'use client';

import {holidayTheme} from '@/lib/holiday-theme';
import {useEffect, useState} from 'react';
import {isPinkRibbonActive, PINK_RIBBON_START, PINK_RIBBON_END} from '@/lib/pink-ribbon';

function ChristmasLights() {
  return <svg className="christmas-lights" viewBox="0 0 320 36" fill="none" aria-hidden="true">
    <path d="M0 3Q40 32 80 5Q120 31 160 5Q200 31 240 5Q280 32 320 3" stroke="#a2bca9" strokeWidth="1.5"/>
    {[6, 27, 48, 69, 89, 110, 131, 151, 169, 190, 211, 231, 251, 272, 293, 314].map((x, i) => {
      const y = [9, 17, 18, 12, 12, 18, 17, 10][i % 8];
      const color = ['#ffda89', '#ff9b91', '#b4e5b8', '#ffdf96'][i % 4];
      return <g key={x} transform={`translate(${x} ${y})`} style={{color}}>
        <path d="M0 0v4" stroke="#b6c9b3" strokeWidth="2"/>
        <path className="christmas-bulb" d="M-2.8 5a2.8 2.8 0 1 1 5.6 0c0 2-1 4.5-2.8 4.5S-2.8 7-2.8 5Z" fill="currentColor"/>
      </g>;
    })}
  </svg>;
}

function ChristmasNisse({side}: {side: 'left' | 'right'}) {
  return <svg className={`christmas-nisse christmas-nisse--${side}`} viewBox="0 0 48 54" aria-hidden="true">
    <path fill="#982638" d="M4 54c0-10 7-16 20-16s20 6 20 16Z"/>
    <path fill="#fff4df" d="M9 27h30v7c0 11-8 18-15 18S9 45 9 34Z"/>
    <ellipse fill="#f0af87" cx="24" cy="28" rx="11" ry="10"/>
    <path fill="#c13c4b" d="M9 23C11 10 18 3 29 4c-2 9 2 12 8 19Z"/>
    <circle fill="#fff4df" cx="30" cy="5" r="4"/>
    <path stroke="#fff4df" strokeWidth="6" strokeLinecap="round" d="M8 24c9-2 23-2 32 0"/>
    <path fill="#fff4df" d="M24 33c-5-5-13-1-14 3 7 3 10 2 14-1 4 3 7 4 14 1-1-4-9-8-14-3Z"/>
    <circle fill="#523532" cx="19" cy="28.4" r="1.2"/><circle fill="#523532" cx="29" cy="28.4" r="1.2"/>
    <ellipse fill="#f5c2a1" cx="24" cy="32" rx="3.2" ry="2.6"/>
    <path fill="none" d="M21 40q3 3 6 0" stroke="#a75855" strokeWidth="1.35" strokeLinecap="round"/>
  </svg>;
}

export function ChristmasTrim() {
  return <div className="holiday-card-trim" aria-hidden="true"><ChristmasLights/><span>✦</span></div>;
}

export default function SeasonalTheme() {
  const [nisse, setNisse] = useState<'left' | 'right' | null>(null);
  useEffect(() => {
    let boundaryTimer: ReturnType<typeof setTimeout> | undefined;
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const clearNisse = () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      showTimer = hideTimer = undefined;
      setNisse(null);
    };
    const scheduleNisse = (first: boolean) => {
      if (showTimer || hideTimer) return;
      showTimer = setTimeout(() => {
        showTimer = undefined;
        if (document.hidden || holidayTheme() !== 'christmas') return;
        setNisse(Math.random() < .5 ? 'left' : 'right');
        hideTimer = setTimeout(() => {
          hideTimer = undefined;
          setNisse(null);
          scheduleNisse(false);
        }, 3800);
      }, (first ? 7000 : 30_000) + Math.random() * (first ? 8000 : 40_000));
    };
    const update = () => {
      clearTimeout(boundaryTimer);
      const now = Date.now();
      const holiday = holidayTheme(now);
      document.body.dataset.holiday = holiday;
      document.body.dataset.pinkRibbon = String(isPinkRibbonActive(now));
      if (holiday === 'christmas' && !document.hidden) scheduleNisse(true);
      else clearNisse();
      const next = now < PINK_RIBBON_START ? PINK_RIBBON_START : PINK_RIBBON_END;
      if (next > now && next - now < 2147483647) boundaryTimer = setTimeout(update, next - now + 50);
    };
    update();
    const timer = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      clearInterval(timer);
      clearTimeout(boundaryTimer);
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return <>
    <aside className="holiday-strip christmas-strip" aria-label="Juletema">
      <div className="christmas-snow" aria-hidden="true">{Array.from({length:14},(_,i)=><i key={i} style={{left:(5+i*7)+'%',animationDelay:(-i%5*.7)+'s',animationDuration:(5+i%4)+'s'}}/>)}</div>
      <div className="christmas-light-row" aria-hidden="true"><ChristmasLights/><ChristmasLights/><ChristmasLights/></div>
      <span className="christmas-greeting"><span aria-hidden="true">✦</span> God jul fra Foto Jakt <span aria-hidden="true">✦</span></span>
      {nisse && <ChristmasNisse side={nisse}/>}
    </aside>
    <aside className="holiday-strip new-year-strip" aria-label="Nyttårstema"><span aria-hidden="true">✧</span> Godt nytt år fra Foto Jakt <span aria-hidden="true">✧</span></aside>
  </>;
}
