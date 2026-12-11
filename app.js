// 1) PASTE YOUR FIREBASE CONFIG HERE (Project settings > Your apps > Web app)
const FIREBASE_CONFIG = {
  apiKey: "SECRET",
  authDomain: "my-first-firebase-app-ebf42.firebaseapp.com",
  projectId: "my-first-firebase-app-ebf42",
  storageBucket: "my-first-firebase-app-ebf42.firebasestorage.app",
  messagingSenderId: "374622742737",
  appId: "1:374622742737:web:a7c5d3b59c07b1cb05bdf0"
};

const $ = id => document.getElementById(id);
const peso = n => (n < 0 ? "-" : "") + "₱" + Math.abs(n).toLocaleString("en-PH", {maximumFractionDigits: 2});
const pad = n => String(n).padStart(2, "0");
const fmt = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const todayStr = () => fmt(new Date());
const nice = s => new Date(s + "T00:00").toLocaleDateString("en-PH", {weekday: "short", month: "short", day: "numeric"});

let S = {balance: 0, dues: [], log: []};
let db = null, ref = null, mode = "add";

// ---------- storage + sync ----------
function localSave(){ try { localStorage.setItem("mymoney", JSON.stringify(S)); } catch(e){} }
function save(){
  localSave();
  if (ref) ref.set(S).catch(e => { $("sync").textContent = "Sync error: " + e.message; });
  render();
}
function init(){
  try { S = JSON.parse(localStorage.getItem("mymoney")) || S; } catch(e){}
  const ok = !FIREBASE_CONFIG.apiKey.startsWith("PASTE");
  if (ok) {
    let code = localStorage.getItem("mymoney_code");
    if (!code) { code = (prompt("Enter your sync code (use the same one on every device):") || "").trim(); if (code) localStorage.setItem("mymoney_code", code); }
    if (code) {
      firebase.initializeApp(FIREBASE_CONFIG);
      db = firebase.firestore();
      ref = db.collection("budget").doc(code);
      ref.onSnapshot(snap => {
        if (snap.exists) { S = Object.assign({balance: 0, dues: [], log: []}, snap.data()); localSave(); }
        else ref.set(S);
        $("sync").textContent = "Synced";
        render();
      }, e => { $("sync").textContent = "Sync error: " + e.message; });
    }
  } else {
    $("sync").textContent = "Offline mode: this device only. Paste your Firebase config to sync.";
  }
  $("rng").value = (localStorage.getItem("mymoney_rng") || "30") === "0" ? "30" : (localStorage.getItem("mymoney_rng") || "30");
  fType();
  render();
}

