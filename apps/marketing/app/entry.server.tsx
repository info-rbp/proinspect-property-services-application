import { ServerRouter, type EntryContext } from 'react-router';
import { renderToPipeableStream } from 'react-dom/server';
import { PassThrough, Readable } from 'node:stream';
export { handlePublicRequest } from './lib/public-request.server';
export default function handle(request:Request,status:number,headers:Headers,context:EntryContext):Promise<Response>{
 return new Promise((resolve,reject)=>{
  let completed=false;
  let timer:ReturnType<typeof setTimeout>;
  const cleanup=()=>{clearTimeout(timer);request.signal.removeEventListener('abort',abort);};
  const output=new PassThrough();
  const abort=()=>{render.abort();if(!completed){completed=true;cleanup();reject(new Error('Render cancelled'));}else output.destroy();};
  const render=renderToPipeableStream(<ServerRouter context={context} url={request.url}/>,{
   onAllReady(){
    if(completed)return;
    completed=true;
    headers.set('Content-Type','text/html; charset=utf-8');
    resolve(new Response(Readable.toWeb(output) as ReadableStream<Uint8Array>,{status,headers}));
    render.pipe(output);
   },
   onShellError(error){if(!completed){completed=true;cleanup();reject(error);}},
   onError(){if(!completed)status=500;}
  });
  output.once('close',cleanup);
  timer=setTimeout(abort,25000);
  request.signal.addEventListener('abort',abort,{once:true});
  if(request.signal.aborted)abort();
 });
}
