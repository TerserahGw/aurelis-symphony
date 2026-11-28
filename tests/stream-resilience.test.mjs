import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, getEventListeners } from 'node:events';
import { readWithDeadline, writeAudioChunk, expectedAudioLength } from '../server/stream-io.mjs';
import { validSingleRange, allowedMediaHost } from '../server/stream.mjs';

test('read timeout is bounded even when the source never resolves', async()=>{
  await assert.rejects(readWithDeadline(()=>new Promise(()=>{}),undefined,10),{code:'stream_idle_timeout'});
});
test('cancel pending audio read and release abort listener',async()=>{
  const ac=new AbortController();
  const pending=readWithDeadline(()=>new Promise(()=>{}),ac.signal,1000);
  ac.abort();
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(getEventListeners(ac.signal,'abort').length,0);
});
test('successful reads release the listener and preserve data',async()=>{
  const ac=new AbortController();
  assert.deepEqual(await readWithDeadline(()=>Promise.resolve({value:Buffer.from('audio')}),ac.signal,1000),{value:Buffer.from('audio')});
  assert.equal(getEventListeners(ac.signal,'abort').length,0);
});
test('backpressure waits for drain and abort releases pending listener',async()=>{
  const ac=new AbortController();
  const res=new EventEmitter();
  res.write=()=>false;
  const first=writeAudioChunk(res,Buffer.from('a'),ac.signal);
  res.emit('drain');
  await first;
  assert.equal(res.listenerCount('drain'),0);
  const second=writeAudioChunk(res,Buffer.from('b'),ac.signal);
  ac.abort();
  await assert.rejects(second,{name:'AbortError'});
  assert.equal(res.listenerCount('drain'),0);
});
test('partial media length inferred from verified Content-Range',()=>{
  assert.equal(expectedAudioLength(new Headers({'content-range':'bytes 10-19/100'})),10);
  assert.equal(expectedAudioLength(new Headers({'content-length':'123'})),123);
  assert.equal(expectedAudioLength(new Headers({'content-range':'bytes 10-100/100'})),null);
  assert.equal(expectedAudioLength(new Headers({'content-length':'9999999999999999999'})),null);
});
test('invalid and unsafe range inputs rejected before resolver lookup',()=>{
  for(const range of ['bytes=-0','bytes=10-9','bytes=99999999999999999999-','bytes=0-99999999999999999999','bytes=-'])assert.equal(validSingleRange(range),false);
  for(const range of ['bytes=0-','bytes=0-0','bytes=-1'])assert.equal(validSingleRange(range),true);
});
test('media host rejects user info and nonstandard ports',()=>{
  assert.equal(allowedMediaHost('https://user:secret@x.googlevideo.com/a'),false);
  assert.equal(allowedMediaHost('https://x.googlevideo.com:8443/a'),false);
  assert.equal(allowedMediaHost('https://x.googlevideo.com/a'),true);
});