// ---------- dues ----------
function occurrences(d){
  if (d.type === "once") return [d.date];
  const out = [], [y, m] = d.start.split("-").map(Number), n = d.months || 12;
  for (let i = 0; i < n; i++) {
    const first = new Date(y, m - 1 + i, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    first.setDate(Math.min(d.day, last));
    out.push(fmt(first));
  }
  return out;
}
function unpaid(all){
  const days = all ? 0 : parseInt(localStorage.getItem("mymoney_rng") || "30");
  const limit = new Date(); limit.setDate(limit.getDate() + days);
  const lim = days > 0 ? fmt(limit) : "9999-12-31", list = [];
  S.dues.forEach(d => occurrences(d).forEach(date => {
    if (!(d.paid && d.paid[date]) && date <= lim) list.push({d, date});
  }));
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

let showAll = false;
function toggleAll(){ showAll = !showAll; render(); }
function setRange(){ localStorage.setItem("mymoney_rng", $("rng").value); render(); }
function fType(){ const m = $("dt").value === "monthly"; $("f1").hidden = m; $("f2").hidden = !m; }
function addDue(){
  const name = $("dn").value.trim(), amount = parseFloat($("da").value);
  if (!name || !(amount > 0)) return alert("Enter a name and amount.");
  const old = editId ? S.dues.find(x => x.id === editId) : null;
  const d = {id: old ? old.id : "d" + Date.now(), name, amount, type: $("dt").value, paid: old ? (old.paid || {}) : {}};
  if (d.type === "once") {
    if (!$("dd").value) return alert("Pick the date.");
    d.date = $("dd").value;
  } else {
    const day = parseInt($("dday").value);
    if (!(day >= 1 && day <= 31) || !$("dsm").value) return alert("Enter the day and the starting month.");
    d.day = day; d.start = $("dsm").value; d.months = parseInt($("dmo").value) || 12;
  }
  if (old) S.dues[S.dues.indexOf(old)] = d; else S.dues.push(d);
  cancelEdit();
  save();
}
let editId = null;
function cancelEdit(){
  editId = null;
  ["dn", "da", "dd", "dday", "dsm", "dmo"].forEach(i => $(i).value = "");
  $("dt").value = "once"; fType();
  $("dform-title").textContent = "Add a due"; $("dsave").textContent = "Save due"; $("dcancel").hidden = true;
}
function editDue(id){
  const d = S.dues.find(x => x.id === id); if (!d) return;
  editId = id;
  $("dn").value = d.name; $("da").value = d.amount; $("dt").value = d.type; fType();
  if (d.type === "once") $("dd").value = d.date;
  else { $("dday").value = d.day; $("dsm").value = d.start; $("dmo").value = d.months; }
  $("dform-title").textContent = "Edit due"; $("dsave").textContent = "Update due"; $("dcancel").hidden = false;
  show("more"); window.scrollTo(0, 0);
}
function dueStats(d){
  const occ = occurrences(d), left = occ.filter(x => !(d.paid && d.paid[x]));
  return {total: occ.length, left: left.length, last: left.length ? left[left.length - 1] : null};
}
function pay(id, date){
  const d = S.dues.find(x => x.id === id); if (!d) return;
  d.paid = d.paid || {}; d.paid[date] = true;
  S.balance -= d.amount;
  S.log.unshift({t: Date.now(), kind: "due", amt: d.amount, note: d.name + " paid (due " + nice(date) + ")", id, date});
  save();
}
function delDue(id){
  if (!confirm("Delete this due and all its dates? Balance is not changed.")) return;
  S.dues = S.dues.filter(x => x.id !== id); save();
}

// ---------- add / spend ----------
function openAmt(m){
  mode = m;
  $("dtitle").textContent = m === "add" ? "Add balance" : "Spend today"; $("catwrap").hidden = m === "add";
  $("amt").value = ""; $("note").value = "";
  $("dlg").showModal(); setTimeout(() => $("amt").focus(), 50);
}
function saveAmt(){
  const a = parseFloat($("amt").value);
  if (!(a > 0)) return;
  const note = $("note").value.trim();
  if (mode === "add") { S.balance += a; S.log.unshift({t: Date.now(), kind: "add", amt: a, note: note || "Balance added"}); }
  else { S.balance -= a; S.log.unshift({t: Date.now(), kind: "spend", amt: a, note: note || "Spent", cat: $("cat").value}); }
  $("dlg").close(); save();
}
function undo(i){
  const e = S.log[i]; if (!e || !confirm("Undo this entry?")) return;
  if (e.kind === "add") S.balance -= e.amt; else S.balance += e.amt;
  if (e.kind === "due") { const d = S.dues.find(x => x.id === e.id); if (d && d.paid) delete d.paid[e.date]; }
  S.log.splice(i, 1); save();
}

// ---------- planning ----------
const addDays = (s, n) => { const d = new Date(s + "T00:00"); d.setDate(d.getDate() + n); return fmt(d); };
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00") - new Date(a + "T00:00")) / 864e5);
function salary(){
  const s = S.salary || {amount: 7000, days: [10, 25]};
  return {amount: +s.amount || 0, days: (s.days || []).map(Number).filter(n => n >= 1 && n <= 31)};
}
function paydays(to){
  const sal = salary(), t = todayStr(), out = [];
  if (!sal.amount || !sal.days.length) return out;
  const now = new Date();
  for (let i = 0; i < 24; i++) {
    const first = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    sal.days.forEach(day => { const dt = new Date(first.getFullYear(), first.getMonth(), Math.min(day, last)); const s = fmt(dt); if (s > t && s <= to) out.push(s); });
  }
  return [...new Set(out)].sort();
}
function horizon(list){
  const t = todayStr(), lastDue = list.length ? list[list.length - 1].date : t, p90 = addDays(t, 90);
  return lastDue > p90 ? lastDue : p90;
}
function forecast(list, hz){
  const ev = list.map(x => ({kind: "due", d: x.d, date: x.date}));
  paydays(hz).forEach(date => ev.push({kind: "pay", date}));
  ev.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === "pay" ? -1 : 1));
  let bal = S.balance; const amt = salary().amount;
  ev.forEach(e => { bal += e.kind === "pay" ? amt : -e.d.amount; e.after = bal; });
  return ev;
}
function saveSalary(){
  const amount = parseFloat($("sal-amt").value) || 0;
  const days = $("sal-days").value.split(",").map(x => parseInt(x)).filter(n => n >= 1 && n <= 31);
  S.salary = {amount, days}; save();
}
function renderPlan(hz){
  const t = todayStr(), all = unpaid(true), sal = salary(), pd = paydays(addDays(hz, 40));
  const box = $("plan"); box.innerHTML = "";
  const line = (html, cls) => { const d = document.createElement("div"); d.className = cls || ""; d.innerHTML = html; d.style.marginBottom = "8px"; box.append(d); };
  if (!pd.length) { line("Set your salary below to see the plan.", "sub"); return; }
  const next = pd[0], n = Math.max(1, daysBetween(t, next));
  const before = all.filter(x => x.date < next).reduce((s, x) => s + x.d.amount, 0);
  const free = S.balance - before, per = free / n;
  if (free >= 0) line("Safe to spend: <b style='font-size:24px'>" + peso(Math.floor(per)) + "</b> per day<div class='sub'>Until " + nice(next) + " (" + n + " days). Balance " + peso(S.balance) + " minus dues " + peso(before) + " = " + peso(free) + ".</div>");
  else line("<b class='neg' style='font-size:24px'>Short " + peso(-free) + " before " + nice(next) + "</b><div class='sub'>Balance " + peso(S.balance) + ", dues before payday " + peso(before) + ". Nothing is safe to spend.</div>");
  const rows = pd.filter(p => p <= hz).slice(0, 6);
  if (rows.length) line("<b>Per payday</b> <span class='sub'>(salary " + peso(sal.amount) + ")</span>");
  rows.forEach(p => {
    const i = pd.indexOf(p), nx = pd[i + 1];
    const need = all.filter(x => x.date >= p && (!nx || x.date < nx)).reduce((s, x) => s + x.d.amount, 0);
    const pct = sal.amount ? Math.round(need / sal.amount * 100) : 0, rest = sal.amount - need;
    line(nice(p) + ": dues " + peso(need) + " (" + pct + "%), left " + "<b class='" + (rest < 0 ? "neg" : "") + "'>" + peso(rest) + "</b>", "sub");
  });
}

