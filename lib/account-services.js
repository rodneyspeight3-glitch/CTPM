const {randomBytes}=require('node:crypto');
const {passwordHash,verifyPassword}=require('./auth');
const {migrate,digest,stamp,rateLimit,publicOrigin,transaction,fail,staff,id}=require('./service-utils');
function createAccountServices(db,mail){
 migrate(db,'users','identity_confirmed_at','TEXT');migrate(db,'users','identity_confirmed_by','INTEGER REFERENCES users(id)');
 migrate(db,'users','email_verified_at','TEXT');migrate(db,'users','email_notifications','INTEGER NOT NULL DEFAULT 0');
 db.exec(`CREATE TABLE IF NOT EXISTS account_tokens(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),email TEXT NOT NULL,password_fingerprint TEXT NOT NULL,purpose TEXT NOT NULL,expires_at INTEGER NOT NULL,created_at TEXT NOT NULL);`);
 function issue(user,purpose){const token=randomBytes(32).toString('hex');transaction(db,()=>{db.prepare("UPDATE email_outbox SET status='Cancelled',body='' WHERE user_id=? AND kind=? AND status='Pending'").run(user.id,purpose==='reset'?'recovery':'verification');db.prepare('DELETE FROM account_tokens WHERE user_id=? AND purpose=?').run(user.id,purpose);db.prepare('INSERT INTO account_tokens VALUES(?,?,?,?,?,?,?)').run(digest(token),user.id,user.email,digest(user.password_hash),purpose,Date.now()+(purpose==='reset'?1800000:86400000),stamp());});return token;}
 function valid(token,purpose){if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))fail('This link is invalid or expired. Request a new one.',400);const row=db.prepare('SELECT t.*,u.password_hash,u.active,u.email AS current_email FROM account_tokens t JOIN users u ON u.id=t.user_id WHERE token_hash=? AND purpose=? AND expires_at>?').get(digest(token),purpose,Date.now());if(!row?.active||row.email!==row.current_email||row.password_fingerprint!==digest(row.password_hash))fail('This link is invalid or expired. Request a new one.',400);return row;}
 return {
  welcome(user){mail.notify(user.id,{kind:'account',title:'Welcome to Come Together',body:'Your account is ready. Apply for a home or connect with your management team. Creating an account does not reserve a property or create a lease.',link:'/dashboard',key:'signup-welcome:'+user.id});},
  status(){return {emailEnabled:mail.configured(),freeMode:process.env.ALLOW_PAID_INTEGRATIONS!=='true'};},
  async inviteApplicant(user,value,input){
   staff(user);
   const actor=db.prepare("SELECT * FROM users WHERE id=? AND active=1 AND role IN ('admin','agent')").get(user.id);
   if(!actor)fail('Staff access changed. Sign in again.',403);
   rateLimit(db,'registration-invite-password',actor.id,12,3600000);
   if(typeof input.currentPassword!=='string'||input.currentPassword.length>128||!await verifyPassword(input.currentPassword,actor.password_hash))fail('Confirm your current account password.',403);
   if(input.confirmSend!==true)fail('Confirm the recipient and registration invitation.');
   if(typeof input.requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(input.requestId))fail('Use a valid invitation reference.');
   const application=db.prepare('SELECT id,name,email,reference,status,updated_at FROM applications WHERE id=?').get(id(value));
   if(!application)fail('Application not found.',404);
   if(input.expectedEmail!==application.email||input.expectedUpdatedAt!==application.updated_at)fail('The application changed. Review the recipient again.',409);
   if(!['Submitted','Reviewing','Contacted','Approved'].includes(application.status))fail('Use an open or approved application.',409);
   if(db.prepare('SELECT id FROM users WHERE email=?').get(application.email))fail('An account already exists for this email. Use account recovery or contact the applicant.',409);
   if(db.prepare("SELECT password_hash FROM users WHERE id=? AND active=1 AND role IN ('admin','agent')").get(actor.id)?.password_hash!==actor.password_hash)fail('Your account changed. Sign in again.',403);
   const key='applicant-registration:'+actor.id+':'+application.id+':'+input.requestId,existing=db.prepare('SELECT id,recipient,status FROM email_outbox WHERE event_key=?').get(key);
   if(existing){if(existing.recipient!==application.email)fail('The invitation recipient changed.',409);return {emailId:existing.id,recipient:existing.recipient,status:existing.status};}
   const capability=mail.emailCapability();if(!capability.available)fail(capability.message,503);
   rateLimit(db,'registration-invite-application',application.id,3,3600000);
   const registrationUrl=publicOrigin()+'/login?mode=signup&next='+encodeURIComponent('/dashboard#my-applications');
   mail.enqueue({to:application.email,subject:'Create your tenant account | Come Together',body:'Hello '+application.name+',\n\nPlease create your Come Together Property Management tenant account using the same email address you used for your rental application:\n\n'+registrationUrl+'\n\nUse this email: '+application.email+'\nApplication reference: '+application.reference+'\n\nChoose your own password, then verify your email using the message sent after registration. Once your email or identity is confirmed, your dashboard shows only your own applications, their progress, and the properties connected to them. You can also connect your application using the private receipt saved when you applied.\n\nCreating an account does not approve an application, reserve a home, or activate a lease. Your private lease invitation can still be opened without a tenant account.\n\nIf you need help, please contact management through '+publicOrigin()+'/ rather than replying to this automated email.\n\nCome Together Property Management',kind:'applicant-registration',applicationId:application.id,key,expiresAt:Date.now()+86400000,statusSnapshot:JSON.stringify({version:1,actorId:actor.id})});
   const queued=db.prepare('SELECT id,recipient,status FROM email_outbox WHERE event_key=?').get(key);
   return {emailId:queued.id,recipient:queued.recipient,status:queued.status};
  },
  requestVerification(user,req,{welcome=false}={}){
   if(!mail.configured())fail('Email delivery has not been connected. Contact management for account help.',503);
   rateLimit(db,'verify-user',user.id,3,3600000);rateLimit(db,'verify-ip',req.socket.remoteAddress,60,3600000);
   const row=db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(user.id);if(row.email_verified_at)return {message:'Your email is already verified.'};
   const token=issue(row,'verify');mail.enqueue({userId:row.id,to:row.email,subject:welcome?'Welcome to Come Together Property Management':'Verify your Come Together email',body:(welcome?'Welcome to Come Together! Your tenant account is ready. Sign in to find your applications, messages, and resident services. Creating an account does not approve an application or create a lease.\n\n'+publicOrigin()+'/dashboard\n\n':'')+'Confirm your email to securely access application tracking and lease signing. This link expires in 24 hours.\n\n'+publicOrigin()+'/account-access#verify='+token+'\n\nOnly confirm if you created this account or requested verification. If this was not you, ignore this email and do not use the verification link.',kind:'verification',key:'verify:'+digest(token),expiresAt:Date.now()+86400000});return {message:'A verification link has been queued for your email.'};
  },
  verify(input){const row=valid(input.token,'verify');transaction(db,()=>{db.prepare('UPDATE users SET email_verified_at=? WHERE id=?').run(stamp(),row.user_id);db.prepare('DELETE FROM account_tokens WHERE user_id=? AND purpose=?').run(row.user_id,'verify');});return {message:'Email verified. Sign in or return to My account.'};},
  forgot(input,req){
   const email=typeof input.email==='string'?input.email.trim().toLowerCase():'';
   if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254)fail('Enter a valid email address.');
   rateLimit(db,'recover-ip',req.socket.remoteAddress,60,3600000);rateLimit(db,'recover-email',email,3,3600000);
   const row=db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(email);
   if(row&&mail.configured()){const token=issue(row,'reset');mail.enqueue({userId:row.id,to:row.email,subject:'Reset your Come Together password',body:'Use this link to choose a new password. It expires in 30 minutes. If you did not request it, you can ignore this email.\n\n'+publicOrigin()+'/account-access#reset='+token,kind:'recovery',key:'reset:'+digest(token),expiresAt:Date.now()+1800000});}
   return {message:mail.configured()?'If an active account matches, a reset link has been queued.':'Email delivery is not connected yet. Please contact management for password recovery.'};
  },
  async reset(input){const row=valid(input.token,'reset');if(typeof input.password!=='string'||input.password.length<16||input.password.length>128||input.password!==input.confirmation)fail('Use matching passwords of 16–128 characters.');const hash=await passwordHash(input.password);transaction(db,()=>{valid(input.token,'reset');db.prepare('UPDATE users SET password_hash=?,email_verified_at=COALESCE(email_verified_at,?) WHERE id=?').run(hash,stamp(),row.user_id);db.prepare('DELETE FROM account_tokens WHERE user_id=?').run(row.user_id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(row.user_id);db.prepare('DELETE FROM login_attempts WHERE key=?').run(digest('email:'+row.email));});return {message:'Password updated. Sign in with your new password.'};},
  preferences(user,input){if(typeof input.emailNotifications!=='boolean')fail('Choose an email notification preference.');db.prepare('UPDATE users SET email_notifications=? WHERE id=?').run(input.emailNotifications?1:0,user.id);return {ok:true};}
 };
}
module.exports={createAccountServices};
