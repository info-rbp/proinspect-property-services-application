import {isAbsolute} from 'node:path';
export function origin(value,{local=false,optional=false}={}){
 if(!value&&optional)return '';
 let u;try{u=new URL(value);}catch{throw Error('A valid origin is required');}
 if(u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.hostname.endsWith('.invalid'))throw Error('Bare origin required');
 if(u.protocol!=='https:'&&!(local&&u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('HTTPS origin required');
 return u.origin;
}
export function readConfig(input=process.env){
 const port=Number(input.PORT??8080),environment=input.APP_ENV;
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
 if(!['local','staging'].includes(environment)||input.K_SERVICE&&environment==='local')throw Error('Onboarding foundation is local or hosted staging only');
 const local=environment==='local';
 const appOrigin=origin(input.APP_ORIGIN??(local?'http://127.0.0.1:'+port:undefined),{local});
 const marketingOrigin=origin(input.MARKETING_ORIGIN,{local,optional:true});
 const platformOrigin=origin(input.PLATFORM_ORIGIN,{local,optional:true});
 if([marketingOrigin,platformOrigin].includes(appOrigin))throw Error('Handoff origin cannot be the onboarding origin');
 if(!local&&[appOrigin,marketingOrigin,platformOrigin].some(v=>v==='https://proinspect.systems'||v==='https://app.proinspect.systems'||v==='https://onboarding.proinspect.systems'))throw Error('Production origins not permitted for staging');
 const source=input.BUILD_SHA??(local?'development':'');
 if(!local&&!/^[a-f0-9]{40}$/.test(source))throw Error('Hosted staging requires exact BUILD_SHA');
 if(input.ONBOARDING_TRANSACTIONS_ENABLED==='true')throw Error('Transactional onboarding is not implemented or approved');
 const lab=input.ONBOARDING_LAB_ENABLED==='true';
 const labDb=input.ONBOARDING_LAB_DB??'';
 if(lab&&(!local||input.K_SERVICE||!['localhost','127.0.0.1','[::1]'].includes(new URL(appOrigin).hostname)||(!isAbsolute(labDb)&&labDb!==':memory:')))throw Error('Synthetic lab requires explicit local loopback origin and absolute database path');
 return Object.freeze({port,environment,appOrigin,marketingOrigin,platformOrigin,source,lab,labDb});
}
