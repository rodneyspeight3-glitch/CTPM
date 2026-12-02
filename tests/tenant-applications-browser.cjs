const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');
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
  await page.locator('[data-open-tenant-application]').click();await page.locator('#my-applications-body .tenant-status-history').waitFor();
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
  assert.deepEqual(errors,[]);
  console.log('PASS: registration, private receipt connection, own-property dashboard, status progress, staff updates, requested uploads, and light/dark layouts at five widths. Preview images: '+directory);
 }finally{await browser?.close();await app.cleanup();}
})().catch(error=>{console.error(error);process.exitCode=1;});
