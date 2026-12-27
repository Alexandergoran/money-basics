/* node tests/core.test.js  -- runs the money rules straight out of index.html */
var fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
var html = fs.readFileSync(process.argv[2] || path.join(__dirname, "../index.html"), "utf8");
var m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
var C = vm.runInThisContext((m ? m[1] : html) + ";Core");
var T = "2026-12-22", n = 0;
function t(name, f){ try { f(); n++; } catch(e){ console.log("FAIL " + name + "\n  " + e.message.split("\n").slice(0, 6).join("\n  ")); process.exitCode = 1; } }
var eq = assert.deepStrictEqual;
function P(o){ var p = C.blank(); for (var k in o) p[k] = o[k]; p.bills = (o.bills || []).map(function(b, i){
  return Object.assign({ id:"b" + i, name:"", every:"once", due:"", amt:b.owed, dom:b.due ? +b.due.slice(8) : 0 }, b); }); return C.normalize(p); }
function got(p, id){ return p.items.filter(function(x){ return x.id === id; })[0]; }

t("amounts people type", function(){
  [["2,000",200000],["$1,234.56",123456],["1.200",120000],["1.234,56",123456],["1.200,00",120000],["12,50",1250],["12.5",1250],["0,500",50],["0.75",75],[".50",50],
   ["1,234,567",99999999],["20,000",2000000],["40.10",4010],["0",0],["",null],["abc",null],["1e9",1900],["7.",700],["9999999999999999999999",99999999]]
   .forEach(function(x){ eq([x[0], C.parse(x[0])], x); }); });
t("amounts shown", function(){ eq([0,6050,5,100000,-354000].map(C.fmt), ["$0","$60.50","$0.05","$1,000","-$3,540"]); });
t("box round trip", function(){ for (var c = 0; c < 300000; c += 37) eq(C.parse(C.plain(c)), c); });
t("months keep the 31st", function(){ var d = "2026-12-31", o = []; for (var i = 0; i < 4; i++) o.push(d = C.step(d, "month", 31)); eq(o, ["2027-01-31","2027-02-28","2027-03-31","2027-04-30"]); });
t("days across clock change", function(){ eq(C.daysBetween("2027-03-13","2027-03-15"), 2); eq(C.addDays("2026-10-31", 2), "2026-11-02"); });

t("Rosa: hoped-for money is not counted", function(){
  var r = C.plan(P({ cash:18000, food:6000, next:{ date:"2026-12-25", amt:12000, sure:false, every:"once" },
    bills:[{ type:"phone", owed:4000 }, { type:"rent", owed:15000, due:"2026-12-25" }] }), T);
  eq([r.known, r.food.give, got(r,"b1").give, got(r,"b0").give, r.state, r.short], [false, 6000, 12000, 0, "short", 7000]); });
t("Marcus: half of monthly rent from each 2-week check, SNAP only for food", function(){
  var r = C.plan(P({ cash:64000, snap:22000, food:7000, next:{ date:"2027-01-05", amt:64000, sure:true, every:"2week" },
    bills:[{ type:"rent", owed:70000, due:"2027-01-15", every:"month" }] }), T);
  eq([r.food.need, r.food.give, got(r,"b0").ask, r.left, r.state], [14000, 0, 35000, 29000, "ok"]); });
t("SNAP never pays a bill", function(){
  var r = C.plan(P({ cash:0, snap:50000, food:5000, bills:[{ type:"rent", owed:70000 }] }), T);
  eq([got(r,"b0").give, r.short, r.food.give], [0, 70000, 0]); });
t("Denise: food before the light bill", function(){
  var r = C.plan(P({ cash:3500, food:5000, bills:[{ type:"power", owed:21000 }] }), T);
  eq([r.food.give, got(r,"b0").give, r.state], [3500, 0, "short"]); });
t("rent beats a card typed first", function(){
  var r = C.plan(P({ cash:18000, bills:[{ type:"debt", owed:10000 }, { type:"other", owed:4000 }, { type:"rent", owed:15000 }] }), T);
  eq(r.items.map(function(x){ return [x.type, x.give]; }), [["rent",15000],["other",3000],["debt",0]]); });
