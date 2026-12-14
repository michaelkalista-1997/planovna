// Firebase sends its hosted password-setup template. No SMTP secret, action
// code or initial password passes through the administration interface.
export async function sendPasswordSetupEmail(auth,email,origin=process.env.PLANOVNA_ORIGIN,fetcher=fetch,continuePath='/login.html?invitation=1'){
 const url=new URL(origin);if(url.protocol!=='https:'||url.origin!==origin)throw new Error('Invalid application origin');
 const {access_token}=await auth.app.options.credential.getAccessToken();
 const response=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode',{
  method:'POST',headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json','X-Firebase-Locale':'cs'},
  body:JSON.stringify({requestType:'PASSWORD_RESET',email,targetProjectId:'planovna-a6290',continueUrl:origin+continuePath}),signal:AbortSignal.timeout(15000)
 });
 if(!response.ok)throw new Error('Firebase email delivery rejected');
}
