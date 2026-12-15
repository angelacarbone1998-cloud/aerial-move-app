const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]).filter(x=>x.trim());
scripts.forEach(s=>new vm.Script(s));
const names=['activityKey','latestActivityPayment','monthlyExpiryFromPayment','activityPaymentStatus'];
const source=names.map(name=>html.split('\n').find(l=>l.trim().startsWith('function '+name+'('))).join('\n');
const context={Date,fmt:x=>x};vm.createContext(context);vm.runInContext(source,context);
const payment={id:1,activity:'Pilates Plus',paid_on:'2026-11-18',amount:270};
const row={payments:[payment],packages:[{activity:'Pilates Plus',expires_on:'2027-05-31',remaining:48,expired:false}]};
assert.match(context.activityPaymentStatus(row,'Pilates Plus'),/2027-05-31/);
assert.doesNotMatch(context.activityPaymentStatus(row,'Pilates Plus'),/2026-12-18|Quota scad/);
for(const activity of ['Pilates Plus','Pilates Base','Bungee Fly']){
 const r={payments:[{...payment,activity}],packages:[{...row.packages[0],activity,expires_on:'2027-01-18'}]};
 assert.match(context.activityPaymentStatus(r,activity),/2027-01-18/);
 r.packages[0].expired=true;assert.match(context.activityPaymentStatus(r,activity),/terminato o scaduto/);
 r.packages[0].needs_start=true;assert.match(context.activityPaymentStatus(r,activity),/inizio da verificare/);
}
assert.match(context.activityPaymentStatus(row,'Hip Hop'),/Quota non saldata/);
assert.match(context.activityPaymentStatus({payments:[],packages:row.packages},'Pilates Plus'),/Quota non saldata/);
assert.match(context.activityPaymentStatus({payments:[{activity:'Hip Hop',paid_on:'2020-01-01'}],packages:row.packages},'Hip Hop'),/Quota scaduta/);
assert.equal(context.monthlyExpiryFromPayment('2026-01-31'),'2026-02-28');
console.log('PASS: HTML scripts parse; all package activities use actual deadlines; missing payments, expired packages, independent activities, legacy monthly calculation preserved.');