t("small pays cannot carry a big bill", function(){
  var r = C.plan(P({ cash:50000, next:{ date:"2026-12-29", amt:10000, sure:true, every:"week" }, bills:[{ type:"rent", owed:60000, due:"2027-01-07" }] }), T);
  eq(got(r,"b0").ask, 40000); });
t("pay on the due day itself is too late to count", function(){
  var r = C.plan(P({ cash:0, next:{ date:"2026-12-29", amt:99900, sure:true, every:"week" }, bills:[{ type:"rent", owed:60000, due:"2026-12-29" }] }), T);
  eq([got(r,"b0").ask, r.state], [60000, "short"]); });
t("only a later bill uncovered is not called short", function(){
  var r = C.plan(P({ cash:10000, bills:[{ type:"rent", owed:70000, due:"2027-01-11" }] }), T);
  eq([r.state, got(r,"b0").ask, r.short], ["save", 70000, 60000]); });
t("the next pay is counted once, not once for each bill", function(){
  var b = { type:"rent", owed:10000, due:"2026-12-30" };
  var r = C.plan(P({ cash:30000, next:{ date:"2026-12-26", amt:5000, sure:true, every:"once" }, bills:[b, b, b, b] }), T);
  eq([r.left, r.short], [0, 5000]); });
t("weekly rent comes due again before monthly pay", function(){
  var p = P({ cash:60000, next:{ date:"2027-01-20", amt:0, sure:true, every:"month" }, bills:[{ type:"rent", owed:10000, due:"2026-12-23", every:"week" }] }), r = C.plan(p, T);
  eq([r.left, r.laterNeed, r.state], [10000, 40000, "ok"]); C.pay(p, "b0", 10000, T); eq(C.plan(p, T).left, 10000); });
t("maybe money frees nothing", function(){
  var r = C.plan(P({ cash:30000, next:{ date:"2027-01-11", amt:50000, sure:false, every:"week" }, bills:[{ type:"rent", owed:30000, due:"2027-01-12" }] }), T); eq(r.left, 0);
  r = C.plan(P({ cash:10000, food:7000, next:{ date:"2026-12-23", amt:50000, sure:false, every:"week" } }), T); eq([r.food.give, r.left], [7000, 3000]); });
t("rent due today comes before medicine next month, but not before debt gets it", function(){
  var r = C.plan(P({ cash:10000, bills:[{ type:"med", owed:10000, due:"2027-01-19" }, { type:"rent", owed:10000, due:T }] }), T); eq(got(r,"b1").give, 10000);
  r = C.plan(P({ cash:10000, bills:[{ type:"debt", owed:10000, due:T }, { type:"rent", owed:10000, due:"2027-01-05" }] }), T); eq(got(r,"b1").give, 10000); });
t("future pay has to feed people too", function(){
  var r = C.plan(P({ cash:20000, food:10000, next:{ date:"2026-12-29", amt:10000, sure:true, every:"week" }, bills:[{ type:"rent", owed:10000, due:"2027-01-12" }] }), T); eq([r.left, got(r,"b0").ask], [0, 10000]); });
