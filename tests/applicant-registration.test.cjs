const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createAuth}=require('../lib/auth');
const {createManagement}=require('../lib/management');
const {createOperations}=require('../lib/operations');
const {createVacancies}=require('../lib/vacancies');
const {createNotifications}=require('../lib/notifications');
const {createAccountServices}=require('../lib/account-services');
const {rentalApplication}=require('./rental-fixtures.cjs');
async function setup(t){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'ctpm-registration-invite-')),previous=process.env.PUBLIC_APP_URL;process.env.PUBLIC_APP_URL='https://ctpm.example.test';
 const auth=await createAuth(path.join(directory,'app.sqlite')),db=auth.db;createManagement(db);createOperations(db);const vacancies=createVacancies(db),sent=[],mail=createNotifications(db,{sendMail:async message=>{sent.push(message);return {id:'synthetic-registration-message'};}}),accounts=createAccountServices(db,mail);
 const password='Synthetic registration staff password 123',admin=await auth.addUser({name:'Invite Administrator',email:'admin@example.test',role:'admin',password});
 const application=()=>db.prepare('SELECT * FROM applications ORDER BY id DESC LIMIT 1').get();
 vacancies.apply(null,rentalApplication({email:'invitee@example.test',requestedAddress:'901 Invitation Lane',emailUpdates:false}));
 const input=()=>({requestId:randomUUID(),expectedEmail:application().email,expectedUpdatedAt:application().updated_at,currentPassword:password,confirmSend:true});
 t.after(()=>{db.close();fs.rmSync(directory,{recursive:true,force:true});if(previous===undefined)delete process.env.PUBLIC_APP_URL;else process.env.PUBLIC_APP_URL=previous;});
 return {auth,db,accounts,mail,sent,admin,password,application,input};
}
test('staff-requested registration invitations send individually, once per request, with no automatic account or lease changes',async t=>{
 const u=await setup(t),input=u.input(),application=u.application();
 const result=await u.accounts.inviteApplicant(u.admin,application.id,input);
 assert.equal(result.recipient,'invitee@example.test');assert.equal(result.status,'Pending');
 assert.deepEqual(await u.accounts.inviteApplicant(u.admin,application.id,input),result);
 assert.equal(u.db.prepare('SELECT COUNT(*) AS n FROM email_outbox').get().n,1);
 assert.equal(u.db.prepare("SELECT id FROM users WHERE email='invitee@example.test'").get(),undefined);
 assert.equal(u.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n,0);
 await u.mail.drain();assert.equal(u.sent.length,1);assert.equal(u.sent[0].to,'invitee@example.test');
 assert.match(u.sent[0].text,/login\?mode=signup&next=/);assert.match(u.sent[0].text,/verify your email/);assert.doesNotMatch(u.sent[0].text,/password_hash|reset=|PRIVATE/);
 const history=u.mail.history.detail(u.admin,result.emailId).message;assert.equal(history.status,'Sent');assert.equal(history.category,'Registration invitation');
 assert.match(history.preview,/Choose your own password/);assert.doesNotMatch(history.preview,/https:\/\//);
});
test('registration invitations reject a substituted recipient, stale record, wrong password, or an existing account',async t=>{
 const u=await setup(t),application=u.application();
 for(const [change,status] of [[{expectedEmail:'unrequested@example.test'},409],[{expectedUpdatedAt:'stale'},409],[{currentPassword:'wrong'},403],[{confirmSend:false},400]])await assert.rejects(u.accounts.inviteApplicant(u.admin,application.id,{...u.input(),...change}),error=>error.status===status);
 const tenant=await u.auth.addUser({name:'Tenant',email:'invitee@example.test',password:u.password,role:'tenant'});
 await assert.rejects(u.accounts.inviteApplicant(tenant,application.id,u.input()),error=>error.status===403);
 await assert.rejects(u.accounts.inviteApplicant(u.admin,application.id,u.input()),error=>error.status===409);
 assert.equal(u.db.prepare('SELECT COUNT(*) AS n FROM email_outbox').get().n,0);
});
test('queued registration invitations recheck staff access, applicant email, and account creation before sending',async t=>{
 const u=await setup(t),application=u.application();
 const queue=()=>u.accounts.inviteApplicant(u.admin,application.id,u.input());
 let result=await queue();u.db.prepare("UPDATE applications SET email='changed@example.test' WHERE id=?").run(application.id);await u.mail.drain();assert.equal(u.mail.history.detail(u.admin,result.emailId).message.status,'Cancelled');
 u.db.prepare("UPDATE applications SET email='invitee@example.test' WHERE id=?").run(application.id);
 result=await queue();u.db.prepare('UPDATE users SET active=0 WHERE id=?').run(u.admin.id);await u.mail.drain();u.db.prepare('UPDATE users SET active=1 WHERE id=?').run(u.admin.id);assert.equal(u.mail.history.detail(u.admin,result.emailId).message.status,'Cancelled');
 result=await queue();await u.auth.addUser({name:'Invitee',email:'invitee@example.test',role:'tenant',password:u.password});await u.mail.drain();assert.equal(u.mail.history.detail(u.admin,result.emailId).message.status,'Cancelled');assert.equal(u.sent.length,0);
});
