const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module');
const path=process.argv[2]||'supabase/functions/aerial-move/index.ts';
const code=stripTypeScriptTypes(fs.readFileSync(path,'utf8').replace(/^import webpush.*\n/,''));
const ctx=vm.createContext({Deno:{env:{get:()=>undefined},serve:()=>{}},console,Request,Response,Headers,URL,crypto,TextEncoder,Uint8Array,Date,Intl});
vm.runInContext(code,ctx);
ctx.italyClock=()=>({date:'2026-12-19',minutes:600});
function payment(activity,amount,period_note='',paid_on='2026-12-11',id=1){return {activity,amount,period_note,paid_on,id};}
for(const [activity,amount,months,credits] of [['Pilates Base',142.5,3,18],['Pilates Base',270,6,36],['Pilates Plus',142.5,3,24],['Pilates Plus',270,6,48],['Pilates Base',40,1,6],['Pilates Plus',45,1,8],['Bungee Fly',40,2,8],['Pilates Plus',400,10,80]]){
 const result=ctx.mappedPilatesPayment(activity,payment(activity,amount));
 assert.equal(result.months,months);assert.equal(result.credits,credits);
}
assert.equal(ctx.mappedPilatesPayment('Pilates Base',payment('Pilates Plus',142.5)),null);
assert.equal(ctx.mappedPilatesPayment('Pilates Plus',payment('Pilates Plus',0)),null);
assert.equal(ctx.mappedPilatesPayment('Pilates Plus',payment('Quota iscrizione',270)),null);
for(const [reference,amount,start,end] of [['Copertura 2026-12-01/2027-05-31',270,'2026-12-01','2027-05-31']]){
 const r=ctx.mappedPilatesPayment('Pilates Base',payment('Pilates Base',amount,reference));assert.equal(r.startsOn,start);assert.equal(r.endsOn,end);
}
const invalid=ctx.mappedPilatesPayment('Pilates Plus',payment('Pilates Plus',270,'Novembre 2026 – Dicembre 2026'));
assert.equal(invalid.startsOn,'2026-12-11');assert.equal(invalid.endsOn,null);
const athlete={id:'11111111-1111-4111-8111-111111111111',full_name:'Test',activity:'Pilates Base',pilates_base_started_on:'2026-11-15'};
const payments=[payment('Pilates Base',40,'Ottobre 2026','2026-10-19',1),payment('Pilates Base',40,'Novembre 2026','2026-11-15',2),payment('Pilates Base',142.5,'Dicembre 2026','2026-12-11',3)];
const bookings=Array.from({length:18},(_,i)=>({booking_date:new Date(Date.UTC(2026,9,20+i)).toISOString().slice(0,10),time_slot:'18:15–19:15',activity:'Pilates Reformer'}));
const attendance=bookings.slice(0,5).map(b=>({class_date:b.booking_date,activity:'Pilates Base'}));
const pack=ctx.subscriptionPackages(athlete,bookings,attendance,payments)[0];
assert.equal(pack.limit,30);assert.equal(pack.used,18);assert.equal(pack.remaining,12);assert.equal(pack.expires_on,'2027-03-11');assert.equal(pack.expired,false);
// Existing Plus coverage and monthly promo rules are not shortened or reset.
assert.equal(ctx.pilatesPaymentPlan('Pilates Plus',[payment('Pilates Plus',142.5,'Novembre 2026 – Gennaio 2027','2026-11-15')]).expiresOn,'2027-02-15');
assert.equal(ctx.addMonths('2026-11-30',3),'2027-02-28');
let role='atlete',current={athlete,bookings,attendance,payments},rpcCalls=0;
ctx.sessionFor=async()=>role?{role}:null;
ctx.notifyInstructors=async()=>({});
ctx.serverFetch=async(path,options={})=>{
 if(path.startsWith('/rest/v1/athletes?'))return [current.athlete];
 if(path.startsWith('/rest/v1/pilates_sessions?session_date=eq.'))return [{id:1,activity:'Pilates Reformer'}];
 if(path.startsWith('/rest/v1/pilates_sessions?'))return [];
 if(path.startsWith('/rest/v1/pilates_bookings?'))return current.bookings;
 if(path.startsWith('/rest/v1/attendance?'))return current.attendance;
 if(path.startsWith('/rest/v1/payment_history?'))return current.payments;
 if(path==='/rest/v1/rpc/book_pilates_slot'){rpcCalls++;return null;}
 throw Error('Unhandled stub '+path);
};
async function post(date='2027-01-27'){return ctx.handlePost(new Request('https://test.invalid/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'pilates.book',membershipCode:'AM-TEST123456',bookingDate:date,timeSlot:'13:30–14:30'})}));}
(async()=>{
 let r=await post();assert.equal(r.status,200);assert.equal(rpcCalls,1);
 r=await post('2027-03-12');assert.equal(r.status,409);assert.equal(rpcCalls,1);
 current={...current,bookings:Array.from({length:30},(_,i)=>({...bookings[0],booking_date:new Date(Date.UTC(2026,9,20+i)).toISOString().slice(0,10)}))};
 r=await post();assert.equal(r.status,409);assert.equal(rpcCalls,1);
 current={athlete,bookings,attendance,payments};
 ctx.italyClock=()=>({date:'2026-12-19',minutes:720});
 r=await post('2026-12-19');assert.equal(r.status,409);assert.equal(rpcCalls,1);
 role='istruttrici';await assert.rejects(post(),/Unauthorized/);role=null;r=await post();assert.equal(r.status,401);
 if(process.argv[3]){
  role='atlete';ctx.italyClock=()=>({date:'2026-12-19',minutes:600});
  const fixtures=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
  for(const a of fixtures){current={athlete:a,bookings:a.bookings||[],attendance:a.attendance||[],payments:a.payments||[]};r=await post();assert.equal(r.status,200,'Prepaid fixture booking failed');}
  console.log('PASS: '+fixtures.length+' real account snapshots can book January; no live bookings written.');
 }
 console.log('PASS: Base/Plus quarterly and half-year credits, explicit coverage, existing Plus validity unchanged, old-credit preservation, attendance deduplication, exhausted/expired denial, cutoff and roles.');
})().catch(error=>{console.error(error);process.exitCode=1;});