/* a second, separate way to work it out: live it day by day, spend what is "left" today */
function runsOut(p, r, end){
  var cash = p.cash - r.left, day = T, snap = p.snap, pays = {}, d = p.next.date, k;
  if (p.next.sure) for (k = 0; d && k < 60; k++){ if (d > T) pays[d] = 1; d = C.step(d, p.next.every, p.next.dom); }
  var due = {}; function add(x, a){ x = x || T; if (x < T) x = T; due[x] = (due[x] || 0) + a; }
  p.bills.forEach(function(b){ if (b.owed) add(b.due, b.owed);
    if (b.due && b.every !== "once") for (var x = C.step(b.due, b.every, b.dom), i = 0; x <= end && i < 99; i++, x = C.step(x, b.every, b.dom)) if (x > T) add(x, b.amt); });
  for (k = 0; day <= end; k++, day = C.addDays(day, 1)){
    cash -= due[day] || 0;
    if (k){ var f = (p.food || 0) / 7, s = Math.min(snap, f); snap -= s; cash -= f - s; }
    if (cash < -1) return day;
    if (pays[day]) cash += p.next.amt;
  }
  return "";
}
t("what it calls free really is free, 20,000 made-up people", function(){
  var s = 11, tried = 0; function rnd(k){ s = (s * 16807) % 2147483647; return s % k; }
  for (var i = 0; i < 20000; i++){
    var bills = []; for (var j = rnd(5); j > 0; j--) bills.push({ type:C.TYPES[rnd(10)], owed:(1 + rnd(400)) * 100, due:C.addDays(T, rnd(32)), every:C.EVERY[rnd(4)] });
    var p = P({ cash:rnd(1500) * 100, snap:rnd(3) ? 0 : rnd(30000), food:rnd(120) * 100, bills:bills, next:{ date:C.addDays(T, 1 + rnd(16)), amt:(1 + rnd(700)) * 100, sure:true, every:C.EVERY[rnd(4)] } });
    p.next.dom = +p.next.date.slice(8); if (rnd(4) === 0 && p.bills[0]) C.pay(p, "b0", p.bills[0].owed, T);
    var r = C.plan(p, T); if (r.state !== "ok" || !r.left) continue;
    var end = r.until; p.bills.forEach(function(b){ if (b.owed && b.due > end) end = b.due; });
    p.bills.forEach(function(b){ if (b.every === "once") return; for (var x = b.due; x <= r.until || (!b.owed && x === b.due); ) x = C.step(x, b.every, b.dom); if (C.daysBetween(T, x) <= 31 && x > end) end = x; });
    tried++; eq([i, runsOut(p, r, end)], [i, ""]);
  }
  assert(tried > 3000); });
t("food before a later bill is held back", function(){
  var r = C.plan(P({ cash:90000, food:10000, next:{ date:"2026-12-25", amt:5000, sure:true, every:"week" }, bills:[{ type:"rent", owed:30000, due:"2027-01-15" }] }), T);
  assert(r.left <= 41000, r.left); });
t("the day after paying looks like the day of paying", function(){
  var p = P({ cash:100000, bills:[{ type:"rent", owed:70000, due:T, every:"month" }] }); C.pay(p, "b0", 70000, T);
  var a = C.plan(p, T); C.roll(p, "2026-12-23"); var b = C.plan(p, "2026-12-23"); eq([a.left, a.short], [b.left, b.short]); });
t("money always adds up", function(){
  var s = 7; function rnd(k){ s = (s * 16807) % 2147483647; return s % k; }
  for (var i = 0; i < 20000; i++){
    var bills = []; for (var j = rnd(6); j > 0; j--) bills.push({ type:C.TYPES[rnd(10)], owed:rnd(90000), due:rnd(2) ? C.addDays(T, rnd(60) - 9) : "", every:C.EVERY[rnd(4)] });
    var p = P({ cash:rnd(120000), snap:rnd(30000), food:rnd(12000), bills:bills, next:{ date:rnd(3) ? C.addDays(T, rnd(20)) : "", amt:rnd(70000), sure:!!rnd(3), every:C.EVERY[rnd(4)] } });
    var r = C.plan(p, T), g = r.food.give + r.items.reduce(function(a, x){ assert(x.give <= x.ask && x.ask <= x.owed); return a + x.give; }, 0);
    eq(g + r.left, p.cash); eq(p.cash - r.food.ask - r.dueNeed - r.laterNeed, r.left - r.short); assert(!(r.left && r.short));
    C.roll(p, C.addDays(T, rnd(400))); p.bills.forEach(function(b){ assert(C.int(b.owed) === b.owed); });
  } });

