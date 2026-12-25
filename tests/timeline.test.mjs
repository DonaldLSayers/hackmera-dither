import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cameraTime,dayLabel,exif,ordered,timelineFor} from '../web/timeline.js'
import {stampJPEG} from './timeline-fixtures.mjs'
const jpeg=Buffer.from([255,216,255,217])
test('Camera clocks keep wall time, respect leap days and reject impossible dates',()=>{
 assert.equal(cameraTime('2024:02:29:23:59:59'),'2024-02-29 23:59:59')
 assert.equal(cameraTime('2026:03:29 02:15:00'),'2026-03-29 02:15:00')
 assert.equal(dayLabel('2024-02-29'),'29 February 2024')
 for(const stamp of ['0000:00:00 00:00:00','2025:02:29 10:11:12','2024:04:31:12:34:56','2025:10:00 00:00:00','2025:11:01 24:58:01','2025:11:01 13:61:05','2025:12:31 23:59:60','2025:12:31']){
  assert.equal(cameraTime(stamp),null)
 }
})
test('EXIF capture time wins over modification in both byte orders and in DNG directories',()=>{
 for(const le of [true,false]){
  const b=stampJPEG(jpeg,'2026:06:07:00:00:01','2026:06:09 10:30:55',le)
  assert.equal(exif(b)['Camera clock'],'2026-06-07 00:00:01')
  assert.equal(exif(b.subarray(12))['Camera clock'],'2026-06-07 00:00:01')
  for(let i=0;i<68;i++)assert.equal(exif(b.subarray(0,i))['Camera clock'],undefined)
  b.writeUInt16BE(16,4)
  assert.equal(exif(b)['Camera clock'],undefined)
 }
 const damaged=stampJPEG(jpeg,'0000:00:00:00:00:00')
 assert.equal(exif(damaged)['Camera clock'],'2020-01-01 00:00:00')
 damaged.writeUInt32LE(0xffffffff,16)
 assert.deepEqual(exif(damaged),{})
})
test('Timeline timestamps follow validated pairs and ignore filesystem copy times',async()=>{
 const file=new File([stampJPEG(jpeg,'2026:08:08:02:04:00')],'PICT0001.JPG')
 const orphan=new File(['x'],'PICT9999.DNG',{lastModified:Date.now()})
 const paired=new File(['x'],'PICT0001.DNG')
 const clock=timelineFor({metadata:async f=>({paired:f===paired?file:null})})
 assert.equal((await clock.info(paired))['Time source'],'Paired JPEG')
 const items=await clock.index([orphan,paired,file],()=>true,()=>{})
 assert.deepEqual(items.map(i=>i.day),['unknown','2026-08-08','2026-08-08'])
 assert.equal(items[1].time,items[2].time)
})
test('Sorting is stable at repeated times and unknown dates stay last in both directions',()=>{
 const entries=['','2026-01-20 03:00:00','2026-01-20 03:00:00','2025-12-29 04:32:10'].map((time,i)=>({time,file:{name:'PICT'+i}}))
 for(const [oldest,ids] of [[true,[3,1,2,0]],[false,[2,1,3,0]]]){
  assert.deepEqual(ordered(entries,oldest),ids.map(i=>entries[i]))
 }
})
test('Date indexing bounds parallel reads, handles unavailable media and stops on a view change',async()=>{
 let count=0,running=0,max=0,active=true
 const files=Array.from({length:100},(_,i)=>({name:i+'.JPG',size:500,slice:()=>({arrayBuffer:async()=>{
  ++count;max=Math.max(max,++running)
  await Promise.resolve();--running
  if(i===2)throw Error('Disconnected')
  return jpeg
 }})}))
 const clock=timelineFor({})
 assert.equal(await clock.index(files,()=>active,()=>{active=false}),null)
 assert.ok(count<files.length&&max<=3)
 const all=await clock.index(files,()=>true,()=>{})
 assert.equal(all.length,100)
 assert.ok(all.every(e=>e.day==='unknown'))
 assert.equal(count,100)
})
