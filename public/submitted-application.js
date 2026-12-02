(() => {
 let generation=0;
 const recorded=value=>value===null||value===undefined||value===''?'Not recorded':value;
 const optional=value=>value===null||value===undefined||value===''?'Not provided':value;
 const yesNo=value=>value===true?'Yes':value===false?'No':'Not provided';
 const section=(title,rows)=>`<section class="tenant-submitted-section"><h3>${title}</h3><dl class="tenant-submitted-facts">${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${escapeHTML(recorded(value))}</dd></div>`).join('')}</dl></section>`;
 function markup(a){
  const d=a.details,income=typeof d.monthlyIncomeCents==='number'?money(d.monthlyIncomeCents/100):null;
  const dates=value=>window.portalFormatDate(value,{dateOnly:true});
  const kinds={'application/pdf':'PDF','image/jpeg':'JPEG','image/png':'PNG'};
  return `<article class="tenant-submitted-copy"><p class="eyebrow">YOUR SAVED APPLICATION · ${escapeHTML(a.reference)}</p><h2>Submitted rental application.</h2><p class="tenant-submitted-intro">A read-only copy of the answers saved with your application. Contact management if you need to request a correction.</p><div class="tenant-submitted-address"><strong>${escapeHTML(a.requestedAddress)}</strong><span>Submitted ${escapeHTML(serviceDate(a.submittedAt))}</span></div>
   ${a.formVersion<2?'<p class="form-note">This earlier form did not record all of the fields used in the current application.</p>':''}
   ${section('Personal information',[
    ['Full name',a.name],['Email address',a.email],['Phone number',a.phone],['Current address',d.currentAddress],['Expected lease duration',d.leaseDuration],['Preferred move-in date',dates(a.moveIn)],['Credit score (self-reported)',d.creditScore],['Could anything interrupt your ability to pay rent?',d.rentInterruption],['Number of persons living in the unit',a.occupants]
   ])}
   ${section('Employment information',[
    ['Current employer',d.employer],['Job title',d.jobTitle],['Monthly income',income],['Length of employment',d.employmentLength],['Other income',optional(d.otherIncome)]
   ])}
   ${section('Rental history',[
    ['Current landlord’s name',d.landlordName],['Current landlord’s phone number',d.landlordPhone],['Reason for leaving',d.leavingReason]
   ])}
   ${section('Additional questions',[
    ['Previously evicted from a rental property?',yesNo(d.evicted)],['Previously filed for bankruptcy?',yesNo(d.bankruptcy)],['Pets',yesNo(d.hasPets)],['Pet details',optional(d.petDetails)],['Smokes',yesNo(d.smokes)]
   ])}
   ${section('Your message to management',[['Message',a.message]])}
   <section class="tenant-submitted-section"><h3>Supporting documents on file</h3><p class="form-note">Categories and upload dates are shown here. Supporting document contents stay with management.</p>${a.documents.length?`<ul class="tenant-submitted-documents">${a.documents.map(document=>`<li><strong>${escapeHTML(applicationDocumentLabels[document.kind]||'Supporting document')}</strong><span>${escapeHTML(kinds[document.mime]||'Document')} · ${Math.max(1,Math.ceil(document.size/1024))} KB · Uploaded ${escapeHTML(dates(document.created_at))}</span></li>`).join('')}</ul>`:'<p class="form-note">No supporting documents are currently stored.</p>'}</section>
   <div class="tenant-submitted-footer"><p class="form-note">Your original answers stay saved with the application. Track status updates and document requests in My applications.</p><button class="button green" type="button" data-close-submitted-application>Done →</button></div></article>`;
 }
 document.addEventListener('click',async event=>{
  if(event.target.closest('[data-close-submitted-application]')){closeModal();return;}
  const button=event.target.closest('[data-view-submitted-application]');if(!button||currentUser?.role!=='tenant')return;
  const version=++generation,route=portalRouteVersion;button.disabled=true;
  try{
   const {application}=await api('/api/my-applications/'+button.dataset.viewSubmittedApplication);
   if(version!==generation||route!==portalRouteVersion||!button.isConnected)return;
   openModal(markup(application));
  }catch(error){toast(error.message);}finally{if(button.isConnected)button.disabled=false;}
 });
})();
