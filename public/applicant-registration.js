document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-invite-applicant-registration]');if(!button)return;
 button.disabled=true;
 try{
  const {application:a}=await api('/api/applications/'+button.dataset.inviteApplicantRegistration);
  serviceModal('Invite them to their tenant space.',`<p>A registration invitation will be sent to <strong>${escapeHTML(a.name)}</strong> at <strong>${escapeHTML(a.email)}</strong>.</p><p class="form-note">They choose their own password. Applications and property access require their confirmed application email or a matching private receipt. This invitation does not create an account or assign a lease.</p><label>Your current password<input name="currentPassword" type="password" required maxlength="128" autocomplete="current-password"></label><label class="consent-label"><input name="confirmSend" type="checkbox" required><span>I checked the recipient and want to send this registration invitation.</span></label>`,async(data,form)=>{
   const result=await servicePost('/api/applications/'+a.id+'/registration-invite',{currentPassword:data.currentPassword,confirmSend:form.elements.confirmSend.checked,expectedEmail:a.email,expectedUpdatedAt:a.updated_at,requestId:form.dataset.requestId});
   toast('Registration invitation '+result.status.toLowerCase()+'. Check Email history for delivery.');
  },'Send registration invitation');
  $('#service-form').dataset.requestId=crypto.randomUUID();
 }catch(error){toast(error.message);}finally{button.disabled=false;}
});
