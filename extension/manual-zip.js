/* Read only the packaged manifest, never execute ZIP contents in the browser. */
'use strict';
async function gdhInspectLocalZip(bytes,current){
 const fail=()=>{throw Error('MANUAL_MANIFEST');};
 if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>100*1024*1024)fail();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===bytes.length){end=i;break;}}
 if(end<0||v.getUint16(end+4,true)||v.getUint16(end+6,true))fail();
 const entries=v.getUint16(end+10,true),size=v.getUint32(end+12,true),start=v.getUint32(end+16,true);
 if(!entries||entries!==v.getUint16(end+8,true)||entries>10000||start+size!==end)fail();
 const decoder=new TextDecoder('utf-8',{fatal:true}),seen=new Set();let cursor=start,manifest=null,setup=false,total=0;
 try{
  for(let i=0;i<entries;i++){
   if(cursor+46>end||v.getUint32(cursor,true)!==0x02014b50)fail();
   const flags=v.getUint16(cursor+8,true),method=v.getUint16(cursor+10,true),compressed=v.getUint32(cursor+20,true),expanded=v.getUint32(cursor+24,true),n=v.getUint16(cursor+28,true),extra=v.getUint16(cursor+30,true),comment=v.getUint16(cursor+32,true),offset=v.getUint32(cursor+42,true),next=cursor+46+n+extra+comment;
   if(next>end||!n||(flags&1)||![0,8].includes(method)||offset+30>start||v.getUint32(offset,true)!==0x04034b50)fail();
   const name=decoder.decode(bytes.subarray(cursor+46,cursor+46+n)),parts=name.replace(/\/$/,'').split('/'),key=name.replace(/\/$/,'').toLowerCase();
   if(!name.startsWith('GDH_Search_Setup/')||seen.has(key)||parts.some(p=>!p||/[<>:"|?*\\\x00-\x1f]/.test(p)||/[. ]$/.test(p)||/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)/i.test(p)))fail();
   seen.add(key);total+=expanded;if(total>100*1024*1024)throw Error('PACKAGE_TOO_LARGE');
   const localName=v.getUint16(offset+26,true),localExtra=v.getUint16(offset+28,true),data=offset+30+localName+localExtra;
   if(data+compressed>start||decoder.decode(bytes.subarray(offset+30,offset+30+localName))!==name||v.getUint16(offset+8,true)!==method)fail();
   if(name==='GDH_Search_Setup/Setup.ps1')setup=true;
   if(name==='GDH_Search_Setup/GDH_Search_Extension/manifest.json'){
    if(expanded>65536||compressed>65536)fail();
    const raw=bytes.subarray(data,data+compressed);let content=raw;
    if(method===8){const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let count=0;const chunks=[];try{for(;;){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>65536)fail();chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}content=new Uint8Array(count);let off=0;for(const chunk of chunks){content.set(chunk,off);off+=chunk.length;}}
    if(content.length!==expanded)fail();manifest=JSON.parse(decoder.decode(content));
   }
   cursor=next;
  }
 }catch(error){if(error.message==='PACKAGE_TOO_LARGE')throw error;fail();}
 if(cursor!==end||!setup||manifest?.name!=='GDH 機械情報 拡張検索'||manifest.manifest_version!==3||!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(manifest.version||''))fail();
 const a=manifest.version.split('.').map(Number),b=current.split('.').map(Number);const i=a.findIndex((n,i)=>n!==b[i]);
 if(i<0||a[i]<b[i])throw Error('UP_TO_DATE');
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 return {version:manifest.version,sha256};
}
