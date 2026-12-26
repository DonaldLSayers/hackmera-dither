import test from 'node:test'
import assert from 'node:assert/strict'
import {aviFixture} from './avi-fixtures.mjs'
import {readAVI,soundBuffer} from '../web/avi.js'

test('Charmera index timing, duplicate frames, padding and 16-bit mono audio',async()=>{
 const data=aviFixture(),file=new Blob([data])
 const clip=await readAVI(file)
 assert.equal(clip.frames.length,120)
 assert.equal(clip.duration,4)
 assert.equal(clip.frames[100].start,clip.frames[0].start)
 assert.equal(data.readUInt16BE(clip.frames[0].start),0xffd8)
 assert.deepEqual(clip.audio.map(c=>c.time),[0,1,2,3])
 const chunk=clip.audio[1]
 data.writeInt16LE(-16384,chunk.start)
 const samples=new Float32Array(16000)
 await soundBuffer(new Blob([data]),chunk,clip.pcm,{createBuffer:(n,size,rate)=>{
  assert.deepEqual([n,size,rate],[1,16000,16000]);return {getChannelData:()=>samples}
 }})
 assert.equal(samples[0],-0.5)
})
test('Unsafe or truncated AVI files cannot read past the movie',async()=>{
 const data=aviFixture()
 await assert.rejects(readAVI(new Blob([data.subarray(0,-8)])))
 await assert.rejects(readAVI(new Blob([data.subarray(0,20)])))
 data.writeUInt32LE(0xffffffff,data.lastIndexOf('idx1')+16)
 await assert.rejects(readAVI(new Blob([data])))
})
