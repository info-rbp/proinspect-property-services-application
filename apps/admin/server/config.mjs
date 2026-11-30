export function readConfig(env=process.env){
 const environment=env.APP_ENV,port=Number(env.PORT??8080);
 if(!['local','staging'].includes(environment)||env.K_SERVICE&&environment==='local')throw Error('Admin preview is local or private staging only');
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
 const source=env.BUILD_SHA??(environment==='local'?'development':'');
 if(environment==='staging'&&!/^[a-f0-9]{40}$/.test(source))throw Error('Exact BUILD_SHA required');
 if(env.ADMIN_TRANSACTIONS_ENABLED==='true')throw Error('Operational transactions are not enabled');
 if(environment==='staging'&&env.ADMIN_PRIVATE_PREVIEW!=='true')throw Error('Explicit private preview configuration required; enforce Cloud Run invoker IAM separately');
 return Object.freeze({environment,port,source});
}
