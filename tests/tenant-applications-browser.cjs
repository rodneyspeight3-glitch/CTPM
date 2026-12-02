const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');
const {DatabaseSync}=require('node:sqlite');
const path=require('node:path');
const {fixture}=require('./fixture.cjs');
const {rentalApplication,pdf}=require('./rental-fixtures.cjs');
const inventory=require('./listing-fixtures.cjs');
const contrast=require('./contrast-audit.cjs');
(async()=>{
 const app=await fixture({EMAIL_DELIVERY_DISABLED:'true',SMTP_ENABLED:'false'});let browser;
 const directory=process.env.CTPM_PREVIEW_DIR||'/tmp/ctpm-tenant-preview';mkdirSync(directory,{recursive:true});
 const post=async(url,data,cookie='')=>{const r=await fetch(app.base+url,{method:'POST',headers:{Origin:app.base,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});assert.ok(r.ok,url+': '+await r.clone().text());return r;};
 try{
  const auth=await post('/api/login',app.credentials),admin=auth.headers.get('set-cookie').split(';')[0];
  const {property}=await (await post('/api/properties',{...inventory[0],name:'The Harbor House',address:'18 Harbor Row, Unit 204',area:'Marina District',beds:2,baths:2,price:2450},admin)).json();
  await post('/api/properties',{...inventory[1],name:'Unrelated Property'},admin);
  const receipt=await (await post('/api/vacancies/'+property.id+'/applications',rentalApplication({name:'Taylor Morgan',email:'taylor@example.test',moveIn:new Date(Date.now()+30*86400000).toISOString().slice(0,10)}))).json();
  await post('/api/vacancies/'+property.id+'/applications',rentalApplication({name:'Another Applicant',email:'another@example.test'}));
  const signup=await post('/api/signup',{name:'Taylor Morgan',email:'taylor@example.test',password:app.credentials.password,confirmation:app.credentials.password,consent:true});
  const cookie=signup.headers.get('set-cookie').split(';')[0];
  const list=await (await fetch(app.base+'/api/applications',{headers:{Cookie:admin}})).json(),application=list.applications.find(a=>a.reference===receipt.reference);
  await post('/api/applications/'+application.id+'/status',{status:'Reviewing',note:'PRIVATE INTERNAL STAFF NOTE'},admin);
  await post('/api/applications/'+application.id+'/document-requests',{kind:'income',message:'Please upload your two most recent pay stubs so we can continue your review.',dueOn:''},admin);
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1440,height:1100},timezoneId:'America/Los_Angeles'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name:'ctpm_session',value:cookie.split('=')[1],url:app.base}]);
  await page.goto(app.base+'/dashboard');await page.getByRole('heading',{name:'Let’s bring your application home.'}).waitFor();
  assert.equal(await page.locator('#tenant-application-panel [data-tenant-application]').count(),0);
  await page.locator('[data-page="my-applications"]').click();
  await page.locator('#claim-application [name=receipt]').fill(app.base+receipt.trackingUrl);await page.locator('#claim-application button[type=submit]').click();
  await page.locator('#my-applications-body .tenant-application-card').waitFor();
  assert.equal(await page.locator('#my-applications-body .tenant-application-card').count(),1);
  await page.locator('[data-page=overview]').click();await page.locator('#tenant-application-panel .tenant-application-card').waitFor();
  await page.evaluate(()=>PortalAppearance.update({theme:'light',motion:'reduced'}));await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('#overview>.hero').isVisible(),false);
  assert.equal(await page.locator('#dashboard-available').isVisible(),false);
  assert.equal(await page.locator('#tenant-application-panel [aria-current=step]').innerText(),'2\nReviewing\nCurrent stage');
  assert.doesNotMatch(await page.locator('#overview').innerText(),/Another Applicant|Unrelated Property|PRIVATE INTERNAL/);
  const scoped=await page.evaluate(async()=>fetch('/api/properties').then(r=>r.json()));assert.deepEqual(scoped.properties.map(p=>p.id),[property.id]);
  await page.waitForFunction(()=>getComputedStyle(document.getElementById('toast')).display==='none');
  await page.screenshot({path:path.join(directory,'tenant-dashboard-desktop.png'),animations:'disabled'});
  await page.locator('#tenant-application-panel [data-view-submitted-application]').click();
  await page.getByRole('heading',{name:'Submitted rental application.'}).waitFor();
  assert.match(await page.locator('.tenant-submitted-copy').innerText(),/Taylor Morgan/);
  assert.match(await page.locator('.tenant-submitted-copy').innerText(),/Example Employer/);
  assert.match(await page.locator('.tenant-submitted-copy').innerText(),/\$4,500\.25/);
  assert.equal(await page.locator('#modal-content input,#modal-content select,#modal-content textarea,[data-review-application]:visible').count(),0,'Submitted answers are read-only');
  assert.doesNotMatch(await page.locator('.tenant-submitted-copy').innerText(),/PRIVATE INTERNAL|Another Applicant/);
  await page.screenshot({path:path.join(directory,'tenant-submitted-application-desktop.png'),animations:'disabled'});
  for(const width of [1440,900,390,320])for(const theme of ['light','dark']){
   await page.setViewportSize({width,height:1000});await page.evaluate(theme=>PortalAppearance.update({theme}),theme);
   assert.equal(await page.locator('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth),true,'Submitted form fits '+width);
   assert.equal(await page.evaluate(()=>{const close=document.getElementById('close-modal').getBoundingClientRect(),label=document.querySelector('.tenant-submitted-copy>.eyebrow'),range=document.createRange();range.selectNodeContents(label);return [...range.getClientRects()].every(rect=>rect.right<=close.left||rect.left>=close.right||rect.bottom<=close.top||rect.top>=close.bottom);}),true,'The complete reference stays clear of Close');
   assert.deepEqual((await page.evaluate(contrast)).filter(issue=>!issue.photo),[],'Submitted form is readable at '+width+' / '+theme);
  }
  await page.setViewportSize({width:390,height:1000});await page.evaluate(()=>PortalAppearance.update({theme:'light'}));
  await page.screenshot({path:path.join(directory,'tenant-submitted-application-mobile.png'),animations:'disabled'});
  await page.getByRole('button',{name:'Done',exact:false}).click();await page.locator('#modal').waitFor({state:'hidden'});
  await page.locator('[data-open-tenant-application]').click();await page.locator('#my-applications-body .tenant-status-history').waitFor();
  await page.locator('#my-applications-body [data-view-submitted-application]').click();await page.getByRole('heading',{name:'Submitted rental application.'}).waitFor();await page.locator('#close-modal').click();
  await page.locator('.tenant-status-history summary').click();await page.screenshot({path:path.join(directory,'tenant-application-details.png'),fullPage:true,animations:'disabled'});
  for(const width of [320,390,768,900,1440]){
   await page.setViewportSize({width,height:1000});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No horizontal overflow at '+width);
   assert.equal(await page.locator('#my-applications-body .tenant-progress li').count(),4);
   assert.equal(await page.locator('#my-applications-body .application-decision-step strong').innerText(),'Decision');
   assert.equal(await page.locator('#my-applications-body .application-decision-status').innerText(),'Pending');
   for(const theme of ['light','dark']){
    await page.evaluate(theme=>PortalAppearance.update({theme}),theme);
    assert.deepEqual((await page.evaluate(contrast)).filter(issue=>!issue.photo),[],'Readable populated application at '+width+' / '+theme);
   }
  }
  await page.evaluate(()=>PortalAppearance.update({theme:'light'}));
  await page.setViewportSize({width:390,height:1000});await page.screenshot({path:path.join(directory,'tenant-application-mobile.png'),fullPage:true,animations:'disabled'});
  await page.evaluate(()=>PortalAppearance.update({theme:'dark'}));await page.screenshot({path:path.join(directory,'tenant-application-night.png'),fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Upload requested document'}).click();await page.locator('#service-form [name=file]').setInputFiles({name:'updated-income.pdf',mimeType:'application/pdf',buffer:pdf});await page.locator('#service-form [type=submit]').click();await page.locator('.document-request strong').filter({hasText:'Fulfilled'}).waitFor();
  await post('/api/applications/'+application.id+'/status',{status:'Contacted',note:'PRIVATE FOLLOW-UP NOTE'},admin);
  await page.locator('#my-applications-body [data-refresh-tenant-applications]').click();await page.locator('#my-applications-body .tenant-current-status').filter({hasText:'Contacted'}).waitFor();
  assert.doesNotMatch(await page.locator('#my-applications-body').innerText(),/PRIVATE|Another Applicant/);
  const staff=await browser.newPage();staff.on('pageerror',e=>errors.push(e.message));
  await staff.context().addCookies([{name:'ctpm_session',value:admin.split('=')[1],url:app.base}]);
  await staff.goto(app.base+'/dashboard#applications');await staff.locator('[data-review-application="'+application.id+'"]:not([data-application-decision])').click();
  await staff.locator('[data-invite-applicant-registration="'+application.id+'"]').click();
  await staff.locator('#service-form [name=currentPassword]').fill(app.credentials.password);await staff.locator('#service-form [name=confirmSend]').check();
  await staff.locator('#service-form [type=submit]').click();await staff.locator('#service-form-error').filter({hasText:'An account already exists'}).waitFor();
  const history=await (await fetch(app.base+'/api/email-history?kind=applicant-registration',{headers:{Cookie:admin}})).json();assert.equal(history.total,0,'Browser tests never send live email');
  const db=new DatabaseSync(app.databasePath),original=JSON.parse(db.prepare('SELECT details FROM applications WHERE id=?').get(application.id).details);
  db.prepare('UPDATE applications SET details=? WHERE id=?').run(JSON.stringify({...original,currentAddress:'100 Test Avenue <img src=x onerror="window.applicationInjected=true">'}),application.id);
  await page.locator('#my-applications-body [data-view-submitted-application]').click();await page.getByRole('heading',{name:'Submitted rental application.'}).waitFor();
  assert.equal(await page.locator('.tenant-submitted-copy img,.tenant-submitted-copy script').count(),0);assert.match(await page.locator('.tenant-submitted-copy').innerText(),/<img src=x/);assert.equal(await page.evaluate(()=>window.applicationInjected),undefined);await page.locator('#close-modal').click();
  db.prepare('UPDATE applications SET form_version=1,details=? WHERE id=?').run('{}',application.id);db.close();
  await page.locator('#my-applications-body [data-view-submitted-application]').click();await page.getByText('This earlier form did not record all of the fields used in the current application.').waitFor();assert.doesNotMatch(await page.locator('.tenant-submitted-copy').innerText(),/NaN|undefined|\$0/);await page.locator('#close-modal').click();
  assert.deepEqual(errors,[]);
  console.log('PASS: registration, receipt ownership, private submitted answers from both dashboard views, read-only and escaped legacy forms, status progress, requested uploads, and day/night layouts and contrast. Preview images: '+directory);
 }finally{await browser?.close();await app.cleanup();}
})().catch(error=>{console.error(error);process.exitCode=1;});