// ---------- render ----------
function render(){
  const t = todayStr();
  const b = $("bal"); {
    const p = Math.abs(S.balance).toFixed(2).split("."), ip = (S.balance < 0 ? "-" : "") + "₱" + Number(p[0]).toLocaleString("en-PH"), dp = "." + p[1], key = ip + dp;
    if (b.dataset.v !== key) { b.dataset.v = key; b.innerHTML = "<span></span><small></small>"; scramble(b.firstChild, ip, 900); scramble(b.lastChild, dp, 900); }
    b.className = "big" + (S.balance < 0 ? " neg" : "");
  }
  const list = unpaid(true), total = list.reduce((s, x) => s + x.d.amount, 0), left = S.balance - total;
  const hz = horizon(list), fc = forecast(list, hz), neg = fc.find(e => e.after < 0);
  $("after").innerHTML = "Unpaid dues: <b>" + peso(total) + "</b><br>Left after paying all, no new salary: <b class='" + (left < 0 ? "neg" : "") + "'>" + peso(left) + "</b>" +
    "<br>" + (neg ? "First goes negative: <b class='neg'>" + nice(neg.date) + " (" + peso(neg.after) + ")</b>" : "With expected salary you stay above zero.");
  renderPlan(hz);
  renderStats();
  renderSoon(list); renderDebt(list); renderRecap();
  if (document.activeElement.id !== "sal-amt" && document.activeElement.id !== "sal-days") { $("sal-amt").value = salary().amount; $("sal-days").value = salary().days.join(", "); }

  const tl = S.log.filter(e => fmt(new Date(e.t)) === t && e.kind !== "add");
  const spent = tl.filter(e => e.kind === "spend").reduce((s, e) => s + e.amt, 0);
  const dp = tl.filter(e => e.kind === "due").reduce((s, e) => s + e.amt, 0);
  $("today").textContent = "Out today: " + peso(spent + dp) + " (spent " + peso(spent) + " + dues paid " + peso(dp) + ")";

  const box = $("dues"); box.innerHTML = "";
  if (!list.length) box.innerHTML = "<div class='sub'>No dues. Add one below.</div>";
  const monthTotal = {};
  list.forEach(x => { const k = x.date.slice(0, 7); monthTotal[k] = (monthTotal[k] || 0) + x.d.amount; });
  let curMonth = "";
  const rd = parseInt(localStorage.getItem("mymoney_rng")) || 30;
  const cut = showAll ? "9999-12-31" : addDays(t, rd);
  const shown = fc.filter(x => x.date <= cut), hidden = fc.length - shown.length;
  shown.forEach(x => {
    const mk = x.date.slice(0, 7);
    if (mk !== curMonth) {
      curMonth = mk;
      const hd = document.createElement("div"); hd.className = "sub"; hd.style.cssText = "margin-top:16px;font-weight:bold";
      hd.textContent = new Date(mk + "-01T00:00").toLocaleDateString("en-PH", {month: "long", year: "numeric"}) + " | dues " + peso(monthTotal[mk] || 0);
      box.append(hd);
    }
    const r = document.createElement("div"); r.className = "item";
    const l = document.createElement("div");
    const late = x.kind === "due" && x.date < t;
    l.innerHTML = "<b></b><div class='sub'></div><div class='sub'></div>";
    const [c1, c2, c3] = l.children;
    if (x.kind === "pay") {
      c1.textContent = "(+) Salary expected " + peso(salary().amount); c1.style.color = "var(--gr)";
    } else {
      c1.textContent = "(-) " + x.d.name + " " + peso(x.d.amount);
    }
    c2.textContent = (late ? "Overdue " : "") + nice(x.date); if (late) c2.className += " late";
    c3.textContent = "Balance after: " + peso(x.after); if (x.after < 0) c3.className += " late";
    r.append(l);
    if (x.kind === "due") {
      const bt = document.createElement("button"); bt.className = "bs"; bt.textContent = "Paid";
      bt.onclick = () => pay(x.d.id, x.date); r.append(bt);
    }
    box.append(r);
  });
  if (hidden > 0 || showAll) {
    const sb = document.createElement("button"); sb.className = "bx"; sb.style.cssText = "width:100%;margin-top:16px";
    sb.textContent = showAll ? "Show less" : "Show all (" + hidden + " more)";
    sb.onclick = toggleAll; box.append(sb);
  }

  const m = $("manage"); m.innerHTML = "";
  if (!S.dues.length) m.innerHTML = "<div class='sub'>Nothing yet.</div>";
  S.dues.forEach(d => {
    const r = document.createElement("div"); r.className = "item";
    const l = document.createElement("div");
    l.innerHTML = "<b></b><div class='sub'></div><div class='sub'></div>";
    l.children[0].textContent = d.name + " " + peso(d.amount);
    l.children[1].textContent = d.type === "once" ? "One day: " + nice(d.date) : "Day " + d.day + " monthly, from " + d.start + ", " + d.months + " months";
    const ds = dueStats(d);
    l.children[2].textContent = ds.left ? ds.left + " of " + ds.total + " left, ends " + full(ds.last) : "All paid";
    const be = document.createElement("button"); be.className = "bx"; be.textContent = "Edit"; be.onclick = () => editDue(d.id);
    const bt = document.createElement("button"); bt.className = "bx"; bt.textContent = "Delete";
    bt.onclick = () => delDue(d.id);
    const bw = document.createElement("div"); bw.className = "row"; bw.append(be, bt);
    r.append(l, bw); m.append(r);
  });

  const lg = $("log"); lg.innerHTML = "";
  if (!S.log.length) lg.innerHTML = "<div class='sub'>Nothing yet.</div>";
  S.log.slice(0, 60).forEach((e, i) => {
    const r = document.createElement("div"); r.className = "item";
    const l = document.createElement("div");
    l.innerHTML = "<b></b><div class='sub'></div>";
    l.firstChild.textContent = (e.kind === "add" ? "(+) " : "(-) ") + peso(e.amt);
    l.firstChild.style.color = e.kind === "add" ? "var(--gr)" : "var(--rd)";
    l.lastChild.textContent = e.note + (e.cat ? " (" + e.cat + ")" : "") + " | " + new Date(e.t).toLocaleString("en-PH", {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});
    const bt = document.createElement("button"); bt.className = "bx"; bt.textContent = "Undo";
    bt.onclick = () => undo(i);
    r.append(l, bt); lg.append(r);
  });
}
// count-up with random digits that settle left to right on the real number
function scramble(el, final, ms){
  if (!el) return;
  const id = el._sc = {};
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = final; return; }
  const raf = window.requestAnimationFrame || (f => setTimeout(() => f(performance.now()), 16));
  const t0 = performance.now();
  (function tick(now){
    if (el._sc !== id) return;
    const p = Math.min(1, (now - t0) / ms), n = final.length; let out = "";
    for (let i = 0; i < n; i++) { const ch = final[i]; out += /\d/.test(ch) && i / n >= p ? Math.floor(Math.random() * 10) : ch; }
    el.textContent = p < 1 ? out : final;
    if (p < 1) raf(tick);
  })(t0);
}
const CATS = {Food: "#ffab76", Transport: "#8ccdf0", Bills: "#b57bee", Shopping: "#a8ed8a", Fun: "#e5e89a", Other: "#8b9096"};
let per = "month", spinNext = false;
function show(v){ ["home", "stats", "more"].forEach(x => { $("v-" + x).hidden = x !== v; $("n-" + x).className = x === v ? "on" : ""; }); if (v === "stats") { spinNext = true; renderStats(); } }
function pane(n){ $("dues-pane").hidden = n !== "dues"; $("log-pane").hidden = n !== "log"; $("t-dues").className = n === "dues" ? "on" : ""; $("t-log").className = n === "log" ? "on" : ""; }
function setPer(p){ per = p; spinNext = true; renderStats(); }
function renderStats(){
  const t = todayStr(); let from, label;
  if (per === "week") { from = addDays(t, -6); label = "Last 7 days"; }
  else if (per === "quarter") { from = addDays(t, -89); label = "Last 3 months"; }
  else { from = t.slice(0, 8) + "01"; label = new Date().toLocaleDateString("en-PH", {month: "long", year: "numeric"}); }
  ["week", "month", "quarter"].forEach(p => $("p-" + p).className = p === per ? "on" : "");
  $("pl").textContent = label;
  const sums = {}; let total = 0;
  S.log.forEach(e => {
    if (e.kind === "add") return;
    const d = fmt(new Date(e.t)); if (d < from || d > t) return;
    const c = e.kind === "due" ? "Bills" : (CATS[e.cat] ? e.cat : "Other");
    sums[c] = (sums[c] || 0) + e.amt; total += e.amt;
  });
  const R = 110, C = 2 * Math.PI * R, SW = 20, GAP = SW + 6, MIN = GAP + 4;
  const cats = Object.keys(CATS).filter(c => sums[c] > 0);
  let alloc = cats.map(c => Math.max(sums[c] / total * C, MIN));
  const sc = C / alloc.reduce((s, x) => s + x, 0); alloc = alloc.map(x => x * sc);
  let off = 0, svg = "";
  cats.forEach((c, i) => {
    const len = Math.max(0.1, alloc[i] - GAP);
    svg += '<circle cx="150" cy="150" r="' + R + '" fill="none" stroke="' + CATS[c] + '" stroke-width="' + SW + '" stroke-linecap="round" stroke-dasharray="' + len + " " + (C - len) + '" stroke-dashoffset="' + (-(off + GAP / 2)) + '" transform="rotate(-90 150 150)"/>';
    off += alloc[i];
  });
  const sp = spinNext; spinNext = false;
  const txt = total >= 1000 ? "₱" + (total / 1000).toFixed(1) + "K" : peso(total);
  $("donut").innerHTML = '<g class="' + (sp ? "spin" : "") + '">' + svg + "</g>" + '<text x="150" y="165" text-anchor="middle" fill="#f2f2f2" font-size="40" font-weight="bold">' + txt + "</text>";
  $("legend").innerHTML = Object.keys(CATS).map(c => '<div><i style="background:' + CATS[c] + '"></i>' + c + "<b>" + peso(sums[c] || 0) + "</b></div>").join("");
  if (sp) { scramble($("donut").querySelector("text"), txt, 1000); $("legend").querySelectorAll("b").forEach(e => scramble(e, e.textContent, 1000)); }
}
// ---------- due soon, debt-free, weekly recap ----------
const full = s => new Date(s + "T00:00").toLocaleDateString("en-PH", {month: "short", day: "numeric", year: "numeric"});
const short = s => new Date(s + "T00:00").toLocaleDateString("en-PH", {month: "short", day: "numeric"});
function renderSoon(list){
  const t = todayStr(), lim = addDays(t, 1), items = list.filter(x => x.date <= lim), box = $("soon");
  box.hidden = !items.length; box.innerHTML = "";
  if (!items.length) return;
  const h = document.createElement("div"); h.className = "sub"; h.textContent = "Due soon"; box.append(h);
  items.forEach(x => {
    const r = document.createElement("div"); r.className = "item"; r.style.borderTop = "0";
    const l = document.createElement("div"); l.innerHTML = "<b></b><div class='sub'></div>";
    l.firstChild.textContent = x.d.name + " " + peso(x.d.amount);
    const tag = x.date < t ? "Overdue since " + nice(x.date) : x.date === t ? "Due today" : "Due tomorrow";
    l.lastChild.textContent = tag; if (x.date < t) l.lastChild.className += " late";
    const bt = document.createElement("button"); bt.className = "bs"; bt.textContent = "Paid"; bt.onclick = () => pay(x.d.id, x.date);
    r.append(l, bt); box.append(r);
  });
}
function renderDebt(list){
  const box = $("debt"); let total = 0, paid = 0;
  S.dues.forEach(d => { const o = occurrences(d); total += o.length; paid += o.filter(x => d.paid && d.paid[x]).length; });
  if (!total) { box.innerHTML = "<div class='sub'>Debt-free countdown</div><div class='sub'>Add your dues to see the finish line.</div>"; return; }
  const left = list.length, sum = list.reduce((s, x) => s + x.d.amount, 0), pct = Math.round(paid / total * 100);
  const bar = "<div style='height:8px;border-radius:999px;background:var(--bg);margin-top:8px'><div style='height:8px;border-radius:999px;background:var(--gr);width:" + pct + "%'></div></div><div class='sub' style='margin-top:8px'>Paid " + paid + " of " + total + " payments (" + pct + "%)</div>";
  if (!left) { box.innerHTML = "<div class='sub'>Debt-free countdown</div><div style='font-size:24px;font-weight:bold'>All dues paid</div>" + bar; return; }
  const last = list[list.length - 1].date, dl = Math.max(0, daysBetween(todayStr(), last));
  box.innerHTML = "<div class='sub'>Debt-free countdown</div><div style='font-size:24px;font-weight:bold'>" + left + " payment" + (left > 1 ? "s" : "") + " left</div><div class='sub'>" + peso(sum) + " total. Last due " + full(last) + ", " + dl + " days to go.</div>" + bar;
}
let forceRecap = false;
function showRecap(){ forceRecap = true; show("home"); renderRecap(); window.scrollTo(0, 0); }
function closeRecap(){ forceRecap = false; localStorage.setItem("mymoney_recap", todayStr()); renderRecap(); }
function week(from, to){
  const r = {spent: 0, dues: 0, added: 0, cats: {}};
  S.log.forEach(e => {
    const d = fmt(new Date(e.t)); if (d < from || d > to) return;
    if (e.kind === "add") r.added += e.amt;
    else { const c = e.kind === "due" ? "Bills" : (CATS[e.cat] ? e.cat : "Other"); r[e.kind === "due" ? "dues" : "spent"] += e.amt; r.cats[c] = (r.cats[c] || 0) + e.amt; }
  });
  return r;
}
function renderRecap(){
  const box = $("recap"), t = todayStr(), dow = new Date(t + "T00:00").getDay();
  if (!forceRecap && (dow !== 1 || localStorage.getItem("mymoney_recap") === t)) { box.hidden = true; return; }
  const mon = addDays(t, -((dow + 6) % 7)), a = addDays(mon, -7), b = addDays(mon, -1);
  const cur = week(a, b), prev = week(addDays(mon, -14), addDays(mon, -8));
  const tot = cur.spent + cur.dues, ptot = prev.spent + prev.dues, diff = tot - ptot;
  const cmp = ptot ? peso(Math.abs(diff)) + (diff <= 0 ? " less" : " more") + " than the week before." : "No data for the week before.";
  const top = Object.keys(cur.cats).sort((x, y) => cur.cats[y] - cur.cats[x])[0];
  box.hidden = false;
  box.innerHTML = "<div class='sub'>Weekly recap, " + short(a) + " to " + short(b) + "</div><div style='font-size:24px;font-weight:bold'>Out " + peso(tot) + "</div><div class='sub'>" + cmp + "</div><div class='sub' style='margin-top:8px'>Spent " + peso(cur.spent) + ", dues paid " + peso(cur.dues) + ", added " + peso(cur.added) + (top ? ". Top: " + top + " " + peso(cur.cats[top]) : "") + ".</div>";
  const bt = document.createElement("button"); bt.className = "bx"; bt.style.marginTop = "8px"; bt.textContent = "Close"; bt.onclick = closeRecap; box.append(bt);
}
init();
