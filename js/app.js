const ALERT_DAYS = 30;
const FIELDS = [
  ["SKU","SKU","text",true],["GTIN_EAN13","GTIN / EAN-13","text"],["Product_Name","Product name","text",true],
  ["Category","Category","text"],["Brand","Brand","text"],["Supplier_ID","Supplier ID","text"],
  ["Supplier_Name","Supplier name","text"],["Supplier_SKU","Supplier SKU","text"],["Batch_Lot_Number","Batch / lot number","text"],
  ["Manufacture_Date","Manufacture date","date"],["Received_Date","Received date","date"],["Expiry_Date","Expiry date","date"],
  ["Shelf_Life_Days","Shelf life (days)","number"],["Warehouse_Location","Warehouse location","text"],
  ["Quantity_Received","Quantity received","number"],["Quantity_On_Hand","Quantity on hand","number"],["Unit","Unit","text"],
  ["Purchase_Cost_UAH","Purchase cost (UAH)","number"],["Selling_Price_UAH","Selling price (UAH)","number"],
  ["Reorder_Point","Reorder point","number"],["Reorder_Quantity","Reorder quantity","number"],
  ["Country_of_Origin","Country of origin","text"],["Allergen_Information","Allergen information","text"],
  ["Storage_Conditions","Storage conditions","text"],["Record_Status","Record status","text"],
  ["Days_To_Expiry","Days to expiry (calculated)","number",false,true],
  ["Expiry_Status_As_Of_2026_12_04","Expiry status (calculated)","text",false,true],["Stock_Status","Stock status","text"]
];
let products = [], sortBy = "Expiry_Date", sortDir = 1, editingSku = null;
const $ = id => document.getElementById(id);
const ui = {rows:$('rows'),search:$('search'),category:$('category'),expiry:$('expiry'),stock:$('stock')};

