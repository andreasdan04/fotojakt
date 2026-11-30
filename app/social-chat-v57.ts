type Searchable={name?:string,username?:string}
export function matchesPerson(person:Searchable,query:string){
 const term=query.trim().toLocaleLowerCase('nb-NO').replace(/^@/,'');
 return !term||[person.name,person.username].some(value=>value?.toLocaleLowerCase('nb-NO').includes(term));
}
export function openChat(room:string){
 window.dispatchEvent(new CustomEvent('open-chat',{detail:{room}}));
}
export type RoomPreview={id:string,name:string,kind?:string,lastActivity?:number,unread:number,lastMessage?:{name:string,user:string,body:string}}
export function filterConversations(rooms:RoomPreview[],category:string,query:string){
 return rooms.filter(r=>(category==='all'||(category==='friends'?r.kind==='friend':r.kind!=='friend'))&&matchesPerson(r,query)).sort((a,b)=>(b.lastActivity||0)-(a.lastActivity||0)||a.name.localeCompare(b.name,'nb-NO')||a.id.localeCompare(b.id));
}
