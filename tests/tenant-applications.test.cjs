const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const {fixture}=require('./fixture.cjs');
const {rentalApplication}=require('./rental-fixtures.cjs');
const inventory=require('./listing-fixtures.cjs');

test('registration connects only proven applications and their properties, with a public status history and private staff records',async()=>{
 const app=await fixture();
 const call=(path,cookie,method='GET',data)=>fetch(app.base+path,{method,headers:{Cookie:cookie||'',Origin:app.base,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
 const post=(path,cookie,data)=>call(path,cookie,'POST',data);
 const get=async(path,cookie)=>{const response=await call(path,cookie);assert.equal(response.status,200,path);return response.json();};
 const login=async data=>{const r=await post('/api/login',null,data);assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];};
 try{
  const admin=await login(app.credentials),homes=[];
  for(const [i,property] of inventory.slice(0,2).entries())homes.push((await (await post('/api/properties',admin,{...property,name:'Private home '+i})).json()).property);
  const receipt=await (await post('/api/vacancies/'+homes[0].id+'/applications',null,rentalApplication({name:'Matching Name',email:'resident@example.test'}))).json();
  await post('/api/vacancies/'+homes[0].id+'/applications',null,rentalApplication({name:'Matching Name',email:'another@example.test',message:'OTHER APPLICANT SECRET'}));
  await post('/api/vacancies/'+homes[1].id+'/applications',null,rentalApplication({name:'Matching Name',email:'another@example.test'}));
  const addressReceipt=await (await post('/api/open-applications',null,rentalApplication({name:'Matching Name',email:'resident@example.test',requestedAddress:'901 Private Address Road'}))).json();
  const register=async email=>{const r=await post('/api/signup',null,{name:'Matching Name',email,password:app.credentials.password,confirmation:app.credentials.password,consent:true});assert.equal(r.status,201);return {user:(await r.json()).user,cookie:r.headers.get('set-cookie').split(';')[0]};};
  const own=await register('resident@example.test'),other=await register('another@example.test');
  assert.equal((await get('/api/my-applications',own.cookie)).applications.length,0,'An unverified typed email grants no access');
  assert.equal((await get('/api/properties',own.cookie)).properties.length,0);
  assert.equal((await post('/api/application-receipts/claim',other.cookie,{token:receipt.trackingUrl.split('=')[1]})).status,400);
  assert.equal((await post('/api/application-receipts/claim',own.cookie,{token:receipt.trackingUrl.split('=')[1]})).status,200);
  assert.equal((await get('/api/my-applications',own.cookie)).applications.length,1);
  assert.deepEqual((await get('/api/properties',own.cookie)).properties.map(p=>p.id),[homes[0].id]);
  const db=new DatabaseSync(app.databasePath);db.prepare('UPDATE users SET email_verified_at=? WHERE id=?').run(new Date().toISOString(),own.user.id);db.close();
  let applications=(await get('/api/my-applications',own.cookie)).applications;
  assert.equal(applications.length,2,'Confirmed email reconnects applications submitted before registration');
  assert.ok(applications.some(a=>a.requested_address==='901 Private Address Road'&&a.property_id===null));
  const application=applications.find(a=>a.reference===receipt.reference);
  for(const status of ['Reviewing','Contacted'])assert.equal((await post('/api/applications/'+application.id+'/status',admin,{status,note:'PRIVATE STAFF DECISION DETAILS'})).status,200);
  const requested=await post('/api/applications/'+application.id+'/document-requests',admin,{kind:'income',message:'Please upload an updated income document.',dueOn:''});assert.equal(requested.status,201);const documentRequest=(await requested.json()).id;
  applications=(await get('/api/my-applications',own.cookie)).applications;
  const tracked=applications.find(a=>a.id===application.id);
  assert.deepEqual(tracked.progress.map(p=>p.status),['Submitted','Reviewing','Contacted']);
  assert.ok(tracked.progress.every(p=>Object.keys(p).sort().join(',')==='created_at,status'));
  assert.equal(tracked.documentRequests[0].id,documentRequest);
  assert.doesNotMatch(JSON.stringify(applications),/PRIVATE STAFF|OTHER APPLICANT|password_hash|monthlyIncome|updated_by|staff_note/);
  assert.equal((await get('/api/my-applications',other.cookie)).applications.length,0,'An identical name or shared property does not grant access');
  assert.equal((await post('/api/applications/'+application.id+'/withdraw',other.cookie,{reason:'Not my application'})).status,404);
  assert.equal((await post('/api/document-requests/'+documentRequest+'/upload',other.cookie,{})).status,404);
  assert.equal((await call('/api/applications/'+application.id,own.cookie)).status,403);
  assert.equal((await call('/api/my-applications',admin)).status,403);
  assert.equal((await call('/api/my-applications')).status,401);
  assert.equal((await post('/api/properties/'+homes[0].id+'/availability',admin,{available:false})).status,200);
  assert.equal((await call('/api/properties/'+homes[0].id+'/media',own.cookie)).status,200,'Own application retains access when public listing is unavailable');
  assert.equal((await call('/api/properties/'+homes[0].id+'/media',other.cookie)).status,404);
  assert.equal((await get('/api/properties',admin)).properties.length,2);
  assert.equal((await get('/api/vacancies')).properties.length,1,'The public vacancy catalogue remains public');
  const ownRow=(await get('/api/admin/users',admin)).users.find(u=>u.id===own.user.id);
  assert.equal((await post('/api/admin/users/'+own.user.id,admin,{...ownRow,email:'changed@example.test',active:true})).status,200);
  const changedCookie=await login({email:'changed@example.test',password:app.credentials.password});
  assert.equal((await get('/api/my-applications',changedCookie)).applications.length,1,'Changing email drops unclaimed email matches and retains only proven receipt claims');
  assert.ok(addressReceipt.reference);
 }finally{await app.cleanup();}
});

test('registration-invite API requires staff, a confirmed recipient and current password; disconnected email never queues',async()=>{
 const app=await fixture({SMTP_ENABLED:'false'});
 const post=async(path,data,cookie)=>fetch(app.base+path,{method:'POST',headers:{Origin:app.base,'Content-Type':'application/json',Cookie:cookie||''},body:JSON.stringify(data)});
 try{
  let r=await post('/api/login',app.credentials);const cookie=r.headers.get('set-cookie').split(';')[0];
  await post('/api/open-applications',rentalApplication({email:'invited@example.test',requestedAddress:'902 Invitation Way'}));
  const list=await (await fetch(app.base+'/api/applications',{headers:{Cookie:cookie}})).json(),application=list.applications[0];
  const input={requestId:randomUUID(),currentPassword:app.credentials.password,confirmSend:true,expectedEmail:application.email,expectedUpdatedAt:application.updated_at};
  const path='/api/applications/'+application.id+'/registration-invite';
  assert.equal((await post(path,input)).status,401);
  assert.equal((await post(path,{...input,currentPassword:'incorrect'},cookie)).status,403);
  assert.equal((await post(path,{...input,confirmSend:false},cookie)).status,400);
  assert.equal((await post(path,{...input,expectedEmail:'unrequested@example.test'},cookie)).status,409);
  assert.equal((await post(path,input,cookie)).status,503);
  const history=await (await fetch(app.base+'/api/email-history?kind=applicant-registration',{headers:{Cookie:cookie}})).json();assert.equal(history.total,0);
 }finally{await app.cleanup();}
});
