// Add your Supabase project URL and anon/public key below.
const SUPABASE_URL = "https://wuzxmakyjgviclbfuskr.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable__SG6SrJInI-f83Bb5iU3Nw_jzA0YqIN";
let db = null, currentUser = null, items = [], movements = [], gasolineMovements = [], deliveryRequests = [], authMode = "signin", currentRole = "user", toastTimer;

const $ = id => document.getElementById(id);
const DEPARTMENTS = ["Housekeeping", "F&B", "Kitchen", "Admin", "Front Office", "Leisure", "Engineering"];
const UOM_OPTIONS = ["pcs", "pack", "box", "roll", "bottle", "bar", "tub", "can", "kg", "sack", "tray", "liter", "gal", "jar"];
function setTheme(theme){
 const isDark=theme==="dark";
 document.documentElement.dataset.theme=isDark?"dark":"light";
 const button=$("themeToggle");
 button.setAttribute("aria-pressed",String(isDark));
 button.setAttribute("aria-label",isDark?"Switch to light mode":"Switch to dark mode");
 button.innerHTML=isDark?'<span aria-hidden="true">☀</span> Light mode':'<span aria-hidden="true">☾</span> Dark mode';
}
setTheme(localStorage.getItem("elmar-theme")||"light");
 $("themeToggle").addEventListener("click",()=>{
  const theme=document.documentElement.dataset.theme==="dark"?"light":"dark";
  setTheme(theme);
  localStorage.setItem("elmar-theme",theme);
 });
const today = () => new Date().toISOString().slice(0,10);
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmtDate = value => value ? new Date(value+"T00:00:00").toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}) : "—";
function notify(message,error=false){const el=$("toast");el.textContent=message;el.className="toast show"+(error?" error":"");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className="toast",3000)}
function itemExpiryDate(item){const receiptDates=movements.filter(movement=>movement.item_id===item.id&&movement.movement_type==="in"&&!movement.expiry_na&&movement.expiry_date).map(movement=>movement.expiry_date).sort();const todayDate=today();const upcoming=receiptDates.find(date=>date>=todayDate);if(upcoming)return upcoming;if(receiptDates.length)return receiptDates[receiptDates.length-1];return item.expiry_na?null:item.expiry_date||null}
function expiryStatus(item){const expiryDate=itemExpiryDate(item);if(!expiryDate)return {key:"na",label:"N/A",cls:"status-neutral"};const diff=Math.ceil((new Date(expiryDate+"T00:00:00")-new Date(today()+"T00:00:00"))/86400000);if(diff<0)return {key:"expired",label:"Expired",cls:"status-danger"};if(diff<=60)return {key:"soon",label:diff===0?"Expires today":`In ${diff} days`,cls:"status-warn"};return {key:"active",label:"Valid",cls:"status-ok"}}
function itemName(id){return items.find(x=>x.id===id)?.name||"Deleted item"}
function itemCell(item){return `<div class="item-cell"><div class="item-thumb">${escapeHtml((item.name||"?").slice(0,1).toUpperCase())}</div><div><strong>${escapeHtml(item.name)}</strong><small>Rack ${escapeHtml(item.category||"?")}</small></div></div>`}
function stockStatus(item){const quantity=Number(item.quantity||0),threshold=Number(item.reorder_level||0);if(quantity<=0)return {key:"out",label:"Out of stock",cls:"status-danger"};if(quantity<=threshold)return {key:"low",label:"Low stock",cls:"status-warn"};return {key:"in",label:"In stock",cls:"status-ok"}}
function compareExpiryNearest(a,b){const dateA=itemExpiryDate(a),dateB=itemExpiryDate(b);if(!dateA&&!dateB)return 0;if(!dateA)return 1;if(!dateB)return -1;const todayDate=today();const distanceA=Math.abs(new Date(dateA+"T00:00:00")-new Date(todayDate+"T00:00:00")),distanceB=Math.abs(new Date(dateB+"T00:00:00")-new Date(todayDate+"T00:00:00"));return distanceA-distanceB||dateA.localeCompare(dateB)}
function empty(message){return `<div class="empty-state">${message}</div>`}
function showAuth(){ $("authView").classList.remove("hidden");$("appView").classList.add("hidden")}
function applyRolePermissions(){
 const isAdmin=currentRole==="admin";
 document.body.dataset.role=currentRole;
 $("userRoleLabel").textContent=isAdmin?"Administrator":"Read only";
 document.querySelectorAll("[data-admin-only]").forEach(button=>button.classList.toggle("hidden",!isAdmin));
}
async function loadCurrentRole(){
 try{
  const {data,error}=await db.from("user_roles").select("role").eq("user_id",currentUser.id).maybeSingle();
  if(error)throw error;
  currentRole=data?.role==="admin"?"admin":"user";
 }catch(error){
  currentRole="user";
  notify("Could not verify access role. Read-only access is enabled: "+error.message,true);
 }
 applyRolePermissions();
}
async function showApp(){currentRole="user";applyRolePermissions();$("authView").classList.add("hidden");$("appView").classList.remove("hidden");$("userName").textContent=currentUser.user_metadata?.full_name||currentUser.email.split("@")[0];$("userAvatar").textContent=$("userName").textContent.slice(0,1).toUpperCase();navigate("dashboard");await loadCurrentRole();await loadData()}
async function init(){
  if(SUPABASE_URL.startsWith("YOUR_")||SUPABASE_ANON_KEY.startsWith("YOUR_")){showAuth();$("authDescription").textContent="Connect your Supabase project to start using your inventory workspace.";return}
  db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
  const {data:{session}}=await db.auth.getSession();
  if(session){currentUser=session.user;showApp()}else showAuth();
  db.auth.onAuthStateChange((_event,session)=>{if(session){currentUser=session.user;showApp()}else{currentUser=null;showAuth()}});
}
function setAuthMode(mode){authMode=mode;const signup=mode==="signup";$("nameField").classList.toggle("hidden",!signup);$("fullName").required=signup;$("authEyebrow").textContent=signup?"GET STARTED":"WELCOME BACK";$("authTitle").textContent=signup?"Create your account":"Sign in to your account";$("authDescription").textContent=signup?"Create an account to access inventory. New accounts are read-only unless promoted to admin.":"Enter your details to access your inventory.";$("authSubmit").innerHTML=signup?'Create account <span>→</span>':'Sign in <span>→</span>';$("switchText").textContent=signup?"Already have an account?":"Don't have an account?";$("switchAuth").textContent=signup?"Sign in":"Create account"}
$("switchAuth").addEventListener("click",()=>setAuthMode(authMode==="signin"?"signup":"signin"));
$("authForm").addEventListener("submit",async e=>{e.preventDefault();if(!db)return notify("Please configure Supabase first.",true);const email=$("email").value,password=$("password").value;const btn=$("authSubmit");btn.disabled=true;try{if(authMode==="signup"){const {data,error}=await db.auth.signUp({email,password,options:{data:{full_name:$("fullName").value}}});if(error)throw error;if(!data.session)notify("Account created. Check your email to confirm, then sign in.");else notify("Account created successfully.");}else{const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error;}}catch(err){notify(err.message,true)}finally{btn.disabled=false}});
$("signOut").addEventListener("click",async()=>{await db.auth.signOut();showAuth()});