document.addEventListener('DOMContentLoaded', () => {
  bindControls(); buildForm(); loadInventory();
});
async function api(url, options={}) {
  const response = await fetch(url, options);
  const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data;
}
async function loadInventory() {
  $('asOf').textContent = dateLabel(startToday());
  try {
    const data = await api('/api/products');
    products = data.products.map(p => ({...p, expiryDate:parseDate(p.Expiry_Date), quantity:Number(p.Quantity_On_Hand)||0}));
    fillSelect(ui.category,'Category'); fillSelect(ui.stock,'Stock_Status');
    updateMetrics(); render(); $('error').hidden=true;
    $('saveStatus').textContent = `Connected · ${products.length} records in data/food_inventory_200_products.csv`;
  } catch(err) {
    console.error(err); ui.rows.innerHTML='<tr><td colspan="11">Inventory could not be loaded.</td></tr>';
    $('error').hidden=false; $('error').textContent=`${err.message}. Start the application with python3 server.py.`;
    $('saveStatus').textContent='CSV connection unavailable.';
  }
}
function bindControls() {
  ui.search.addEventListener('input',render);
  [ui.category,ui.expiry,ui.stock].forEach(x=>x.addEventListener('change',render));
  $('reset').addEventListener('click',()=>{ui.search.value=ui.category.value=ui.expiry.value=ui.stock.value='';render();});
  document.querySelectorAll('[data-sort]').forEach(b=>b.addEventListener('click',()=>{const f=b.dataset.sort;if(sortBy===f)sortDir*=-1;else{sortBy=f;sortDir=1;}render();}));
  $('addProduct').addEventListener('click',()=>openForm());
  $('closeDialog').addEventListener('click',closeForm); $('cancelDialog').addEventListener('click',closeForm);
  $('productForm').addEventListener('submit',saveProduct);
  ui.rows.addEventListener('click', async e=>{
    const edit=e.target.closest('[data-edit]'), del=e.target.closest('[data-delete]');
    if(edit) openForm(products.find(p=>p.SKU===edit.dataset.edit));
    if(del){const sku=del.dataset.delete;const p=products.find(x=>x.SKU===sku);if(!p||!confirm(`Delete ${p.Product_Name} (${sku})? This will update the master CSV.`))return;
      try{await api(`/api/products/${encodeURIComponent(sku)}`,{method:'DELETE'});await loadInventory();setStatus(`Deleted ${sku}. Master CSV updated.`);}catch(err){alert(err.message);}}
  });
  $('importFile').addEventListener('change',importCSV);
}
function buildForm(){
  $('formFields').innerHTML=FIELDS.map(([key,label,type,required=false,readonly=false])=>`<label class="field">${esc(label)}${required?' *':''}<input name="${key}" type="${type}" ${required?'required':''} ${readonly?'readonly':''} ${type==='number'?'min="0" step="any"':''} ${key==='SKU'?'maxlength="64"':''}></label>`).join('');
}
function openForm(product=null){
  editingSku=product?.SKU||null; $('dialogTitle').textContent=product?'Edit product':'Add product';
  $('saveProduct').textContent=product?'Save changes to CSV':'Save to CSV';
  const form=$('productForm'); form.reset();
  FIELDS.forEach(([key,,, ,readonly])=>{const input=form.elements.namedItem(key);input.value=product?.[key]??'';input.readOnly=Boolean(readonly);});
  form.elements.SKU.readOnly=Boolean(product);
  $('productDialog').showModal();
}
function closeForm(){$('productDialog').close();editingSku=null;}
async function saveProduct(event){
  event.preventDefault();const payload={};FIELDS.forEach(([key])=>payload[key]=$('productForm').elements.namedItem(key).value.trim());
  try{
    const editing=Boolean(editingSku),url=editing?`/api/products/${encodeURIComponent(editingSku)}`:'/api/products';
    await api(url,{method:editing?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    closeForm();await loadInventory();setStatus(`${editing?'Updated':'Added'} ${payload.SKU}. Master CSV saved in data/.`);
  }catch(err){alert(err.message);}
}
async function importCSV(event){
  const file=event.target.files?.[0];if(!file)return;
  if(!confirm(`Import ${file.name}? This REPLACES the current master inventory CSV. Export a backup first if needed.`)){event.target.value='';return;}
  try{const result=await api('/api/import',{method:'POST',headers:{'Content-Type':'text/csv'},body:await file.arrayBuffer()});await loadInventory();setStatus(`Imported ${result.count} records. Master CSV replaced successfully.`);}
  catch(err){alert(`Import failed: ${err.message}`);}finally{event.target.value='';}
}
function setStatus(message){$('saveStatus').textContent=message;}
function parseDate(value){if(!value)return null;const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);if(m){const d=new Date(+m[1],+m[2]-1,+m[3]);return Number.isNaN(d.getTime())?null:d;}const d=new Date(value);return Number.isNaN(d.getTime())?null:new Date(d.getFullYear(),d.getMonth(),d.getDate());}
function startToday(){const n=new Date();return new Date(n.getFullYear(),n.getMonth(),n.getDate());}
function expiry(p){if(!p.expiryDate)return{status:'unknown',days:null,label:'Date unavailable'};const days=Math.round((p.expiryDate-startToday())/86400000);if(days<0)return{status:'expired',days,label:'Expired'};if(days<=ALERT_DAYS)return{status:'expiring',days,label:'Expiring soon'};return{status:'ok',days,label:'OK'};}
function fillSelect(select,key){const old=select.value;select.querySelectorAll('option:not(:first-child)').forEach(o=>o.remove());[...new Set(products.map(p=>p[key]).filter(Boolean))].sort().forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;select.append(o);});if([...select.options].some(o=>o.value===old))select.value=old;}
function updateMetrics(){const c={expired:0,expiring:0,ok:0};products.forEach(p=>{const s=expiry(p).status;if(Object.hasOwn(c,s))c[s]++;});$('total').textContent=products.length;$('expired').textContent=c.expired;$('expiring').textContent=c.expiring;$('ok').textContent=c.ok;}
function filtered(){const q=ui.search.value.trim().toLowerCase();return products.filter(p=>{const searchable=[p.SKU,p.Product_Name,p.Brand,p.Batch_Lot_Number,p.Supplier_Name].join(' ').toLowerCase();return(!q||searchable.includes(q))&&(!ui.category.value||p.Category===ui.category.value)&&(!ui.stock.value||p.Stock_Status===ui.stock.value)&&(!ui.expiry.value||expiry(p).status===ui.expiry.value);}).sort((a,b)=>{let av=sortBy==='Expiry_Date'?(a.expiryDate?.getTime()??Infinity):(a[sortBy]??'');let bv=sortBy==='Expiry_Date'?(b.expiryDate?.getTime()??Infinity):(b[sortBy]??'');const cmp=typeof av==='number'&&typeof bv==='number'?av-bv:String(av).localeCompare(String(bv),undefined,{numeric:true});return cmp*sortDir;});}
function render(){const list=filtered();$('resultInfo').textContent=`Showing ${list.length} of ${products.length} products`;$('rowCount').textContent=`${list.length} record${list.length===1?'':'s'}`;if(!list.length){ui.rows.innerHTML='<tr><td colspan="11">No products match these filters.</td></tr>';return;}ui.rows.innerHTML=list.map(p=>{const e=expiry(p),days=e.days===null?'—':e.days<0?`${Math.abs(e.days)} days overdue`:e.days===0?'Today':`${e.days} days`;const stockClass=p.Stock_Status==='REORDER'?'reorder':'';return `<tr><td>${esc(p.SKU)}</td><td class="product">${esc(p.Product_Name)}</td><td>${esc(p.Category)}</td><td>${esc(p.Batch_Lot_Number)}</td><td>${dateLabel(p.expiryDate)}</td><td class="${e.status==='expired'?'days-expired':e.status==='expiring'?'days-expiring':''}">${esc(days)}</td><td>${numberLabel(p.quantity)} ${esc(p.Unit)}</td><td>${esc(p.Warehouse_Location)}</td><td><span class="pill ${e.status}">${e.label}</span></td><td class="${stockClass}">${esc(p.Stock_Status||'—')}</td><td class="row-actions"><button type="button" data-edit="${attr(p.SKU)}">Edit</button><button type="button" class="danger-button" data-delete="${attr(p.SKU)}">Delete</button></td></tr>`;}).join('');}
function dateLabel(d){return d&&!Number.isNaN(d.getTime())?new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric'}).format(d):'—';}
function numberLabel(n){return new Intl.NumberFormat('en-GB',{maximumFractionDigits:2}).format(n);}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function attr(v){return esc(v).replace(/`/g,'&#96;');}
