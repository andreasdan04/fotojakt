// One scoped read, including groups with no currently approved participant.
// The viewer join is the authorization boundary; it must not be broadened.
export const huntGroupsQuery = `
 SELECT g.id,g.name,m.id AS member
 FROM group_members AS viewer
 JOIN groups AS g ON g.id=viewer.group_id
 LEFT JOIN group_members AS participant ON participant.group_id=g.id
 LEFT JOIN members AS m ON m.id=participant.user AND m.status='approved'
 WHERE viewer.user=?
 ORDER BY g.name,g.id
`;

export function shapeHuntGroups(rows:{id:string,name:string,member:string|null}[]){
 const groups=new Map<string,{id:string,name:string,members:string[]}>();
 for(const {id,name,member} of rows){
  let group=groups.get(id);
  if(!group){group={id,name,members:[]};groups.set(id,group)}
  if(member!==null)group.members.push(member);
 }
 return [...groups.values()];
}

export function indexByChallenge<T extends {challenge:string}>(rows:T[]){
 const index=new Map<string,T[]>();
 for(const row of rows){
  const bucket=index.get(row.challenge);
  if(bucket)bucket.push(row);else index.set(row.challenge,[row]);
 }
 return index;
}