async function loadData(){
 if(!db||!currentUser)return;
 try{
  const [a,b]=await Promise.all([db.from("items").select("*").order("created_at",{ascending:false}),db.from("stock_movements").select("*").order("created_at",{ascending:false})]);
  if(a.error)throw a.error;if(b.error)throw b.error;items=a.data||[];movements=b.data||[];try{const gas=await db.from("gasoline_movements").select("*").order("created_at",{ascending:false});if(gas.error)throw gas.error;gasolineMovements=gas.data||[]}catch(gasError){gasolineMovements=[];notify("Gasoline history is unavailable. Run the latest supabase_schema.sql: "+gasError.message,true)}try{const deliveries=await db.from("delivery_requests").select("*").order("expected_delivery_date",{ascending:true});if(deliveries.error)throw deliveries.error;deliveryRequests=deliveries.data||[]}catch(deliveryError){deliveryRequests=[];notify("Delivery tracking is unavailable. Run the latest supabase_schema.sql: "+deliveryError.message,true)}renderAll();
 }catch(err){notify("Could not load data: "+err.message,true)}
}
function renderAll(){renderDashboard();renderItems();renderMovements();renderLabels();renderGasoline();renderDeliveries();populateMovementItems()}
function gasolineLiters(value){return new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(Number(value)||0)+" L"}
function renderGasoline(){
 const totalIn=gasolineMovements.filter(m=>m.movement_type==="in").reduce((sum,m)=>sum+Number(m.liters),0),totalOut=gasolineMovements.filter(m=>m.movement_type==="out").reduce((sum,m)=>sum+Number(m.liters),0),balance=Math.max(0,totalIn-totalOut),total=totalIn+totalOut,inShare=total?totalIn/total*100:50;
 const pieStyle=total?"conic-gradient(#159b72 0 "+inShare+"%, #e58a35 "+inShare+"% 100%)":"conic-gradient(#e8ebf1 0 100%)",low=balance<1500;
 ["gasolinePie","gasolineModalPie"].forEach(id=>{const pie=$(id);if(pie)pie.style.background=pieStyle});
 $("gasolineBalance").textContent=gasolineLiters(balance);$("gasolineBalanceBadge").textContent=gasolineLiters(balance)+" / 6,000 L";$("gasolineTotalIn").textContent=gasolineLiters(totalIn);$("gasolineTotalOut").textContent=gasolineLiters(totalOut);$("gasolinePieTotal").textContent=gasolineLiters(balance);
 $("gasolineModalBalance").textContent=gasolineLiters(balance)+" / 6,000 L";$("gasolineModalPieTotal").textContent=gasolineLiters(balance);$("gasolineLowStatus").className="status "+(low?"status-danger":"status-ok");$("gasolineLowStatus").textContent=low?"Low stock · Below 1,500 L":"Stock level normal";
 $("gasolineHistory").innerHTML=gasolineMovements.length?`<table><thead><tr><th>DATE</th><th>TYPE</th><th>LITERS</th><th>NOTE</th></tr></thead><tbody>${gasolineMovements.map(m=>`<tr><td>${new Date(m.created_at).toLocaleString()}</td><td><span class="status ${m.movement_type==="in"?"status-ok":"status-warn"}">${m.movement_type==="in"?"Gasoline in":"Gasoline out"}</span></td><td>${gasolineLiters(m.liters)}</td><td>${escapeHtml(m.notes||"—")}</td></tr>`).join("")}</tbody></table>`:empty("No gasoline transactions recorded yet.");
}
function openGasoline(){renderGasoline();$("gasolineModal").classList.remove("hidden")}
function deliveryReasonLabel(reason){return ({damaged:"Damaged item",short:"Supplier short shipment",na:"N/A",other:"Other",near_expiry:"Near expiry",dented:"Dented stocks",wrong_brand:"Wrong brand",wrong_uom:"Wrong UOM",burst:"Burst stocks",not_in_po:"Not in P.O.",wrong_description:"Wrong description"})[reason]||""}
function renderDeliveries(){
 const filter=$("deliveryStatusFilter").value,search=$("deliverySearch").value.trim().toLowerCase();
 const list=deliveryRequests.filter(request=>{const notes=[deliveryReasonLabel(request.incomplete_reason),request.delivery_notes||""].join(" ").toLowerCase();return (!filter||request.status===filter)&&(!search||(request.item_name+" "+request.uom+" "+notes+" "+request.status).toLowerCase().includes(search))}).slice().sort((a,b)=>a.expected_delivery_date.localeCompare(b.expected_delivery_date));
 const rows=list.map(request=>{
  const remaining=Number(request.remaining_quantity??(request.status==="requested"?request.quantity:0));
  const statusText=request.status==="delivered"?"Delivered":request.status==="incomplete"?"Incomplete · "+remaining.toLocaleString(undefined,{maximumFractionDigits:2})+" remaining":"Requested";
  const statusClass=request.status==="delivered"?"status-ok":request.status==="incomplete"?"status-danger":"status-warn";
  const notes=[deliveryReasonLabel(request.incomplete_reason),request.delivery_notes||""].filter(Boolean).join(" · ");
  const action=currentRole==="admin"&&request.status!=="delivered"?'<td><button class="mini-btn" data-incomplete-delivery="'+request.id+'">Incomplete</button></td>':currentRole==="admin"?'<td>—</td>':"";
  return '<tr><td><strong>'+escapeHtml(request.item_name)+'</strong></td><td>'+Number(request.quantity).toLocaleString(undefined,{maximumFractionDigits:2})+'</td><td>'+escapeHtml(request.uom)+'</td><td>'+fmtDate(request.requested_date)+'</td><td>'+fmtDate(request.expected_delivery_date)+'</td><td><span class="status '+statusClass+'">'+statusText+'</span></td><td class="delivery-notes-cell">'+escapeHtml(notes||"—")+'</td>'+action+'</tr>';
 });
 const header='<table><thead><tr><th>ITEM</th><th>QUANTITY</th><th>UOM</th><th>DATE REQUESTED</th><th>EXPECTED DELIVERY</th><th>STATUS</th><th>NOTES</th>'+(currentRole==="admin"?"<th>ACTION</th>":"")+'</tr></thead><tbody>';
 $("deliveriesTable").innerHTML=list.length?header+rows.join("")+"</tbody></table>":empty(search?"No matching delivery requests.":filter==="delivered"?"No delivered requests.":filter==="incomplete"?"No incomplete deliveries.":filter==="requested"?"No requested deliveries.":"No delivery requests yet.");
}
function openDeliveryRequest(){if(currentRole!=="admin")return notify("Only administrators can add delivery requests.",true);$("deliveryForm").reset();$("deliveryRequestedDate").value=today();$("deliveryExpectedDate").value=today();$("deliveryExpectedDate").min=today();$("deliveryModal").classList.remove("hidden")}
function openIncompleteDelivery(id){const request=deliveryRequests.find(item=>item.id===id);if(!request||request.status==="delivered")return;$("deliveryIncompleteForm").reset();$("deliveryIncompleteId").value=request.id;$("deliveryIncompleteSummary").textContent="Requested: "+Number(request.quantity).toLocaleString(undefined,{maximumFractionDigits:2})+" "+request.uom;$("deliveryRemainingQuantity").max=request.quantity;$("deliveryRemainingQuantity").value=request.remaining_quantity??request.quantity;$("deliveryReason").value=request.incomplete_reason||"";$("deliveryNotes").value=request.delivery_notes||"";$("deliveryIncompleteModal").classList.remove("hidden")}
function renderDashboard(){
 $("statItems").textContent=items.length;$("statLow").textContent=items.filter(x=>Number(x.quantity)>0&&Number(x.quantity)<=Number(x.reorder_level||0)).length;$("statInStock").textContent=items.filter(x=>Number(x.quantity)>Number(x.reorder_level||0)).length;$("statOutStock").textContent=items.filter(x=>Number(x.quantity)<=0).length;$("statExpired").textContent=items.filter(x=>expiryStatus(x).key==="expired").length;
 const recent=items.slice(0,5),noItemsMessage=currentRole==="admin"?"No items yet. Add your first inventory item.":"No inventory items to display."; $("recentItems").innerHTML=recent.length?`<table><thead><tr><th>ITEM</th><th>QUANTITY</th><th>EXPIRY</th><th>STATUS</th></tr></thead><tbody>${recent.map(x=>{let st=expiryStatus(x);return `<tr><td>${itemCell(x)}</td><td>${x.quantity} ${escapeHtml(x.uom||"pcs")}</td><td>${x.expiry_na?"N/A":fmtDate(x.expiry_date)}</td><td><span class="status ${st.cls}">${st.label}</span></td></tr>`}).join("")}</tbody></table>`:empty(noItemsMessage);
 const exp=items.filter(x=>["expired","soon"].includes(expiryStatus(x).key)).sort(compareExpiryNearest).slice(0,6);
 $("expiryList").innerHTML=exp.length?exp.map(x=>`<div class="expiry-row"><div><strong>${escapeHtml(x.name)}</strong><small>Rack ${escapeHtml(x.category||"?")}</small></div><span class="expiry-date">${expiryStatus(x).key==="expired"?"Expired":fmtDate(itemExpiryDate(x))}</span></div>`).join(""):empty("You're all clear. No upcoming expirations.");
 renderDepartmentCharts();
}
function weekStart(date){const monday=new Date(date);monday.setHours(0,0,0,0);monday.setDate(monday.getDate()-((monday.getDay()+6)%7));return monday}
function dateKey(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`}
function renderDepartmentCharts(){
 const currentWeek=weekStart(new Date()),weeks=Array.from({length:8},(_,index)=>{const date=new Date(currentWeek);date.setDate(date.getDate()-(7*(7-index)));return date});
 const totals=Object.fromEntries(DEPARTMENTS.map(department=>[department,Array(8).fill(0)]));
 movements.forEach(movement=>{
  if(movement.movement_type!=="out")return;
  const department=movement.department||items.find(item=>item.id===movement.item_id)?.category;
  const date=new Date(`${movement.movement_date}T00:00:00`);
  if(!DEPARTMENTS.includes(department)||Number.isNaN(date.getTime()))return;
  const start=weekStart(date),index=Math.round((start-weeks[0])/604800000);
  if(index>=0&&index<8)totals[department][index]+=Number(movement.quantity)||0;
 });
 $("departmentCharts").innerHTML=DEPARTMENTS.map(department=>{
  const values=totals[department],max=Math.max(...values,1),points=values.map((value,index)=>({x:32+(index*34),y:74-(value/max*55)}));
  const path=points.map((point,index)=>`${index?"L":"M"}${point.x},${point.y.toFixed(1)}`).join(" ");
  const labels=weeks.map(date=>date.toLocaleDateString(undefined,{month:"short",day:"numeric"}));
  const pointsSvg=points.map(point=>`<circle cx="${point.x}" cy="${point.y.toFixed(1)}" r="3" class="chart-point"/>`).join("");
  const weekLabels=labels.map((label,index)=>`<text x="${points[index].x}" y="98" text-anchor="middle">${label}</text>`).join("");
  return `<article class="department-chart"><div class="department-chart-heading"><h4>${escapeHtml(department)}</h4><strong>${values.reduce((sum,value)=>sum+value,0)} qty</strong></div><svg viewBox="0 0 300 108" role="img" aria-label="${escapeHtml(department)} weekly stock-out quantities: ${values.join(", ")}"><line x1="25" y1="18" x2="275" y2="18" class="chart-gridline"/><line x1="25" y1="46" x2="275" y2="46" class="chart-gridline"/><line x1="25" y1="74" x2="275" y2="74" class="chart-gridline"/><path d="${path}" class="chart-line"/>${pointsSvg}${weekLabels}</svg></article>`;
 }).join("");
}
function renderItems(){
 const q=($("itemSearch")?.value||"").toLowerCase(),status=$("statusFilter")?.value||"",rack=$("rackFilter")?.value||"",stockFilter=$("stockStatusFilter")?.value||"";
 const filtered=items.filter(x=>(x.name+" "+(x.category||"")).toLowerCase().includes(q)&&(!status||expiryStatus(x).key===status)&&(!rack||x.category===rack)&&(!stockFilter||stockStatus(x).key===stockFilter)).sort(compareExpiryNearest);
 const actionHeader=currentRole==="admin"?"<th>ACTIONS</th>":"";
 $("itemsTable").innerHTML=filtered.length?`<table><thead><tr><th>ITEM</th><th>UOM</th><th>QUANTITY</th><th>RACK</th><th>STOCK STATUS</th><th>EXPIRY STATUS</th>${actionHeader}</tr></thead><tbody>${filtered.map(x=>{let st=expiryStatus(x),stock=stockStatus(x),actions=currentRole==="admin"?`<td><div class="actions"><button class="mini-btn" data-edit="${x.id}">Edit</button><button class="mini-btn" data-delete="${x.id}">Delete</button></div></td>`:"";return `<tr><td>${itemCell(x)}</td><td>${escapeHtml(x.uom||"pcs")}</td><td><strong>${x.quantity}</strong></td><td>${escapeHtml(x.category||"?")}</td><td><span class="status ${stock.cls}">${stock.label}</span></td><td><span class="status ${st.cls}">${st.label}</span></td>${actions}</tr>`}).join("")}</tbody></table>`:empty("No matching items found.");
}
function renderMovements(){
 const q=($("movementSearch")?.value||"").toLowerCase(),f=$("movementFilter")?.value||"";
 const list=movements.filter(x=>itemName(x.item_id).toLowerCase().includes(q)&&(!f||x.movement_type===f));if(f==="in")list.sort((a,b)=>{const expiryA=a.expiry_na?"":a.expiry_date||"",expiryB=b.expiry_na?"":b.expiry_date||"";if(!expiryA&&!expiryB)return 0;if(!expiryA)return 1;if(!expiryB)return -1;return expiryA.localeCompare(expiryB)});
 $("movementsTable").innerHTML=list.length?`<table><thead><tr><th>ITEM</th><th>UOM</th><th>DEPARTMENT</th><th>TYPE</th><th>QUANTITY</th><th>DATE</th><th>EXPIRATION</th><th>SUPPLIER</th><th>SALES INVOICE</th><th>NOTES</th></tr></thead><tbody>${list.map(x=>{const item=items.find(value=>value.id===x.item_id),uom=x.uom||item?.uom||"pcs";return `<tr><td><strong>${escapeHtml(itemName(x.item_id))}</strong></td><td>${escapeHtml(uom)}</td><td>${escapeHtml(x.department||item?.category||"—")}</td><td><span class="status ${x.movement_type==="in"?"status-ok":"status-warn"}">${x.movement_type==="in"?"Stock in":"Stock out"}</span></td><td>${x.quantity} ${escapeHtml(uom)}</td><td>${fmtDate(x.movement_date)}</td><td>${x.movement_type==="in"?(x.expiry_na?"N/A":fmtDate(x.expiry_date)):"&mdash;"}</td><td>${escapeHtml(x.supplier_name||"—")}</td><td>${escapeHtml(x.sales_invoice||"—")}</td><td>${escapeHtml(x.notes||"—")}</td></tr>`}).join("")}</tbody></table>`:empty("No stock movements recorded yet.");
}
function renderLabels(){
 const rack=$("printRackFilter")?.value||"";const list=items.filter(item=>!rack||item.category===rack).slice().sort((a,b)=>String(a.category||"").localeCompare(String(b.category||""))||a.name.localeCompare(b.name));
 $("printDate").textContent=`Printed on ${new Date().toLocaleDateString()}`;
 $("labelsGrid").innerHTML=list.length?`<div class="table-wrap print-table-wrap"><table><thead><tr><th>NO.</th><th>ITEM</th><th>UOM</th><th>QUANTITY</th><th>RACK</th><th>STOCK STATUS</th><th>EXPIRY STATUS</th></tr></thead><tbody>${list.map((x,index)=>{const stock=stockStatus(x),expiry=expiryStatus(x);return `<tr><td>${index+1}</td><td>${itemCell(x)}</td><td>${escapeHtml(x.uom||"pcs")}</td><td><strong>${x.quantity}</strong></td><td>${escapeHtml((x.category||"?").toUpperCase())}</td><td><span class="status ${stock.cls}">${stock.label}</span></td><td><span class="status ${expiry.cls}">${expiry.label}</span></td></tr>`}).join("")}</tbody></table></div>`:empty("No items in this rack.");
}
function updateMovementUom(){const item=items.find(value=>value.id===$("movementItem").value);$("movementUom").textContent=`UOM: ${item?.uom||"?"}`}
function renderMovementItemOptions(query=""){const normalized=query.trim().toLowerCase(),matches=items.filter(item=>item.name.toLowerCase().includes(normalized)),options=$("movementItemOptions");options.innerHTML=matches.length?matches.map(item=>`<button type="button" class="item-picker-option" role="option" data-movement-item="${item.id}">${escapeHtml(item.name)}<small>Available: ${item.quantity} ${escapeHtml(item.uom||"pcs")}</small></button>`).join(""):empty("No matching items.");options.classList.remove("hidden");$("movementItemSearch").setAttribute("aria-expanded","true")}
function populateMovementItems(){const selected=items.find(item=>item.id===$("movementItem").value);$("movementItemSearch").value=selected?.name||"";$("movementItemOptions").classList.add("hidden");$("movementItemSearch").setAttribute("aria-expanded","false");updateMovementUom()}
function navigate(page){document.querySelectorAll(".page").forEach(x=>x.classList.add("hidden"));$(page+"Page").classList.remove("hidden");document.querySelectorAll(".nav-link[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===page));$("pageCrumb").textContent=({dashboard:"Dashboard",items:"All items",movements:"Stock movements",labels:"Print inventory",deliveries:"Delivery tracking"})[page];$("sidebar").classList.remove("open")}
document.querySelectorAll(".nav-link[data-page]").forEach(x=>x.addEventListener("click",()=>navigate(x.dataset.page)));
document.querySelectorAll("[data-go]").forEach(x=>x.addEventListener("click",()=>navigate(x.dataset.go)));
$("menuToggle").addEventListener("click",()=>$("sidebar").classList.toggle("open"));
document.querySelectorAll("[data-open-item]").forEach(x=>x.addEventListener("click",()=>openItem()));
document.querySelectorAll("[data-open-movement]").forEach(x=>x.addEventListener("click",()=>openMovement(x.dataset.openMovement)));
document.querySelectorAll("[data-close]").forEach(x=>x.addEventListener("click",()=>$(x.dataset.close==="item"?"itemModal":x.dataset.close==="gasoline"?"gasolineModal":x.dataset.close==="delivery"?"deliveryModal":x.dataset.close==="delivery-incomplete"?"deliveryIncompleteModal":"movementModal").classList.add("hidden")));
$("movementExpiryNA").addEventListener("change",e=>{$("movementExpiry").disabled=e.target.checked;if(e.target.checked)$("movementExpiry").value=""});
function openItem(item=null){if(currentRole!=="admin")return notify("Only administrators can add or edit items.",true);$("itemForm").reset();$("itemId").value=item?.id||"";$("itemModalTitle").textContent=item?"Edit item":"Add new item";$("itemName").value=item?.name||"";$("itemRack").value=item?.category||"";$("itemUom").value=item?.uom||"pcs";$("itemQuantity").value=item?.quantity??0;$("itemQuantity").disabled=false;$("itemQuantity").readOnly=false;$("itemReorder").value=item?.reorder_level??5;$("itemModal").classList.remove("hidden")}
$("itemsTable").addEventListener("click",async e=>{if(currentRole!=="admin")return;const edit=e.target.closest("[data-edit]"),del=e.target.closest("[data-delete]");if(edit)openItem(items.find(x=>x.id===edit.dataset.edit));if(del){const item=items.find(x=>x.id===del.dataset.delete);if(item&&confirm(`Delete "${item.name}"? This also removes its stock movement history.`)){const {error}=await db.from("items").delete().eq("id",item.id);if(error)notify(error.message,true);else{notify("Item deleted.");loadData()}}}});
$("itemForm").addEventListener("submit",async e=>{e.preventDefault();if(currentRole!=="admin")return notify("Only administrators can add or edit items.",true);const id=$("itemId").value,uom=$("itemUom").value,rack=$("itemRack").value,quantity=Number($("itemQuantity").value);if(!Number.isInteger(quantity)||quantity<0)return notify("Quantity must be a whole number zero or greater.",true);if(!UOM_OPTIONS.includes(uom))return notify("Please choose a valid UOM.",true);if(!["a","b","c","d","e","f","g","h","f1","f2","f3","f4","f5"].includes(rack))return notify("Please choose a rack.",true);const payload={name:$("itemName").value.trim(),category:rack,uom,quantity,reorder_level:Number($("itemReorder").value||0)};try{const query=id?db.from("items").update(payload).eq("id",id):db.from("items").insert({...payload,user_id:currentUser.id});const {error}=await query;if(error)throw error;$("itemModal").classList.add("hidden");notify(id?"Item updated.":"Item added.");await loadData()}catch(err){notify(err.message,true)}});
function openMovement(type){if(currentRole!=="admin")return notify("Only administrators can record stock movements.",true);if(!items.length)return notify("Add an item before recording stock movements.",true);$("movementForm").reset();$("movementType").value=type;$("movementTitle").textContent=type==="in"?"Stock in":"Stock out";$("stockInDetails").classList.toggle("hidden",type!=="in");$("stockOutDetails").classList.toggle("hidden",type!=="out");$("movementDepartment").disabled=type!=="out";$("movementDepartment").required=type==="out";$("movementDate").value=today();$("movementExpiry").value="";$("movementExpiryNA").checked=false;$("movementExpiry").disabled=false;populateMovementItems();$("movementModal").classList.remove("hidden")}
$("movementItemSearch").addEventListener("focus",e=>{renderMovementItemOptions("");e.target.select()});$("movementItemSearch").addEventListener("input",e=>{$("movementItem").value="";updateMovementUom();renderMovementItemOptions(e.target.value)});$("movementItemOptions").addEventListener("click",e=>{const option=e.target.closest("[data-movement-item]");if(!option)return;const item=items.find(value=>value.id===option.dataset.movementItem);if(!item)return;$("movementItem").value=item.id;$("movementItemSearch").value=item.name;$("movementItemOptions").classList.add("hidden");$("movementItemSearch").setAttribute("aria-expanded","false");updateMovementUom()});document.addEventListener("click",e=>{if(!e.target.closest(".item-picker")){$("movementItemOptions").classList.add("hidden");$("movementItemSearch").setAttribute("aria-expanded","false")}});
$("movementForm").addEventListener("submit",async e=>{e.preventDefault();if(currentRole!=="admin")return notify("Only administrators can record stock movements.",true);const type=$("movementType").value,item=items.find(x=>x.id===$("movementItem").value),qty=Number($("movementQty").value);if(!item)return notify("Please choose an item.",true);if(type==="out"&&qty>item.quantity)return notify("Stock out quantity exceeds available stock.",true);try{const newQty=type==="in"?Number(item.quantity)+qty:Number(item.quantity)-qty;const itemUpdate={quantity:newQty};if(type==="in"){if($("movementExpiryNA").checked){itemUpdate.expiry_na=true;itemUpdate.expiry_date=null}else if($("movementExpiry").value){itemUpdate.expiry_na=false;itemUpdate.expiry_date=$("movementExpiry").value}}const {error:upErr}=await db.from("items").update(itemUpdate).eq("id",item.id);if(upErr)throw upErr;const {error:inErr}=await db.from("stock_movements").insert({user_id:currentUser.id,item_id:item.id,uom:item.uom||"pcs",department:type==="out"?$("movementDepartment").value:null,movement_type:type,quantity:qty,movement_date:$("movementDate").value,expiry_date:type==="in"?($("movementExpiry").value||null):null,expiry_na:type==="in"?$("movementExpiryNA").checked:false,supplier_name:type==="in"?$("movementSupplier").value.trim()||null:null,sales_invoice:type==="in"?$("movementInvoice").value.trim()||null:null,notes:$("movementNotes").value.trim()||null});if(inErr){await db.from("items").update({quantity:item.quantity,expiry_na:item.expiry_na,expiry_date:item.expiry_date}).eq("id",item.id);throw inErr}$("movementModal").classList.add("hidden");notify(type==="in"?"Stock added successfully.":"Stock removed successfully.");await loadData()}catch(err){notify(err.message,true)}});
$("itemSearch").addEventListener("input",renderItems);$("statusFilter").addEventListener("change",renderItems);$("rackFilter").addEventListener("change",renderItems);$("stockStatusFilter").addEventListener("change",renderItems);$("movementSearch").addEventListener("input",renderMovements);$("movementFilter").addEventListener("change",renderMovements);
$("gasolineChartButton").addEventListener("click",openGasoline);
document.querySelectorAll("[data-open-gasoline]").forEach(button=>button.addEventListener("click",openGasoline));
$("gasolineForm").addEventListener("submit",async e=>{e.preventDefault();if(currentRole!=="admin")return notify("Only administrators can edit gasoline records.",true);const type=$("gasolineType").value,liters=Number($("gasolineLiters").value),totalIn=gasolineMovements.filter(m=>m.movement_type==="in").reduce((sum,m)=>sum+Number(m.liters),0),totalOut=gasolineMovements.filter(m=>m.movement_type==="out").reduce((sum,m)=>sum+Number(m.liters),0),balance=totalIn-totalOut;if(!Number.isFinite(liters)||liters<=0)return notify("Enter a valid number of liters.",true);if(type==="out"&&liters>balance)return notify("Gasoline out cannot exceed the current tank level.",true);if(type==="in"&&liters+balance>6000)return notify("The gasoline tank capacity is 6,000 liters.",true);try{const {error}=await db.from("gasoline_movements").insert({user_id:currentUser.id,movement_type:type,liters,notes:$("gasolineNote").value.trim()||null});if(error)throw error;$("gasolineForm").reset();notify(type==="in"?"Gasoline added to the tank.":"Gasoline dispensed from the tank.");await loadData()}catch(error){notify(error.message,true)}});document.querySelectorAll("[data-open-delivery]").forEach(button=>button.addEventListener("click",openDeliveryRequest));
$("deliveryRequestedDate").addEventListener("change",()=>{const requested=$("deliveryRequestedDate").value;$("deliveryExpectedDate").min=requested;if($("deliveryExpectedDate").value<requested)$("deliveryExpectedDate").value=requested});
$("deliverySearch").addEventListener("input",renderDeliveries);$("deliveryStatusFilter").addEventListener("change",renderDeliveries);
$("deliveriesTable").addEventListener("click",event=>{const button=event.target.closest("[data-incomplete-delivery]");if(!button)return;if(currentRole!=="admin")return notify("Only administrators can update delivery requests.",true);openIncompleteDelivery(button.dataset.incompleteDelivery)});
$("deliveryIncompleteForm").addEventListener("submit",async event=>{event.preventDefault();if(currentRole!=="admin")return notify("Only administrators can update delivery requests.",true);const request=deliveryRequests.find(item=>item.id===$("deliveryIncompleteId").value),remaining=Number($("deliveryRemainingQuantity").value);if(!request)return notify("Delivery request was not found.",true);if(!Number.isFinite(remaining)||remaining<0||remaining>Number(request.quantity))return notify("Enter an undelivered quantity from zero up to the requested quantity.",true);const status=remaining===0?"delivered":"incomplete",timestamp=status==="delivered"?new Date().toISOString():null;try{const {error}=await db.from("delivery_requests").update({remaining_quantity:remaining,status,incomplete_reason:$("deliveryReason").value||null,delivery_notes:$("deliveryNotes").value.trim()||null,delivered_at:timestamp,updated_at:new Date().toISOString()}).eq("id",request.id);if(error)throw error;$("deliveryIncompleteModal").classList.add("hidden");notify(status==="delivered"?"Delivery marked as delivered.":"Undelivered quantity saved.");await loadData()}catch(error){notify(error.message,true)}});
$("deliveryForm").addEventListener("submit",async event=>{event.preventDefault();if(currentRole!=="admin")return notify("Only administrators can add delivery requests.",true);const requestedDate=$("deliveryRequestedDate").value,expectedDate=$("deliveryExpectedDate").value,quantity=Number($("deliveryQuantity").value),itemName=$("deliveryItemName").value.trim();if(!itemName)return notify("Enter the item name.",true);if(!Number.isFinite(quantity)||quantity<=0)return notify("Enter a quantity greater than zero.",true);if(!requestedDate||!expectedDate||expectedDate<requestedDate)return notify("Expected delivery must be on or after the requested date.",true);try{const {error}=await db.from("delivery_requests").insert({user_id:currentUser.id,item_name:itemName,quantity,remaining_quantity:quantity,uom:$("deliveryUom").value,requested_date:requestedDate,expected_delivery_date:expectedDate});if(error)throw error;$("deliveryModal").classList.add("hidden");notify("Delivery request added.");await loadData()}catch(error){notify(error.message,true)}});init();

$("printRackFilter")?.addEventListener("change",renderLabels);
