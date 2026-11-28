// Per-operation timeout, not a total track duration limit.
import { once } from 'node:events';

export function readWithDeadline(read, signal, timeoutMs=15000) {
  if(signal?.aborted) return Promise.reject(signal.reason || Error('Audio request aborted'));
  return new Promise((resolve,reject)=>{
    let timer;
    const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',onAbort);};
    const finish=(fn,value)=>{cleanup();fn(value);};
    const onAbort=()=>finish(reject,signal.reason || Error('Audio request aborted'));
    signal?.addEventListener('abort',onAbort,{once:true});
    timer=setTimeout(()=>finish(reject,Object.assign(Error('Sumber audio tidak mengirim data tepat waktu.'),{code:'stream_idle_timeout'})),timeoutMs);
    Promise.resolve().then(read).then(v=>finish(resolve,v),e=>finish(reject,e));
  });
}

export async function writeAudioChunk(res,chunk,signal) {
  if(signal?.aborted || res.destroyed) throw signal?.reason || Error('Audio client disconnected');
  if(!res.write(chunk)) {
    // AbortSignal releases the listener on disconnect; a slow client cannot
    // retain a stream slot indefinitely.
    const timeout=AbortSignal.timeout(30000);
    await once(res,'drain',{signal:signal?AbortSignal.any([signal,timeout]):timeout});
  }
}

export function expectedAudioLength(headers) {
  const cr=headers.get('content-range');
  const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(cr||'');
  if(m) {
    const [start,end,total]=m.slice(1).map(Number);
    if([start,end,total].every(Number.isSafeInteger)&&start>=0&&end>=start&&end<total) return end-start+1;
  }
  const raw=headers.get('content-length');
  if(raw===null||!/^\d+$/.test(raw))return null;
  const n=Number(raw);
  return Number.isSafeInteger(n)&&n>=0?n:null;
}
