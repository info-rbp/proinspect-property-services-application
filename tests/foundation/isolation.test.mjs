import test from 'node:test';
import assert from 'node:assert/strict';
import {validateIsolation,localDatabase,localOrigin} from '../../apps/workspaces/isolation.mjs';
test('development mode rejects remote databases, hosted credentials and live transactions',()=>{
 const base={APP_ENV:'local',APP_ORIGIN:'http://127.0.0.1:5190',PORTAL_DATABASE_URL:'postgresql://dev:synthetic@127.0.0.1:55432/proinspect_development',STRIPE_MODE:'test'};
 assert.doesNotThrow(()=>validateIsolation(base));
 for(const override of [{K_SERVICE:'hosted'},{APP_ORIGIN:'https://example.test'},{PORTAL_DATABASE_URL:'postgresql://dev@db.example.test/proinspect_development'},{PORTAL_DATABASE_URL:'postgresql://dev@127.0.0.1/production'},{STRIPE_MODE:'live'},{STRIPE_READ_KEY:'not-allowed'},{GOOGLE_APPLICATION_CREDENTIALS:'/unavailable'},{PLATFORM_ORIGIN:'https://example.test'},{EMAIL_GATEWAY_ORIGIN:'https://example.test'},{SCANNER_ORIGIN:'https://example.test'},{OIDC_ISSUER:'https://example.test'},{INDEXING_ENABLED:'true'},{PGHOST:'example.test'},{ENQUIRY_ENABLED:'true'}]) assert.throws(()=>validateIsolation({...base,...override}));
 assert.throws(()=>localDatabase('postgresql://dev@127.0.0.1/proinspect_development?host=example.test'));
 assert.throws(()=>localOrigin('http://127.0.0.1:5190/path'));
});
