import test from "node:test";
import assert from "node:assert/strict";
import {handler,lookupOrder} from "../src/worker.mjs";
const event="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", order="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  admission="cccccccc-cccc-4ccc-8ccc-cccccccccccc", other="dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  pilot="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const fieldNames=["email","legal_name","preferred_name","pronouns","rope_experience","rope_role","partner_name","partner_email","partner_pronouns","conduct_agreement","payment_preference","referral_source"];
const schema={orders:["Orders"],listOrder:["Order"],tickets:["Ticket"],ticketId:["id"],ticketQuestions:["Questionnaire"],questionId:["question_id"],answer:["answer"]};
const questions=fieldNames.map((f,i)=>({question_id:"q"+i,answer:f==="rope_role"?["Top/Rigger","Bottom/Model"]:f==="email"?"synthetic@example.invalid":"synthetic "+f}));
const env={LOOKUP_ENABLED:"true",MODE:"production",ALLOWED_EVENT_IDS_JSON:JSON.stringify([event]),EXCLUDED_EVENT_IDS_JSON:JSON.stringify([pilot]),PILOT_EVENT_ID:pilot,LIVE_PAYLOAD_VERIFIED:"true",
 SICKENING_SCHEMA_JSON:JSON.stringify(schema),QUESTION_MAP_JSON:JSON.stringify(Object.fromEntries(fieldNames.map((x,i)=>[x,"q"+i]))),
 SICKENING_API_BASE_URL:"https://provider.example.invalid",SICKENING_CLIENT_ID:"fake-client",SICKENING_CLIENT_SECRET:"fake-secret",MCP_BEARER_TOKEN:"a-synthetic-token-that-is-at-least-32-chars"};
