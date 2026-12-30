// JM API Contract Lab — conservative, source-only compatibility heuristics.
export const LIMIT = Object.freeze({ bytes: 1048576, operations: 500, findings: 5000, depth: 24 });
const verbs = new Set(['get','put','post','delete','options','head','patch','trace']);
const own = (obj,key) => obj != null && Object.prototype.hasOwnProperty.call(obj,key);
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const keys = x => object(x) ? Object.keys(x).sort() : [];
const str = x => typeof x === 'string' ? x : '';
const pathPart = s => s.replace(/~/g,'~0').replace(/\//g,'~1');
const stable = x => {if(Array.isArray(x))return '['+x.map(stable).join(',')+']';if(object(x))return '{'+keys(x).map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';return JSON.stringify(x);};
function bounded(text) {
  if(typeof text!=='string'||text.length>LIMIT.bytes||new TextEncoder().encode(text).length>LIMIT.bytes)throw Error('Each document must be UTF-8 JSON of at most 1 MiB.');
  let doc;
  try {doc=JSON.parse(text);}catch{throw Error('Invalid JSON document.');}
  if(!object(doc)||!/^3\.[01]\.\d+(?:[-+].*)?$/.test(str(doc.openapi))||!object(doc.paths))throw Error('Expected an OpenAPI 3.0/3.1 JSON object with paths.');
  // Bound nesting before recursive normalization, including inline schemas.
  const queue=[[doc,0]];let nodes=0;
  while(queue.length){const [v,depth]=queue.pop();if(++nodes>100000||depth>64)throw Error('Document exceeds structural limits.');if(v&&typeof v==='object')for(const val of Object.values(v))queue.push([val,depth+1]);}
  // JSON.parse silently keeps the last duplicate member. Reject duplicates so a
  // compatibility report never depends on that implementation choice.
  const frames=[];
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='{'||c==='['){frames.push(c==='{'?new Set():null);continue;}
    if(c==='}'||c===']'){frames.pop();continue;}
    if(c!=='"')continue;
    const start=i++;
    while(i<text.length){if(text[i]==='\\'){i+=2;continue;}if(text[i]==='"')break;i++;}
    let j=i+1;while(j<text.length&&/[ \r\n\t]/.test(text[j]))j++;
    if(text[j]===':'&&frames.at(-1) instanceof Set){
      const key=JSON.parse(text.slice(start,i+1)),frame=frames.at(-1);
      if(frame.has(key))throw Error('Duplicate JSON member detected.');
      frame.add(key);
    }
  }
  return doc;
}
function resolver(doc, uncertain) {
  return function resolve(value,where) {
    if(!object(value))return value;
    const seen=new Set();
    while(object(value)&&own(value,'$ref')){
      const ref=value.$ref;
      if(typeof ref!=='string'||!ref.startsWith('#/')||seen.has(ref)||seen.size>=12){uncertain(where,'External, circular or excessive reference cannot be resolved.');return undefined;}
      if(keys(value).some(k=>!['$ref','summary','description'].includes(k))){uncertain(where,'Reference with sibling keywords requires manual review.');return undefined;}
      seen.add(ref);let node=doc;
      let parts;
      try {parts=decodeURIComponent(ref.slice(2)).split('/').map(p=>p.replace(/~1/g,'/').replace(/~0/g,'~'));}catch{uncertain(where,'Invalid local reference.');return undefined;}
      for(const p of parts){if(!own(node,p)){node=undefined;break;}node=node[p];}
      if(!object(node)){uncertain(where,'Local reference does not resolve to an object.');return undefined;}value=node;
    }
    return value;
  };
}
function inventory(doc,resolve,uncertain) {
  const result=new Map(), unresolved=new Set();
  for(const p of keys(doc.paths)){
    if(!p.startsWith('/')){if(!p.startsWith('x-'))uncertain('paths','Non-path entry ignored.');continue;}
    const item=resolve(doc.paths[p],p);
    if(!object(item)){unresolved.add(p);uncertain(p,'Path item could not be analyzed.');continue;}
    for(const m of keys(item))if(verbs.has(m)){
      const operation=item[m];if(!object(operation)){uncertain(m.toUpperCase()+' '+p,'Invalid operation object.');continue;}
      const key=m.toUpperCase()+' '+p;
      result.set(key,{method:m.toUpperCase(),path:p,operation,pathParams:item.parameters});
      if(result.size>LIMIT.operations)throw Error('Too many operations (limit 500).');
    }
  }
  return {result,unresolved};
}
function paramMap(op,resolve,uncertain,id){
  const map=new Map();let complete=true;
  for(const ps of [op.pathParams,op.operation.parameters]){
    if(ps===undefined)continue;
    if(!Array.isArray(ps)){complete=false;uncertain(id,'Invalid parameters list.');continue;}
    const local=new Set();
    for(const value of ps){
      const p=resolve(value,id+' parameter');
      if(!object(p)||typeof p.name!=='string'||typeof p.in!=='string'){complete=false;uncertain(id,'Unresolved or invalid parameter.');continue;}
      const k=p.in+':'+(p.in==='header'?p.name.toLowerCase():p.name);
      if(local.has(k)){complete=false;uncertain(id,'Duplicate parameter '+k+'.');}
      local.add(k);map.set(k,p);
    }
  }
  return {map,complete};
}
const TYPES=['array','boolean','integer','null','number','object','string'];
function typeSet(s){
  const t=typeof s.type==='string'?[s.type]:Array.isArray(s.type)?s.type:null;
  if(!t||t.some(x=>!TYPES.includes(x)))return null;
  const set=new Set(t);
  if(set.has('number'))set.add('integer');
  if(s.nullable===true)set.add('null');
  return set;
}
const unsupported=['allOf','anyOf','oneOf','not','if','then','else','dependentSchemas','dependentRequired','patternProperties','unevaluatedProperties','additionalItems','prefixItems','contains','propertyNames','discriminator','readOnly','writeOnly','const','exclusiveMinimum','exclusiveMaximum','multipleOf','minProperties','maxProperties'];
const constraints=['format','pattern','minLength','maxLength','minimum','maximum','minItems','maxItems','uniqueItems','additionalProperties'];
const hasUnknown=s=>unsupported.some(k=>own(s,k));
function reqSet(s){return new Set(Array.isArray(s.required)?s.required.filter(x=>typeof x==='string'):[]);}
export function compareContracts(beforeText,afterText){
  const before=bounded(beforeText),after=bounded(afterText);
  const findings=[],seen=new Set();let omitted=0;
  function add(severity,rule,operation,location,message){
    const k=JSON.stringify([severity,rule,operation,location,message]);if(seen.has(k))return;
    if(findings.length>=LIMIT.findings){omitted++;return;}seen.add(k);
    findings.push({severity,rule,operation,location,message});
  }
  const unknown=(where,msg)=>add('review','unsupported','',where,msg);
  const ra=resolver(before,unknown),rb=resolver(after,unknown);
  const ai=inventory(before,ra,unknown),bi=inventory(after,rb,unknown),old=ai.result,next=bi.result;
  const emit=(level,rule,id,loc,msg)=>add(level,rule,id,loc,msg);
  function schema(aRaw,bRaw,dir,id,loc,depth=0,active=new Set()){
    if(depth>LIMIT.depth){emit('review','schema-depth',id,loc,'Schema nesting exceeds analysis limit.');return;}
    if(aRaw===undefined&&bRaw===undefined)return;
    const a=ra(aRaw,id+' '+loc),b=rb(bRaw,id+' '+loc);
    if(!object(a)||!object(b)){if(a!==b||a===undefined&&aRaw!==undefined||b===undefined&&bRaw!==undefined)emit('review','schema-unresolved',id,loc,'Schema is missing, unsupported or could not be resolved.');return;}
    if(hasUnknown(a)||hasUnknown(b)){emit('review','schema-composition',id,loc,'Advanced schema keywords require manual compatibility review.');return;}
    // Circular inline/reference schemas are bounded by depth. Avoid comparing same pair infinitely.
    if(active.has(a)||active.has(b)){emit('review','schema-cycle',id,loc,'Recursive schema needs manual review.');return;}
    active.add(a);active.add(b);
    try{
      const oldTypes=typeSet(a),newTypes=typeSet(b);
      if(oldTypes&&newTypes){
        const drift=dir==='request'?[...oldTypes].some(t=>!newTypes.has(t)):[...newTypes].some(t=>!oldTypes.has(t));
        if(drift)emit('breaking','schema-type',id,loc,dir==='request'?'Request type is narrower or incompatible.':'Response may return a type clients did not expect.');
        else if(stable(a.type)!==stable(b.type)||a.nullable!==b.nullable)emit('info','schema-type-compatible',id,loc,'Type set changed in a compatible direction under this heuristic.');
      }else if(stable(a.type)!==stable(b.type)||a.nullable!==b.nullable)emit('review','schema-type-unknown',id,loc,'Type declaration changed; compatibility is indeterminate.');
      const ae=Array.isArray(a.enum)?new Set(a.enum.map(stable)):null,be=Array.isArray(b.enum)?new Set(b.enum.map(stable)):null;
      if(ae&&be){const drift=dir==='request'?[...ae].some(v=>!be.has(v)):[...be].some(v=>!ae.has(v));if(drift)emit('breaking','enum-change',id,loc,dir==='request'?'Request enum no longer accepts every previous value.':'Response enum can introduce new values.');else if(ae.size!==be.size)emit('info','enum-compatible',id,loc,'Enum changed in a compatible direction under this heuristic.');}
      else if(!!ae!==!!be){const breaking=dir==='request'?!!be:!!ae;emit(breaking?'breaking':'info','enum-restriction',id,loc,breaking?'Enum constraint changed in a potentially incompatible direction.':'Enum constraint changed in a compatible direction under this heuristic.');}
      for(const k of constraints)if(stable(a[k])!==stable(b[k]))emit('review','constraint-change',id,loc+'/'+k,'Schema constraint changed; review accepted and produced values.');
      const ar=reqSet(a),br=reqSet(b),ap=object(a.properties)?a.properties:{},bp=object(b.properties)?b.properties:{};
      if(dir==='request')for(const k of br)if(!ar.has(k))emit('breaking','required-property-added',id,loc+'/'+pathPart(k),'New required request property.');
      if(dir==='response')for(const k of ar)if(!br.has(k))emit('breaking','response-guarantee-removed',id,loc+'/'+pathPart(k),'Previously required response property is no longer guaranteed.');
      for(const k of keys(ap)){
        if(!own(bp,k)){if(dir==='response'&&!ar.has(k))emit('review','property-removed',id,loc+'/'+pathPart(k),'Optional response property was removed.');else if(dir==='request')emit('review','request-property-removed',id,loc+'/'+pathPart(k),'Request property was removed; additionalProperties policy matters.');}
        else schema(ap[k],bp[k],dir,id,loc+'/'+pathPart(k),depth+1,active);
      }
      for(const k of keys(bp))if(!own(ap,k)){
        if(dir==='request'&&!br.has(k))emit('info','property-added',id,loc+'/'+pathPart(k),'Optional request property added.');
        if(dir==='response')emit('info','response-property-added',id,loc+'/'+pathPart(k),'Response property added; strict clients may need review.');
      }
      if(own(a,'items')||own(b,'items'))schema(a.items,b.items,dir,id,loc+'/items',depth+1,active);
    }finally{active.delete(a);active.delete(b);}
  }
  function media(a,b,dir,id,loc){
    if(a!==undefined&&!object(a)||b!==undefined&&!object(b)){emit('review','content-unsupported',id,loc,'Invalid or unsupported content map.');return;}
    for(const k of keys(a)){
      if(!own(b,k))emit('breaking','media-removed',id,loc+'/'+pathPart(k),'Previously declared media type was removed.');
      else schema(a[k]?.schema,b[k]?.schema,dir,id,loc+'/'+pathPart(k));
    }
    for(const k of keys(b))if(!own(a,k))emit('info','media-added',id,loc+'/'+pathPart(k),'Media type added.');
  }
  for(const [id,a] of old){
    if(!next.has(id)){if(!bi.unresolved.has(a.path))emit('breaking','operation-removed',id,'operation','Operation removed from the candidate.');continue;}
    const b=next.get(id),x=a.operation,y=b.operation;
    const aa=paramMap(a,ra,unknown,id),bb=paramMap(b,rb,unknown,id),pa=aa.map,pb=bb.map;
    for(const [k,p] of pb){
      if(!pa.has(k)){if(aa.complete)emit(p.required===true||p.in==='path'?'breaking':'info',p.required===true||p.in==='path'?'required-param-added':'optional-param-added',id,'parameters/'+pathPart(k),p.required===true||p.in==='path'?'New required parameter.':'Optional parameter added.');continue;}
      const q=pa.get(k),loc='parameters/'+pathPart(k);
      if(q.required!==true&&p.required===true)emit('breaking','parameter-required',id,loc,'Existing parameter is now required.');
      if(stable(q.style)!==stable(p.style)||stable(q.explode)!==stable(p.explode)||stable(q.content)!==stable(p.content))emit('review','parameter-serialization',id,loc,'Parameter serialization or content changed.');
      schema(q.schema,p.schema,'request',id,loc);
    }
    for(const k of pa.keys())if(bb.complete&&!pb.has(k))emit('review','parameter-removed',id,'parameters/'+pathPart(k),'Declared parameter removed; existing clients may still send it.');
    const ar=ra(x.requestBody,id+' requestBody'),br=rb(y.requestBody,id+' requestBody');
    if(object(br)&&br.required===true&&(!own(x,'requestBody')||object(ar)&&ar.required!==true))emit('breaking','body-required',id,'requestBody','Request body is now required.');
    if(object(ar)&&!object(br)&&!own(y,'requestBody'))emit('review','body-removed',id,'requestBody','Previously declared request body was removed.');
    if(object(ar)&&object(br))media(ar.content,br.content,'request',id,'requestBody/content');
    const ax=x.responses,by=y.responses;
    if(!object(ax)||!object(by))emit('review','responses-invalid',id,'responses','Response map absent or invalid.');
    else{
      for(const code of keys(ax)){
        if(code.startsWith('x-'))continue;
        if(!own(by,code)){emit('breaking','response-removed',id,'responses/'+pathPart(code),'Declared response status was removed.');continue;}
        const p=ra(ax[code],id+' response '+code),q=rb(by[code],id+' response '+code);
        if(object(p)&&object(q)){media(p.content,q.content,'response',id,'responses/'+pathPart(code)+'/content');if(stable(p.headers)!==stable(q.headers))emit('review','response-headers',id,'responses/'+pathPart(code)+'/headers','Declared response headers changed.');}
      }
      for(const code of keys(by))if(!code.startsWith('x-')&&!own(ax,code))emit('review','response-added',id,'responses/'+pathPart(code),'Additional response status may need client handling.');
    }
    if(stable(x.security??before.security)!==stable(y.security??after.security))emit('review','security-change',id,'security','Security requirements changed; verify client access.');
    if(stable(x.operationId)!==stable(y.operationId))emit('review','operation-id',id,'operationId','Operation identifier changed; generated clients may be affected.');
    if(stable(x.servers)!==stable(y.servers))emit('review','servers-change',id,'servers','Operation server configuration changed.');
  }
  for(const [id,b] of next)if(!old.has(id)&&!ai.unresolved.has(b.path))emit('info','operation-added',id,'operation','New API operation.');
  if(stable(before.servers)!==stable(after.servers))emit('review','servers-change','','servers','Default server configuration changed.');
  if(stable(before.components?.securitySchemes)!==stable(after.components?.securitySchemes))emit('review','security-schemes','','components/securitySchemes','Security scheme definitions changed.');
  if(before.openapi!==after.openapi)emit('review','version-change','','openapi','OpenAPI specification version changed.');
  if(omitted)throw Error('Finding limit exceeded; no incomplete report is returned.');
  const rank={breaking:0,review:1,info:2};findings.sort((a,b)=>rank[a.severity]-rank[b.severity]||(a.operation<b.operation?-1:a.operation>b.operation?1:0)||(a.location<b.location?-1:a.location>b.location?1:0)||(a.rule<b.rule?-1:a.rule>b.rule?1:0));
  const counts={breaking:0,review:0,info:0};for(const f of findings)counts[f.severity]++;
  const endpoints=[...new Set([...old.keys(),...next.keys()])].sort().map(id=>({id,status:!old.has(id)?ai.unresolved.has(next.get(id).path)?'unresolved':'added':!next.has(id)?bi.unresolved.has(old.get(id).path)?'unresolved':'removed':'existing',findings:findings.filter(f=>f.operation===id).length}));
  return {schemaVersion:1,referenceOperations:old.size,candidateOperations:next.size,counts,endpoints,findings};
}
