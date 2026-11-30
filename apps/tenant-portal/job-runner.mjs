import { createJobProcessor } from "./integrations.mjs";
if(process.env.APP_ENV!=="staging"||process.env.TENANT_INTEGRATION_APPROVED!=="true"||process.env.TENANT_JOBS_APPROVED!=="true")throw Error("Job processing requires separate restricted staging approval; production activation is disabled.");
const run=createJobProcessor({coreOrigin:process.env.CORE_ORIGIN,scannerOrigin:process.env.SCANNER_ORIGIN,emailOrigin:process.env.EMAIL_GATEWAY_ORIGIN,tenantOrigin:process.env.TENANT_ORIGIN,bucket:process.env.EVIDENCE_BUCKET});
let processed=0;for(let i=0;i<25;i++){const result=await run();processed+=result.processed;if(!result.processed)break}
console.log(JSON.stringify({event:"tenant_jobs_run",processed}));