const makeOrder=(id=order,event_id=event)=>({id,event_id,email:"synthetic@example.invalid",total_paid:"0.00",refund_amount:"0.00",status:"1",address:"DO NOT RETURN"});
const ticket={id:admission,ticket_type_name:"Standard — Individual",price:"0.00",Questionnaire:[...questions,{question_id:"extra",answer:"DON'T RETURN"}],barcode:"DO NOT RETURN"};
function mock({detail=makeOrder(),rows=[{Order:makeOrder(other),Ticket:[{...ticket,Questionnaire:[]} ]},{Order:makeOrder(),Ticket:[ticket]}],http=200}={}){
 const calls=[];
 const fn=async (url,opts)=>{const u=new URL(url);calls.push({u,opts});
 if(u.pathname==="/v2/oauth/token") {assert.equal(opts.method,"POST");assert.equal(opts.body.get("grant_type"),"client_credentials");return Response.json({access_token:"fake-access-token"});}
 assert.equal(u.searchParams.get("access_token"),"fake-access-token");assert.equal(opts.redirect,"error");
 if(u.pathname==="/v2/order/"+order) return Response.json({Order:detail},{status:http});
 assert.equal(u.pathname,"/v2/orders/"+event);assert.equal(u.searchParams.get("q"),"synthetic@example.invalid");
 assert.equal(u.searchParams.get("return_tickets"),"true");assert.equal(u.searchParams.get("return_questionnaires"),"true");
 return Response.json({Orders:rows});
 };return {fn,calls};
}
const args={event_id:event,order_id:order};
test("exact order and admission, explicit flags, limited response, payment unverified",async()=>{
 const m=mock();const result=await lookupOrder(args,env,m.fn);
 assert.equal(m.calls.length,3);assert.equal(result.admissions.length,1);assert.equal(result.admissions[0].admission_id,admission);
 assert.deepEqual(result.admissions[0].answers.rope_role,["Top/Rigger","Bottom/Model"]);
 assert.equal(result.payment_status,"unverified");assert.equal(result.provider_payment_evidence.total_paid,"0.00");
 assert.equal(result.requires_review,true);assert.equal(result.admissions[0].missing_required_fields.length,0);
 for(const secret of ["DO NOT RETURN","DON'T RETURN","fake-access-token","fake-secret",other,"barcode"])assert.ok(!JSON.stringify(result).includes(secret));
});
test("other event, disabled lookup, and unverified production fail before upstream",async()=>{
 for(const [a,e,code] of [[{...args,event_id:other},env,/EVENT_NOT_ALLOWED/],[args,{...env,LOOKUP_ENABLED:"false"},/LOOKUP_DISABLED/],[args,{...env,LIVE_PAYLOAD_VERIFIED:"false"},/LIVE_SCHEMA_NOT_VERIFIED/],[args,{...env,PILOT_EVENT_ID:event},/TEST_EVENT_EXCLUDED/],[args,{...env,MODE:"pilot",PILOT_ORDER_ID:other},/PILOT_ONLY/]]){
   const m=mock();await assert.rejects(lookupOrder(a,e,m.fn),code);assert.equal(m.calls.length,0);
 }
});
test("API order/event mismatch blocks questionnaire fetch",async()=>{const m=mock({detail:makeOrder(order,other)});await assert.rejects(lookupOrder(args,env,m.fn),/ORDER_EVENT_MISMATCH/);assert.equal(m.calls.length,2);});
test("unknown response schema and no exact match are fail-closed",async()=>{
 await assert.rejects(lookupOrder(args,env,mock({rows:[{Order:makeOrder(other)}]}).fn),/ORDER_NOT_FOUND/);
 await assert.rejects(lookupOrder(args,{...env,SICKENING_SCHEMA_JSON:"null"},mock().fn),/SCHEMA_NOT_CONFIGURED/);
 await assert.rejects(lookupOrder(args,env,mock({rows:[{Order:makeOrder(),Ticket:[{...ticket,Questionnaire:null}]}]}).fn),/QUESTIONNAIRE_MISSING/);
});
test("duplicate admissions and ambiguous question answers are rejected",async()=>{
 for(const [tickets,code] of [[[ticket,ticket],/DUPLICATE_ADMISSION_ID/],[[{...ticket,Questionnaire:[...questions,questions[0]]}],/DUPLICATE_QUESTION/]]){
  await assert.rejects(lookupOrder(args,env,mock({rows:[{Order:makeOrder(),Ticket:tickets}]}).fn),code);
 }
});
test("missing required answer and multiple tickets remain review-needed",async()=>{
 const second={...ticket,id:other,Questionnaire:questions.filter(q=>q.question_id!=="q9")};
 const out=await lookupOrder(args,env,mock({rows:[{Order:makeOrder(),Ticket:[ticket,second]}]}).fn);
 assert.equal(out.admissions.length,2);assert.deepEqual(out.admissions[1].missing_required_fields,["conduct_agreement"]);assert.equal(out.requires_review,true);
});
test("refund raw evidence retained but no settlement inferred",async()=>{
 const out=await lookupOrder(args,env,mock({detail:{...makeOrder(),total_paid:"120.00",refund_amount:"25.00"}}).fn);
 assert.equal(out.provider_payment_evidence.refund_amount,"25.00");assert.equal(out.payment_status,"unverified");
});
test("upstream authorization failure contains no credentials or response",async()=>{
 await assert.rejects(lookupOrder(args,env,mock({http:403}).fn),/^Error: UPSTREAM_AUTH$/);
});
const rpcReq=(method,params={},bearer=env.MCP_BEARER_TOKEN,headers={})=>new Request("https://worker.example.invalid/mcp",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+bearer,...headers},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
test("MCP auth, origin check, tool discovery, tool call, unknown tool",async()=>{
 const m=mock(),serve=handler(m.fn);
 assert.equal((await serve(rpcReq("tools/list",{},"bad"),env)).status,401);
 assert.equal((await serve(rpcReq("tools/list",{},env.MCP_BEARER_TOKEN,{Origin:"https://evil.example.invalid"}),env)).status,403);
 const handshake=await (await serve(rpcReq("initialize",{protocolVersion:"2025-06-18"}),env)).json();assert.equal(handshake.result.protocolVersion,"2025-06-18");
 const discovery=await (await serve(rpcReq("tools/list"),env)).json();assert.equal(discovery.result.tools.length,1);assert.equal(discovery.result.tools[0].annotations.readOnlyHint,true);
 const call=await (await serve(rpcReq("tools/call",{name:"get_fundamentals_order",arguments:args}),env)).json();assert.equal(call.result.isError,false);
 const bad=await (await serve(rpcReq("tools/call",{name:"refund",arguments:args}),env)).json();assert.equal(bad.error.code,-32602);assert.equal(m.calls.length,3);
});
test("pilot shape discovery exposes no values and requires exact test IDs",async()=>{
 const m=mock();const out=await lookupOrder(args,{...env,MODE:"pilot",PILOT_EVENT_ID:event,PILOT_ORDER_ID:order,INSPECT_SYNTHETIC_SCHEMA:"true"},m.fn);
 assert.equal(out.schema_inspection_only,true);assert.equal(out.detail_shape.Order.email,"string");assert.ok(!JSON.stringify(out).includes("synthetic@example.invalid"));
});
