// These are the four photos Andreas selected for the public front page.
export type LandingPhoto={src:string;srcSet?:string;alt:string;caption:string;position?:string};
export const landingPhotos:LandingPhoto[]=[
 {src:'/landing/strand.webp',srcSet:'/landing/strand-mobil.webp 570w, /landing/strand.webp 640w',alt:'Steinstrand under bratte fjell ved sjøen',caption:'Strand · Foto: Andreas',position:'center 59%'},
 {src:'/landing/grus.webp',alt:'Småstein på bakken ved kanten av et fortau',caption:'Grus',position:'center 54%'},
 {src:'/landing/tannborste.webp',alt:'En rød tannbørste på kanten av vasken',caption:'Tannbørste',position:'center 48%'},
 {src:'/landing/flaggstang.webp',alt:'En flaggstang mellom trær under åpen himmel',caption:'Flaggstang',position:'center 37%'},
];
