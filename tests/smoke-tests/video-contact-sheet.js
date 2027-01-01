const runner = await BrowserFFmpeg.loadEmbedded({ coreJsText, wasmBytes });
const ppmPath = "/contact-sheet.ppm";
const jsonPath = "/contact-sheet.json";
const result = await runner.run({
  files: [{ name: "/workerfs/input.mp4", data: new Blob([input], { type: "video/mp4" }), workerfs: true }],
  outputs: [ppmPath, jsonPath],
  args: BrowserFFmpeg.videoContactSheetArgs({
    input: "/workerfs/input.mp4",
    output: ppmPath,
    metadataOutput: jsonPath,
    count: 12,
    thumbSize: 160
  }),
  onLog: ({ message }) => append(message)
});

if (result.exitCode !== 0) throw new Error("Runner exit code was " + result.exitCode);
if (!result.files || result.files.length !== 2) throw new Error("Expected PPM + JSON outputs");
const ppm = BrowserFFmpeg.decodePpmOutput(result, ppmPath);
const meta = BrowserFFmpeg.decodeJsonOutput(result, jsonPath);

if (ppm.width !== 640 || ppm.height !== 270) throw new Error(`Unexpected PPM dimensions: ${ppm.width}x${ppm.height}`);
if (ppm.pixels.byteLength !== ppm.width * ppm.height * 3) throw new Error("PPM RGB byte count is incorrect");
let min = 255, max = 0;
for (let i = 0; i < ppm.pixels.length; i += 97) { min = Math.min(min, ppm.pixels[i]); max = Math.max(max, ppm.pixels[i]); }
if (max <= min) throw new Error("Contact sheet appears to contain no image variation");
if (meta.schemaVersion !== 1) throw new Error("Unexpected metadata schema: " + meta.schemaVersion);
if (meta.runnerVersion !== "1.6.1") throw new Error("Unexpected runner version: " + meta.runnerVersion);
if (meta.count !== 12 || meta.columns !== 4 || meta.rows !== 3) throw new Error("Unexpected grid metadata");
if (meta.cellWidth !== 160 || meta.cellHeight !== 90) throw new Error("Unexpected cell dimensions");
if (meta.sheetWidth !== 640 || meta.sheetHeight !== 270) throw new Error("Unexpected sheet dimensions");
if (meta.codec !== "h264") throw new Error("Expected H.264 smoke codec, got " + meta.codec);
if (!Array.isArray(meta.samples) || meta.samples.length !== 12) throw new Error("Expected 12 sample timestamps");
for (let i = 1; i < meta.samples.length; i++) {
  if (!(meta.samples[i].targetSeconds >= meta.samples[i - 1].targetSeconds)) throw new Error("Target timestamps are not ordered");
}
// The same global targets must produce byte-identical output in either mode.
const sharedInput = new Blob([input], { type: "video/mp4" });
async function extract(count, partitionIndex, thumbSize = 160) {
  const options = { input:"/workerfs/input.mp4", output:ppmPath, metadataOutput:jsonPath, count, thumbSize };
  if (partitionIndex !== undefined) Object.assign(options, {partitionCount:2, partitionIndex});
  const progress = [];
  const output = await runner.run({
    files:[{name:"/workerfs/input.mp4", data:sharedInput, workerfs:true}],
    outputs:[ppmPath,jsonPath], args:BrowserFFmpeg.videoContactSheetArgs(options),
    onProgress:value => progress.push(value)
  });
  if (progress.at(-1) !== 1) throw new Error("Partition progress did not complete");
  return {ppm:BrowserFFmpeg.decodePpmOutput(output,ppmPath), meta:BrowserFFmpeg.decodeJsonOutput(output,jsonPath)};
}
for (const count of [12,24,48]) {
  const full = count === 12 ? {ppm,meta} : await extract(count);
  const parts = await Promise.all([extract(count,0),extract(count,1)]);
  const merged = new Uint8Array(full.ppm.pixels.length);
  const samples = [];
  const visited = new Set();
  for (const [partitionIndex, part] of parts.entries()) {
    if (part.meta.partitionCount !== 2 || part.meta.partitionIndex !== partitionIndex)
      throw new Error("Missing partition identity");
    for (const key of ["schemaVersion","runnerVersion","format","codec","durationSeconds","count","columns","rows","rotationDegrees","cellWidth","cellHeight","sheetWidth","sheetHeight"])
      if (part.meta[key] !== full.meta[key]) throw new Error("Partition metadata differs: " + key);
    if (part.ppm.width !== full.ppm.width || part.ppm.height !== full.ppm.height)
      throw new Error("Partition PPM geometry differs");
    if (part.meta.samples.length !== count/2) throw new Error("Unexpected partition sample count");
    for (const sample of part.meta.samples) {
      if (sample.index % 2 !== partitionIndex || visited.has(sample.index))
        throw new Error("Partition sample ownership overlaps or is incorrect");
      visited.add(sample.index); samples[sample.index] = sample;
      const x = (sample.index % full.meta.columns) * full.meta.cellWidth;
      const y = Math.floor(sample.index / full.meta.columns) * full.meta.cellHeight;
      for (let row=0;row<full.meta.cellHeight;row++) {
        const start = ((y+row)*full.ppm.width+x)*3;
        merged.set(part.ppm.pixels.subarray(start,start+full.meta.cellWidth*3),start);
      }
    }
    for (let index=0;index<count;index++) {
      if (index%2 === partitionIndex) continue;
      const x=(index%full.meta.columns)*full.meta.cellWidth;
      const y=Math.floor(index/full.meta.columns)*full.meta.cellHeight;
      for (let row=0;row<full.meta.cellHeight;row++) {
        const start=((y+row)*full.ppm.width+x)*3;
        for (let byte=start;byte<start+full.meta.cellWidth*3;byte++)
          if (part.ppm.pixels[byte] !== 0) throw new Error("Unowned tile was not black");
      }
    }
  }
  if (visited.size !== count || JSON.stringify(samples) !== JSON.stringify(full.meta.samples))
    throw new Error("Merged samples/timestamps differ for count " + count);
  for (let byte=0;byte<merged.length;byte++)
    if (merged[byte] !== full.ppm.pixels[byte]) throw new Error("Merged RGB byte differs at " + byte + " for count " + count);
  append("Partition parity: " + count + " samples, every RGB byte and timestamp matched");
}
// Exercise real high-resolution pixels rather than accepting the arguments only.
for (const [count,thumbSize,width,height] of [[12,640,2560,1080],[12,960,3840,1620],[24,840,5040,1892],[48,660,5280,2226]]) {
  const high = await extract(count, undefined, thumbSize);
  if (high.ppm.width !== width || high.ppm.height !== height || high.ppm.pixels.length !== width*height*3)
    throw new Error("High-resolution PPM geometry differs for " + count + "/" + thumbSize);
  if (high.meta.cellWidth !== thumbSize || high.meta.cellHeight !== Math.round(thumbSize*9/16) ||
      high.meta.sheetWidth !== width || high.meta.sheetHeight !== height || high.meta.samples.length !== count)
    throw new Error("High-resolution metadata geometry differs");
  const low = await extract(count);
  if (JSON.stringify(high.meta.samples) !== JSON.stringify(low.meta.samples))
    throw new Error("Resolution changed global sample timestamps");
  // All requested cells must contain actual decoded image content.
  for (let index=0;index<count;index++) {
    const x=(index%high.meta.columns)*high.meta.cellWidth;
    const y=Math.floor(index/high.meta.columns)*high.meta.cellHeight;
    let minimum=255,maximum=0;
    for (let row=0;row<high.meta.cellHeight;row+=17) {
      for (let col=0;col<high.meta.cellWidth;col+=17) {
        const offset=((y+row)*width+x+col)*3;
        for (let channel=0;channel<3;channel++) {
          minimum=Math.min(minimum,high.ppm.pixels[offset+channel]);
          maximum=Math.max(maximum,high.ppm.pixels[offset+channel]);
        }
      }
    }
    if (maximum-minimum < 10) throw new Error("High-resolution tile lacks decoded content: " + index);
  }
  append("Resolution: " + count + " x " + thumbSize + " = " + width + "x" + height + ", pixels and timestamps verified");
}
// Bypass the JS helper to prove the C boundary and allocation guard are effective.
for (const [label,extra,expected] of [
  ["thumbnail limit",["--thumb-size","961"],/--thumb-size must be between 96 and 960/],
  ["sheet budget",["--count","48","--columns","15","--thumb-size","960"],/25000000 pixel limit/]
]) {
  let rejected=false;
  try {
    await runner.run({files:[{name:"/workerfs/input.mp4",data:sharedInput,workerfs:true}],outputs:[ppmPath],
      args:["--input","/workerfs/input.mp4","--output",ppmPath,...extra]});
  } catch (error) {
    if (!expected.test(error.message)) throw error;
    rejected=true;
  }
  if (!rejected) throw new Error("Runner accepted an invalid " + label);
  append("Rejected " + label + " before output allocation");
}
// The three finite browser-local media files exercise actual decoding through
// WORKERFS, not a timestamp parser or a mock result.
async function fromBytes(bytes, name, thumbSize, partitionIndex) {
  const path = "/workerfs/" + name;
  const opts = {input:path, output:ppmPath, metadataOutput:jsonPath, count:12, thumbSize};
  if (partitionIndex !== undefined) Object.assign(opts, {partitionCount:2, partitionIndex});
  const result = await runner.run({files:[{name:path,data:new Blob([bytes]),workerfs:true}],
    outputs:[ppmPath,jsonPath],args:BrowserFFmpeg.videoContactSheetArgs(opts)});
  return {ppm:BrowserFFmpeg.decodePpmOutput(result,ppmPath), meta:BrowserFFmpeg.decodeJsonOutput(result,jsonPath)};
}
for (const [key,duration,last] of [["remux",3,2.875],["encoded",3,2.875],["recorder",1.679,1.609]]) {
  const name = key + (key === "recorder" ? ".webm" : ".ts");
  const full = await fromBytes(contactFixtures[key], name, 96);
  const times = full.meta.samples.map(s => s.actualSeconds);
  if (full.meta.count !== 12 || times.length !== 12 || Math.abs(full.meta.durationSeconds-duration)>0.002 ||
      Math.abs(times[0])>0.002 || Math.abs(times.at(-1)-last)>0.002 ||
      times.some((t,i) => !Number.isFinite(t) || (i && t <= times[i-1])))
    throw new Error("Frames do not span " + name + ": " + JSON.stringify(full.meta));
  for (const part of [0,1]) {
    const p = await fromBytes(contactFixtures[key],name,96,part);
    for (const sample of p.meta.samples) {
      const i=sample.index, x=(i%full.meta.columns)*full.meta.cellWidth, y=Math.floor(i/full.meta.columns)*full.meta.cellHeight;
      if (i%2!==part || sample.actualSeconds!==times[i]) throw new Error("Partition timing mismatch: "+name);
      for (let row=0;row<full.meta.cellHeight;row++) {
        const begin=((y+row)*full.ppm.width+x)*3;
        for (let n=begin;n<begin+full.meta.cellWidth*3;n++) {
          if (p.ppm.pixels[n]!==full.ppm.pixels[n]) throw new Error("Partition image mismatch: "+name);
        }
      }
    }
  }
}
function findBox(view, from, end, name) {
  for (let pos=from;pos+8<=end;) {
    const size=view.getUint32(pos);
    if (size<8 || size>end-pos) throw new Error("Unexpected smoke fixture box");
    if (String.fromCharCode(...new Uint8Array(view.buffer, pos+4,4))===name) return {start:pos+8,end:pos+size};
    pos+=size;
  }
  throw new Error("Missing smoke fixture box: "+name);
}
for (const angle of [0,90,180,270]) for (const mirrored of [false,true]) {
  if (angle===0 && !mirrored) continue;
  const bytes=new Uint8Array(input), view=new DataView(bytes.buffer);
  let box={start:0,end:bytes.length};
  for (const name of ["moov","trak","tkhd"]) box=findBox(view,box.start,box.end,name);
  const offset=box.start+(view.getUint8(box.start)===1?52:40);
  const cos=[1,0,-1,0][angle/90], sin=[0,1,0,-1][angle/90], flip=mirrored?-1:1;
  const matrix=[flip*cos,-sin,0,flip*sin,cos,0,0,0,16384];
  matrix.forEach((v,j)=>view.setInt32(offset+4*j,v*65536));
  const got=await fromBytes(bytes,"display.mp4",160);
  const w=meta.cellWidth,h=meta.cellHeight, dw=got.meta.cellWidth,dh=got.meta.cellHeight;
  if (dw!==(sin?h:w) || dh!==(sin?w:h) || got.meta.rotationDegrees!==angle || got.meta.mirrored!==mirrored)
    throw new Error("Wrong display matrix metadata: "+angle+"/"+mirrored);
  for(let tile=0;tile<12;tile++) for(let sy=0;sy<h;sy++) for(let sx=0;sx<w;sx++) {
    let dx=angle===90?sy:angle===180?w-1-sx:angle===270?h-1-sy:sx;
    const dy=angle===90?w-1-sx:angle===180?h-1-sy:angle===270?sx:sy;
    if (mirrored) dx=dw-1-dx;
    const source=3*((Math.floor(tile/4)*h+sy)*ppm.width+(tile%4)*w+sx);
    const dest=3*((Math.floor(tile/4)*dh+dy)*got.ppm.width+(tile%4)*dw+dx);
    for(let c=0;c<3;c++) if (ppm.pixels[source+c]!==got.ppm.pixels[dest+c])
      throw new Error("Display pixels differ: "+angle+"/"+mirrored+" tile "+tile);
  }
}
append("MPEG-TS / MediaRecorder timing, partition parity and eight display transforms verified");
runner.dispose();
pass("samples=" + meta.samples.length + "_size=" + ppm.width + "x" + ppm.height + "_partition_parity=12-24-48_ultra=960-840-660");
