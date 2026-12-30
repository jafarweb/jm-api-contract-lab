#!/usr/bin/env node
import {open} from 'node:fs/promises';
import {compareContracts,LIMIT} from './dist/contract.mjs';
const usage='Usage: node cli.mjs before.json after.json [--json] [--fail-on-breaking] [--fail-on-review]';
async function read(file){
 const f=await open(file,'r');
 try{const s=await f.stat();if(!s.isFile()||s.size>LIMIT.bytes)throw Error('Input must be a regular file of at most 1 MiB: '+file);const buf=Buffer.alloc(LIMIT.bytes+1);let pos=0;while(pos<buf.length){const {bytesRead}=await f.read(buf,pos,buf.length-pos,null);if(!bytesRead)break;pos+=bytesRead;}if(pos>LIMIT.bytes)throw Error('Input exceeds 1 MiB.');return new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,pos));}finally{await f.close();}
}
try{
 const args=process.argv.slice(2);if(args.length===1&&args[0]==='--help')console.log(usage);
 else{const files=args.filter(a=>!a.startsWith('--')),flags=new Set(args.filter(a=>a.startsWith('--')));
 if(files.length!==2||[...flags].some(x=>!['--json','--fail-on-breaking','--fail-on-review'].includes(x)))throw Error(usage);
 const r=compareContracts(await read(files[0]),await read(files[1]));
 if(flags.has('--json'))console.log(JSON.stringify(r,null,2));else{console.log('Breaking: '+r.counts.breaking+' | Review: '+r.counts.review+' | Info: '+r.counts.info);for(const f of r.findings)console.log(f.severity.toUpperCase()+' '+JSON.stringify(f.operation)+' '+JSON.stringify(f.location)+' '+f.message);}
 if(flags.has('--fail-on-breaking')&&r.counts.breaking||flags.has('--fail-on-review')&&r.counts.review)process.exitCode=1;
 }
}catch(e){console.error(e.message);process.exitCode=2;}
