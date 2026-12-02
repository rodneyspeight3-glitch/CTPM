(() => {
 let inFlight,loaded=false,lastData='';
 const steps=['Submitted','Reviewing','Contacted'];
 const dateOnly=value=>window.portalFormatDate?window.portalFormatDate(value,{dateOnly:true}):new Intl.DateTimeFormat(undefined,{dateStyle:'medium'}).format(new Date(value));
 const homeIcon='<svg viewBox="0 0 72 72" fill="none" aria-hidden="true"><path d="m12 33 24-19 24 19v27H12V33Z" stroke="currentColor" stroke-width="1.6"/><path d="M28 60V39h16v21M17 26V16h9M18 47h7M47 47h7" stroke="currentColor" stroke-width="1.6"/><circle cx="36" cy="29" r="3" stroke="currentColor" stroke-width="1.6"/></svg>';
 const openRequests=a=>a.documentRequests.filter(r=>r.status==='Open');
 const complete=()=>currentUser.emailVerified||currentUser.identityConfirmed;

 function progress(a){
  const visited=new Set((a.progress||[]).map(event=>event.status));visited.add('Submitted');
  return `<ol class="applicant-steps tenant-progress" aria-label="Application progress">${steps.map((step,i)=>`<li${a.status===step?' class="active" aria-current="step"':visited.has(step)?' class="completed"':''}><span class="tenant-step-mark" aria-hidden="true">${visited.has(step)&&a.status!==step?'✓':i+1}</span><span>${step}</span>${a.status===step?'<small>Current stage</small>':''}</li>`).join('')}<li class="application-decision-step${ApplicationStates.isOpen(a.status)?'':' active'}"${ApplicationStates.isOpen(a.status)?'':' aria-current="step"'}><span class="tenant-step-mark" aria-hidden="true">4</span><strong>Decision</strong><small class="service-badge application-decision-status" data-application-state="${escapeHTML(a.status)}">${ApplicationStates.isOpen(a.status)?'Pending':escapeHTML(a.status)}</small></li></ol>`;
 }

 function nextStep(a){
  if(openRequests(a).length)return ['Your next step','Management requested a document. Open your application below to see what is needed.'];
  if(a.status==='Approved')return ['Ready for the next chapter','Check your email for any private lease invitation from management. Approval does not reserve a home or activate a lease.'];
  if(ApplicationStates.isOpen(a.status))return ['You’re up to date','Your application is with management. New status updates and document requests will appear here.'];
  return ['Review complete','Read the recorded outcome below. Contact management if you have questions.'];
 }

 function applicationCard(a,{summary=false}={}){
  const property=(serviceState.tenantProperties||[]).find(p=>p.id===a.property_id),requests=openRequests(a),[nextTitle,nextDescription]=nextStep(a);
  const picture=property?.photoUpdated?`<img src="/property-photos/${property.id}?v=${encodeURIComponent(property.photoUpdated)}" alt="${escapeHTML(property.name)}" loading="lazy">`:homeIcon;
  const events=(a.progress||[]).filter((event,i,all)=>!i||event.status!==all[i-1].status);
  return `<article class="request-row tenant-application-card" id="tenant-application-${summary?'overview-':''}${a.id}" data-tenant-application="${a.id}">
   <span class="service-badge tenant-current-status" data-application-state="${escapeHTML(a.status)}">${escapeHTML(a.status)}</span>
   <div class="tenant-application-title"><div class="tenant-home-art${property?.photoUpdated?' has-photo':''}">${picture}</div><div><p class="eyebrow">${escapeHTML(a.reference)}</p><h2>${escapeHTML(a.property_name)}</h2><p class="tenant-property-address">${escapeHTML(a.requested_address)}</p>${property?`<p class="tenant-property-facts">${property.beds===0?'Studio':property.beds+' beds'} <span>·</span> ${property.baths} baths <span>·</span> ${money(property.price)} / month</p>`:''}</div></div>
   ${progress(a)}
   <div class="tenant-next-step${requests.length?' needs-action':''}"><span aria-hidden="true">${requests.length?'↗':'✦'}</span><div><strong>${nextTitle}</strong><p>${nextDescription}</p></div>${summary?`<button class="text-link" data-open-tenant-application="${a.id}">View progress →</button>`:''}</div>
   <div class="tenant-application-meta"><span>Submitted ${escapeHTML(dateOnly(a.created_at))}</span><span>Preferred move-in ${escapeHTML(dateOnly(a.move_in+'T12:00:00'))}</span><span>Updated ${escapeHTML(serviceDate(a.updated_at))}</span></div>
   <div class="tenant-application-actions"><button class="button green" data-view-submitted-application="${a.id}">View submitted application →</button></div>
   ${summary?'':`<p class="application-status-description">${escapeHTML(ApplicationStates.description(a.status))}</p>${a.documentRequests.map(r=>`<section class="document-request"><strong>${escapeHTML(applicationDocumentLabels[r.kind])} · ${escapeHTML(r.status)}</strong><p>${escapeHTML(r.message)}</p>${r.due_on?`<p>Requested by ${escapeHTML(dateOnly(r.due_on+'T12:00:00'))}</p>`:''}${r.status==='Open'?`<button class="button green" data-fulfill-document="${r.id}">Upload requested document →</button>`:''}</section>`).join('')}
   <details class="tenant-status-history"><summary>Status history</summary><ol>${events.map(event=>`<li><strong>${escapeHTML(event.status)}</strong><time datetime="${escapeHTML(event.created_at)}">${escapeHTML(serviceDate(event.created_at))}</time></li>`).join('')||'<li>Your current status is shown above.</li>'}</ol></details>
   ${ApplicationStates.isOpen(a.status)?`<button class="text-link danger-link" data-withdraw-application="${a.id}">Withdraw application</button>`:''}`}
  </article>`;
 }

 function emptyApplications(){
  return `<div class="tenant-application-empty"><div class="tenant-home-art">${homeIcon}</div><div><h3>Let’s bring your application home.</h3><p>${complete()?'Applications submitted with your confirmed account email appear here automatically. You can also connect one using its private receipt link.':'Use the email address on your application. Verify that email in My account, ask management to confirm your identity, or connect your private receipt below.'}</p><button class="button green" data-service-go="${complete()?'my-applications':'account'}">${complete()?'Connect an application':'Open My account'} →</button></div></div>`;
 }

 function renderApplications(){
  const applications=serviceState.tenantApplications||[],pending=applications.filter(a=>ApplicationStates.isOpen(a.status)).length,actionCount=applications.reduce((sum,a)=>sum+openRequests(a).length,0);
  const panel=$('#tenant-application-panel'),root=$('#my-applications-body');
  const heading=$('#my-applications .page-heading');
  if(heading){heading.querySelector('.eyebrow').textContent='YOUR PRIVATE APPLICATION SPACE';heading.querySelector('h1').textContent='Your next chapter, in view.';const description=heading.querySelector('p:not(.eyebrow)');if(description)description.textContent='Your applications, your progress, and a clear next step.';}
  const privacy=`<span class="tenant-privacy"><span aria-hidden="true">⌑</span> Only your applications and related properties</span>`;
  if(panel){
   panel.hidden=false;
   panel.innerHTML=`<header class="tenant-application-heading"><div><p class="eyebrow">A LITTLE CLOSER TO HOME</p><h2 id="tenant-applications-heading">Your application journey.</h2><p>Everything you’ve submitted. Every next step.</p></div><button class="text-link" data-refresh-tenant-applications>Refresh progress ↻</button></header><div class="tenant-application-summary"><div><strong>${applications.length}</strong><span>Your applications</span></div><div><strong>${pending}</strong><span>In progress</span></div><div><strong>${actionCount}</strong><span>Documents requested</span></div><div class="tenant-summary-private">${privacy}</div></div><p class="tenant-refresh-status" role="status" aria-live="polite"></p>${applications.length?applications.slice(0,2).map(a=>applicationCard(a,{summary:true})).join(''):emptyApplications()}${applications.length?'<button class="text-link tenant-all-applications" data-service-go="my-applications">Open all application details →</button>':''}`;
  }
  if(root){
   root.innerHTML=`<div class="tenant-application-toolbar">${privacy}<button class="text-link" data-refresh-tenant-applications>Refresh progress ↻</button></div><p class="tenant-refresh-status" role="status" aria-live="polite"></p>${applications.length?applications.map(a=>applicationCard(a)).join(''):emptyApplications()}<details class="tenant-connect-receipt"${applications.length?'':' open'}><summary>Connect an existing application</summary>${receiptClaimMarkup()}</details>`;
  }
 }

 window.tenantApplicationError=error=>{
  const panel=$('#tenant-application-panel');if(!panel||currentUser?.role!=='tenant')return;
  if(!loaded)panel.innerHTML='<h2 id="tenant-applications-heading">Your application journey.</h2><p class="tenant-load-error" role="alert"></p><button class="text-link" data-refresh-tenant-applications>Try again →</button>';
  const status=panel.querySelector('.tenant-load-error,.tenant-refresh-status');if(status)status.textContent=loaded?'Could not refresh. Your last loaded progress is still shown.':error.message;
  panel.hidden=false;
 };

 window.loadTenantApplications=async()=>{
  if(currentUser?.role!=='tenant')return;
  if(inFlight)return inFlight;
  document.body.dataset.tenantApplicationSpace='true';
  $('#overview .page-heading .eyebrow').textContent='YOUR PRIVATE TENANT SPACE';
  $('#overview h1').textContent='Welcome, '+currentUser.name.split(' ')[0]+'.';
  $('#overview .page-heading p:not(.eyebrow)').textContent='A clear view of your application, from hello to home.';
  inFlight=(async()=>{
   const [applications,properties]=await Promise.all([api('/api/my-applications'),api('/api/properties')]);
   const nextData=JSON.stringify([applications.applications,properties.properties,currentUser.emailVerified,currentUser.identityConfirmed]);
   serviceState.tenantApplications=applications.applications;serviceState.tenantProperties=properties.properties;loaded=true;
   if(nextData!==lastData){lastData=nextData;renderApplications();}
  })();
  try{await inFlight;}finally{inFlight=null;}
 };
 servicePages['my-applications']=window.loadTenantApplications;
 document.addEventListener('click',async event=>{
  const refresh=event.target.closest('[data-refresh-tenant-applications]');
  const application=event.target.closest('[data-open-tenant-application]');
  if(refresh){refresh.disabled=true;try{await window.loadTenantApplications();document.querySelectorAll('.tenant-refresh-status').forEach(el=>el.textContent='Progress is up to date.');}catch(error){window.tenantApplicationError(error);toast(error.message);}finally{refresh.disabled=false;}}
  if(application){go('my-applications');try{await window.loadTenantApplications();const card=$('#tenant-application-'+application.dataset.openTenantApplication);if(card){card.tabIndex=-1;card.focus({preventScroll:true});card.scrollIntoView({block:'start',behavior:'instant'});}}catch(error){window.tenantApplicationError(error);}}
 });
 // Refresh only while a tenant is viewing application progress; staff pages are untouched.
 const refreshVisible=()=>{if(!document.hidden&&!modal.open&&!document.activeElement?.closest('#claim-application')&&currentUser?.role==='tenant'&&['','overview','my-applications'].includes(location.hash.slice(1)))window.loadTenantApplications().catch(window.tenantApplicationError);};
 setInterval(refreshVisible,60000);
 document.addEventListener('visibilitychange',refreshVisible);
})();
