// Property access follows an existing lease or a proven application, never a name match.
function tenantPropertyIds(db,user){
 if(user?.role!=='tenant')return [];
 const actor=db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
 if(!actor||actor.role!=='tenant'||actor.active===0)return [];
 const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row=>row.name)),ids=new Set();
 if(tables.has('leases'))for(const row of db.prepare("SELECT property_id FROM leases WHERE tenant_id=? AND status='Active'").all(actor.id))ids.add(row.property_id);
 if(tables.has('applications')){
  const clauses=[],params=[];
  if(tables.has('application_claims')){clauses.push('id IN (SELECT application_id FROM application_claims WHERE user_id=?)');params.push(actor.id);}
  if(actor.email_verified_at||actor.identity_confirmed_at){clauses.push('email=? COLLATE NOCASE');params.push(actor.email);}
  if(clauses.length)for(const row of db.prepare('SELECT DISTINCT property_id FROM applications WHERE property_id IS NOT NULL AND ('+clauses.join(' OR ')+')').all(...params))ids.add(row.property_id);
 }
 return [...ids];
}
module.exports={tenantPropertyIds};
