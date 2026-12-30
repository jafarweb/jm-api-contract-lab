const json=(schema)=>({'application/json':{schema}});
const string={type:'string'};
const customer={type:'object',required:['id','name'],properties:{id:string,name:string,email:string}};
const base={openapi:'3.0.3',info:{title:'Commerce API',version:'1.4.0'},paths:{
 '/customers':{get:{operationId:'listCustomers',parameters:[{name:'limit',in:'query',schema:{type:'integer'}}],responses:{'200':{description:'OK',content:json({type:'array',items:{$ref:'#/components/schemas/Customer'}})}}},post:{operationId:'createCustomer',requestBody:{required:true,content:json({type:'object',required:['name'],properties:{name:string,email:string}})},responses:{'201':{description:'Created',content:json({$ref:'#/components/schemas/Customer'})}}}},
 '/customers/{id}':{get:{operationId:'getCustomer',parameters:[{name:'id',in:'path',required:true,schema:string}],responses:{'200':{description:'Found',content:json({$ref:'#/components/schemas/Customer'})},'404':{description:'Not found'}}}},
 '/legacy/export':{get:{operationId:'legacyExport',responses:{'200':{description:'Export'}}}}
},components:{schemas:{Customer:customer}}};
const next=JSON.parse(JSON.stringify(base));next.info.version='2.0.0';
delete next.paths['/legacy/export'];
next.paths['/customers'].post.requestBody.content['application/json'].schema.required.push('email');
next.paths['/customers'].get.parameters.push({name:'region',in:'query',required:true,schema:string});
next.components.schemas.Customer.required=['id'];delete next.components.schemas.Customer.properties.name;
next.paths['/customers/{id}'].get.responses['429']={description:'Rate limited'};
next.paths['/health']={get:{operationId:'health',responses:{'200':{description:'Healthy'}}}};
export const baseline=JSON.stringify(base,null,2),candidate=JSON.stringify(next,null,2);
