import test from 'node:test';
import assert from 'node:assert/strict';
import {readConfig,clientAddress,validateOrigin} from '../apps/marketing/server/config.mjs';
const hosted={APP_ENV:'staging',APP_ORIGIN:'https://staging.example.com',BUILD_SHA:'a'.repeat(40)};
test('configuration rejects unspecified environment, unsafe origins, self-loop and hosted local mode',()=>{
 assert.throws(()=>readConfig({}));assert.throws(()=>readConfig({...hosted,APP_ORIGIN:'http://example.com'}));
 assert.throws(()=>readConfig({...hosted,PLATFORM_ORIGIN:hosted.APP_ORIGIN}));
 assert.throws(()=>readConfig({APP_ENV:'local',K_SERVICE:'service'}));
 assert.throws(()=>validateOrigin('https://user:password@example.com'));
 assert.throws(()=>readConfig({...hosted,BUILD_SHA:'development'}));
});
test('enquiries fail closed and arbitrary proxy headers are not trusted',()=>{
 assert.throws(()=>readConfig({...hosted,ENQUIRY_ENABLED:'true'}));
 const c=readConfig(hosted);assert.equal(c.env.ENQUIRY_ENABLED,'false');
 assert.equal(clientAddress(c,{'cf-connecting-ip':'1.2.3.4','x-forwarded-for':'1.2.3.4','x-proinspect-client-ip':'1.2.3.4'},'10.0.0.1'),null);
 const trusted=readConfig({...hosted,CLIENT_IP_MODE:'trusted-lb'});
 assert.equal(clientAddress(trusted,{'x-proinspect-client-ip':'1.2.3.4'},'10.0.0.1'),'1.2.3.4');
 assert.equal(clientAddress(trusted,{'x-proinspect-client-ip':'1.2.3.4, 2.3.4.5'},'10.0.0.1'),null);
});

test('onboarding preview is opt-in, distinct and nonproduction only',()=>{
 const c=readConfig({...hosted,ONBOARDING_ORIGIN:'https://onboarding-staging.example.com'});assert.equal(c.env.ONBOARDING_ORIGIN,'https://onboarding-staging.example.com');
 assert.equal(readConfig(hosted).env.ONBOARDING_ORIGIN,'');assert.throws(()=>readConfig({...hosted,ONBOARDING_ORIGIN:hosted.APP_ORIGIN}));assert.throws(()=>readConfig({...hosted,ONBOARDING_ORIGIN:'https://proinspect.systems'}));assert.throws(()=>readConfig({...hosted,APP_ENV:'production',ONBOARDING_ORIGIN:'https://onboarding-staging.example.com'}));
});