t("pay part, next period keeps the rest", function(){
  var p = P({ cash:25000, bills:[{ type:"rent", owed:40000, amt:40000, due:"2026-12-22", every:"month" }] });
  C.pay(p, "b0", 25000, T); eq([p.cash, p.bills[0].owed], [0, 15000]);
  C.roll(p, "2027-01-05"); eq(p.bills[0].owed, 15000);
  C.roll(p, "2027-01-22"); eq([p.bills[0].owed, p.bills[0].due], [55000, "2027-01-22"]); });
t("paid bill comes back next period, not before", function(){
  var p = P({ cash:50000, bills:[{ type:"rent", owed:40000, due:"2026-12-22", every:"month" }] });
  C.pay(p, "b0", 40000, T); C.roll(p, T); eq(p.bills[0].owed, 0);
  C.roll(p, "2026-12-23"); eq([p.bills[0].owed, p.bills[0].due], [40000, "2027-01-22"]); });
t("paid early stays paid until it is due", function(){
  var p = P({ cash:50000, bills:[{ type:"rent", owed:40000, due:"2027-01-01", every:"month" }] });
  C.pay(p, "b0", 40000, T); C.roll(p, "2026-12-31"); eq(p.bills[0].owed, 0);
  C.roll(p, "2027-01-01"); eq([p.bills[0].owed, p.bills[0].due], [40000, "2027-02-01"]); });
t("away after paying: the weeks that went by are asked about", function(){
  var p = P({ cash:50000, bills:[{ type:"rent", owed:10000, due:T, every:"week" }] }); C.pay(p, "b0", 10000, T);
  C.roll(p, "2027-01-14"); eq([p.bills[0].owed, p.bills[0].due], [30000, "2027-01-12"]);
  C.wasPaid(p, "b0", "2027-01-14"); eq([p.bills[0].owed, p.bills[0].due], [10000, "2027-01-19"]); });
t("a late bill typed in is not multiplied", function(){ eq(C.lastDue("2026-12-08", "week", 8, T), T); eq(C.lastDue("2026-11-15", "month", 15, T), "2026-12-15"); eq(C.lastDue("2026-12-01", "once", 1, T), "2026-12-01"); });
t("undo after counting again adds nothing", function(){
  var p = P({ cash:30000, bills:[{ type:"rent", owed:30000 }] }); C.pay(p, "b0", 30000, T); C.count(p, 30000, 0, T); p.bills[0].name = "Room"; C.undoPay(p, "b0"); eq([p.cash, p.bills[0].owed, p.log.length], [30000, 30000, 0]); });
t("pay that is late once keeps its day", function(){
  var p = P({ cash:0, next:{ date:"2027-01-01", was:"2026-12-31", dom:31, amt:100, sure:true, every:"month" } }); C.gotMoney(p, 100, true, "2027-01-01"); eq([p.next.date, p.next.was], ["2027-01-31", undefined]); });
t("a goal cannot take money that is not there", function(){ var p = P({ cash:4000, goals:[{ id:"g1", name:"x", target:9000, saved:0 }] }); eq([C.addToGoal(p, "g1", 9000, T), p.cash, p.goals[0].saved], [4000, 0, 4000]); });
t("using the app every day is not being away", function(){ var p = P({ cash:9000, cashOn:"2026-12-01", bills:[{ type:"rent", owed:3000 }] }); C.pay(p, "b0", 100, T); eq(C.checkIn(p, "2026-12-25"), ""); });
t("undo gives back exactly what was taken", function(){
  var p = P({ cash:10000, bills:[{ type:"rent", owed:40000 }] }), a = JSON.stringify(p.bills);
  C.pay(p, "b0", 40000, T); eq([p.cash, p.bills[0].owed, p.log.length], [0, 0, 1]);
  C.undoPay(p, "b0"); eq([JSON.stringify(p.bills), p.cash, p.log.length], [a, 10000, 0]); });
t("one-time bill never comes back", function(){
  var p = P({ cash:9000, bills:[{ type:"other", owed:4000 }] }); C.pay(p, "b0", 4000, T); C.roll(p, "2028-01-01"); eq(p.bills[0].owed, 0); });
