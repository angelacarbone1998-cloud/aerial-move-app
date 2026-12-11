const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))if(m[1].trim())new Function(m[1]);
const ids={};for(const id of ['pilates-admin-calendar','pilates-admin-list','pilates-admin-date','pilates-admin-day-title','private-admin-list'])ids[id]={innerHTML:'',value:'',dataset:{},textContent:''};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let privateRows=[{id:1,booking_date:'2027-01-04',booking_time:'10:00–11:00',activity:'Cerchio aereo agonista',duration_minutes:60,athlete_name:'Anna <test>',membership_code:'AM-TEST',note:'Nota <sicura>'},{id:2,booking_date:'2027-01-05',booking_time:'11:00–12:00',activity:'Pole Dance',duration_minutes:60,athlete_name:'Bea'}];
const course={id:3,session_date:'2027-01-04',time_slot:'17:15–18:15',start_time:'17:15',activity:'Pilates Reformer',capacity:5,location:'Stanza 1'};
let captured,apiCalls=[],mode='normal',deferred=[];
const context=vm.createContext({document:{getElementById:id=>ids[id]||null},esc,fmt:x=>x,formatPilatesDate:x=>x,alert:()=>{},BookingCalendar:{reveal:()=>{},mount:(host,sessions,options)=>{captured={sessions,options};host.dataset.month='2027-01';if(options.selected)options.onChange(options.selected,sessions.filter(s=>s.session_date===options.selected),'initial',sessions.length);}},server:async(action,payload={})=>{
 apiCalls.push({action,payload});
 if(action==='pilates.sessions.list')return {sessions:[course]};
 if(action==='pilates.roster'){if(mode==='course-error')throw Error('Network failed');return {sessions:payload.bookingDate===course.session_date?[course]:[],bookings:[]};}
 if(action==='private.list'){
   if(mode==='private-error')throw Error('Network failed');
   if(mode==='race'&&payload.bookingDate)return new Promise(resolve=>deferred.push(resolve));
   return {bookings:privateRows.filter(r=>!payload.bookingDate||r.booking_date===payload.bookingDate)};
 }
 if(action==='private.delete'){privateRows=privateRows.filter(r=>r.id!==payload.id);return {ok:true};}
 throw Error('Unhandled API '+action);
}});
const functions=['loadPrivateLessons','requestDeletePrivate','deletePrivate'].map(name=>html.split('\n').find(l=>l.includes('function '+name+'('))).join('\n');
const a=html.indexOf('    let adminCalendarRequest='),b=html.indexOf('    restore();',a);vm.runInContext(functions+'\n'+html.slice(a,b),context);
async function day(date){ids['pilates-admin-date'].value=date;await context.loadPilatesAdmin();return ids['pilates-admin-list'].innerHTML;}
(async()=>{
 await context.loadPilatesAdminDates();assert.equal(captured.sessions.length,3);assert(captured.sessions.some(r=>r.session_date==='2027-01-05'&&r.private_booking));
 let output=await day('2027-01-04');assert(output.includes('Pilates Reformer'));assert(output.includes('Lezione privata'));assert(output.includes('10:00–11:00'));assert(output.includes('60 minuti'));assert(output.includes('Anna &lt;test&gt;'));assert(!output.includes('Anna <test>'));assert(output.indexOf('Lezione privata')<output.indexOf('Pilates Reformer'));assert(output.includes('delete-private-day-1'));assert(output.includes('requestDeletePrivate(1,\'day\')'));
 output=await day('2027-01-05');assert(output.includes('Bea'));assert(!output.includes('Pilates Reformer'));assert(!output.includes('Anna'));assert(!output.includes('Nessun corso'));
 await context.loadPrivateLessons();const total=ids['private-admin-list'].innerHTML;assert(total.includes('Anna'));assert(total.includes('Bea'));assert(total.includes('delete-private-1'));assert(!total.includes('delete-private-day-1'));
 const buttons=output.match(/id="delete-private-day-2"/g);assert.equal(buttons.length,1);
 ids['delete-private-day-2']={textContent:''};context.requestDeletePrivate(2,'day');assert.equal(ids['delete-private-day-2'].textContent,'Conferma elimina');await ids['delete-private-day-2'].onclick();await new Promise(r=>setImmediate(r));assert(!ids['private-admin-list'].innerHTML.includes('Bea'));assert(!captured.sessions.some(r=>r.private_booking&&r.session_date==='2027-01-05'));assert.equal(ids['pilates-admin-date'].value,'2027-01-05');assert(ids['pilates-admin-list'].innerHTML.includes('Nessun corso o lezione privata'));
 mode='course-error';output=await day('2027-01-04');assert(output.includes('Anna'));assert(output.includes('Non è stato possibile caricare i corsi'));
 mode='private-error';output=await day('2027-01-04');assert(output.includes('Pilates Reformer'));assert(output.includes('Non è stato possibile caricare le lezioni private'));
 mode='race';ids['pilates-admin-date'].value='2027-01-04';const old=context.loadPilatesAdmin();const fresh=context.loadPilatesAdmin();deferred[1]({bookings:[{...privateRows[0],athlete_name:'CURRENT'}]});await fresh;deferred[0]({bookings:[{...privateRows[0],athlete_name:'STALE'}]});await old;assert(ids['pilates-admin-list'].innerHTML.includes('CURRENT'));assert(!ids['pilates-admin-list'].innerHTML.includes('STALE'));
 console.log('PASS: calendar includes private-only days; day filtering; course/private chronological order; durations and names; escaped text; distinct delete IDs; confirm deletion; total list and markers refresh; selection preserved; partial failures; stale requests; all scripts parse.');
})().catch(error=>{console.error(error);process.exitCode=1;});
