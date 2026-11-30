import { validateIsolation } from '../../workspaces/isolation.mjs';
import { isIP } from 'node:net';
export function validateOrigin(value,{local=false,optional=false}={}){
 if(!value&&optional)return '';
 let u;try{u=new URL(value);}catch{throw new Error('Missing or invalid application origin');}
 if(u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.hostname.endsWith('.invalid'))throw new Error('Origin must be a bare valid URL');
 if(u.protocol!=='https:'&&!(local&&u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw new Error('HTTPS origin required');
 return u.origin;
}
export function readConfig(input=process.env){
 validateIsolation(input);
 const port=Number(input.PORT??8080);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid PORT');
 const appEnv=input.APP_ENV;
 if(!['local','staging','production'].includes(appEnv))throw new Error('APP_ENV must explicitly be local, staging or production');
 if(input.K_SERVICE&&appEnv==='local')throw new Error('Cloud Run cannot use local mode');
 const local=appEnv==='local';
 const appOrigin=validateOrigin(input.APP_ORIGIN??(local?'http://127.0.0.1:'+port:undefined),{local});
 const platform=validateOrigin(input.PLATFORM_ORIGIN,{local,optional:true});
 const onboarding=validateOrigin(input.ONBOARDING_ORIGIN,{local,optional:true});
 if(onboarding&&(appEnv==='production'||onboarding===appOrigin||onboarding===platform||['https://proinspect.systems','https://app.proinspect.systems','https://onboarding.proinspect.systems'].includes(onboarding)))throw new Error('Onboarding preview requires a distinct nonproduction origin');
 if(platform&&platform===appOrigin)throw new Error('Operational origin must be different from website origin');
 const marketingOrigin=validateOrigin(input.MARKETING_ORIGIN??appOrigin,{local});
 if(marketingOrigin!==appOrigin)throw new Error('MARKETING_ORIGIN must match APP_ORIGIN');
 const build=input.BUILD_SHA??(local?'development':'');
 if(!local&&!/^[a-f0-9]{40}$/.test(build))throw new Error('Hosted environments require an exact BUILD_SHA');
 const enabled=input.ENQUIRY_ENABLED==='true';
 const indexing=input.INDEXING_ENABLED==='true';
 if(indexing&&(appEnv!=='production'||appOrigin!=='https://proinspect.systems'))throw new Error('Indexing requires the approved production canonical origin');
 const mode=input.CLIENT_IP_MODE??'disabled';
 if(!['disabled','trusted-lb'].includes(mode))throw new Error('Invalid CLIENT_IP_MODE');
 if(enabled&&(!platform||!input.ENQUIRY_GATEWAY_SECRET||input.ENQUIRY_GATEWAY_SECRET.length<32||(!local&&(mode!=='trusted-lb'||!input.MARKETING_TURNSTILE_SITE_KEY))))throw new Error('Enquiry integration not safely configured');
 const env=Object.freeze({APP_ENV:appEnv,APP_ORIGIN:appOrigin,MARKETING_ORIGIN:marketingOrigin,PLATFORM_ORIGIN:platform,ONBOARDING_ORIGIN:onboarding,BUILD_SHA:build,ENQUIRY_ENABLED:enabled?'true':'false',INDEXING_ENABLED:indexing?'true':'false',
 ENQUIRY_GATEWAY_SECRET:input.ENQUIRY_GATEWAY_SECRET??'',MARKETING_TURNSTILE_SITE_KEY:enabled?(input.MARKETING_TURNSTILE_SITE_KEY??''):'',
 PCR_LAUNCH_ENABLED:'false',PCR_DISCOUNT_REDEMPTION_ENABLED:'false',PCR_SAMPLE_PUBLICATION_ENABLED:'false'});
 return {port,env,mode};
}
// The external load balancer must overwrite this header with its verified client address.
// Do not enable on a service reachable directly by untrusted traffic. Ignore arbitrary XFF/CF headers.
export function clientAddress(config,headers,socketIp){
 if(config.env.APP_ENV==='local')return socketIp&&isIP(socketIp)?socketIp:null;
 if(config.mode!=='trusted-lb')return null;
 const value=headers['x-proinspect-client-ip'];
 return typeof value==='string'&&isIP(value)?value:null;
}