t("three weeks away: paid it", function(){
  var p = P({ cash:42000, cashOn:"2026-12-01", bills:[{ type:"rent", owed:30000, due:"2026-12-04", every:"week" }] });
  eq(C.checkIn(p, T), "stale"); C.wasPaid(p, "b0", T); eq([p.bills[0].owed, p.bills[0].due, p.cash], [30000, "2026-12-25", 42000]); });
t("expected money arrives", function(){
  var p = P({ cash:5000, cashOn:T, next:{ date:"2026-12-18", amt:64000, sure:true, every:"2week" } });
  eq(C.checkIn(p, T), "pay"); C.gotMoney(p, 60000, true, T); eq([p.cash, p.next.date, C.checkIn(p, T)], [65000, "2027-01-01", ""]); });
t("boots by next month", function(){ eq(C.goalPlan({ target:6000, saved:0, by:"2027-01-19" }, T), { togo:6000, weeks:4, week:1500 }); });
t("almost there is not done", function(){ eq(C.goalPlan({ target:50000, saved:49800, by:"" }, T), { togo:200 }); });

t("damaged records still open", function(){
  [null, 5, "x", [], {}, { bills:[null, 3, { id:"a", owed:"NaN" }, { id:"a", type:"zzz", owed:500 }], goals:{}, next:null, log:[1], cash:-5 }].forEach(function(x){
    var p = C.normalize(x); C.roll(p, T); C.plan(p, T); eq(C.normalize(JSON.parse(JSON.stringify(p))), p); }); });
t("from version 3", function(){
  var p = C.fromV3({ v:3, income:{ mode:"steady", low:"" }, goals:[{ name:"Boots", target:60, saved:10.125 }], weeks:{ "2026-12-13":{ f:{ "money-in":"1" }, bills:{} },
    "2026-12-20":{ f:{ "money-in":"400" }, bills:{ checked:[0,2,8], owed:{ 0:"200", 2:"90", 8:"50" }, paid:{ 0:200.5 }, custom:[{ id:"c1", name:"Storage", owed:"45.50" }] } } } }, T);
  eq([p.cash, p.food, p.fromOld, p.bills.map(function(b){ return [b.type, b.name, b.owed]; }), p.goals[0].target], [20000, 9000, true, [["rent","",0],["debt","",5000],["other","Storage",4550]], 6000]);
  eq(C.checkIn(p, T), "moved"); });
t("from version 2, pay that changes", function(){
  var p = C.fromV3({ v:2, goals:[], weeks:{ "2026-12-20":{ mode:"varies", f:{ w1:"300", w2:"250", "ess-housing":"100", "ess-food":"40", "ess-health":"5" }, bills:{ checked:[1], owed:{ 1:"60" }, paid:{} } } } }, T);
  eq([p.cash, p.food, p.bills.map(function(b){ return [b.type, b.owed]; })], [25000, 4500, [["rent",10000],["power",6000]]]); });
t("empty version 3 starts fresh", function(){ eq(C.fromV3({ v:3, weeks:{}, goals:[] }, T).cash, null); });
if (m) t("every word is in both languages", function(){
  var S = vm.runInThisContext(html.match(/<script id="words">([\s\S]*?)<\/script>/)[1] + ";STR");
  (function same(a, b, at){ for (var k in a){ eq([at + k, typeof b[k], Array.isArray(a[k]) ? a[k].length : 0], [at + k, typeof a[k], Array.isArray(b[k]) ? b[k].length : 0]);
    if (typeof a[k] === "object") same(a[k], b[k], at + k + "."); } eq(Object.keys(a).length, Object.keys(b).length); })(S.en, S.es, ""); });
if (m) t("version matches the service worker", function(){
  eq(html.match(/VERSION = "([\d.]+)"/)[1], fs.readFileSync(path.join(__dirname, "../sw.js"), "utf8").match(/money-basics-v([\d.]+)/)[1]); });
console.log(n + " passed");
