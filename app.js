/* ============================================================
   Sistema de Gestión MP 2026 — HHHA
   Aplicación cliente (sin backend). Datos semilla en assets/data.js;
   los cambios del usuario se guardan en localStorage.
   ============================================================ */
(function () {
"use strict";

/* ---------------------------------------------------------- *
 * 0. Constantes
 * ---------------------------------------------------------- */
const MESES = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
const HOY = new Date("2026-06-16");                 // fecha de referencia del sistema
const MES_ACTUAL = MESES[HOY.getMonth()];           // "Jun"
const LS_KEY = "mp2026.state.v1";

const CODES = {
  "X":   { label:"MP programada",            cls:"code-X"  },
  "OK":  { label:"MP realizada",             cls:"code-OK", show:"✓" },
  "R":   { label:"Reprogramada",             cls:"code-R"  },
  "C2":  { label:"En servicio técnico",      cls:"code-C2" },
  "C3":  { label:"No operativo (repuestos)", cls:"code-C3" },
  "Baja":{ label:"Dado de baja",             cls:"code-Baja" },
  "PM":  { label:"PM",                       cls:"code-PM" },
  "RA":  { label:"RA",                       cls:"code-RA" }
};
const CODES_EDIT = ["", "X", "OK", "R", "C2", "C3", "Baja"];

const ESTADO_EQ = {
  "Operativo":        { cls:"ok",     dot:"#047857" },
  "No Operativo":     { cls:"bad",    dot:"#b91c1c" },
  "Servicio Técnico": { cls:"purple", dot:"#6d28d9" },
  "Baja":             { cls:"gray",   dot:"#64748b" }
};
const ESTADO_OT = {
  "Abierta":    "info",
  "En proceso": "warn",
  "Cerrada":    "ok",
  "Baja":       "gray"
};

/* ---------------------------------------------------------- *
 * 1. Estado / persistencia
 * ---------------------------------------------------------- */
const SEED = window.SEED_DATA || { equipos:[], bajas:[], servicio:[], catalogos:{} };
let storageOK = true;
let State = null;

function defaultState() {
  return {
    overrides: {},      // { [inventario]: { carta:{mes:code}, estado:null } }
    ots: [],            // expedientes correctivos
    catalogos: JSON.parse(JSON.stringify(SEED.catalogos || {})),
    seq: 1
  };
}
function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    State = raw ? JSON.parse(raw) : defaultState();
    if (!State.catalogos || !State.catalogos.servicios)
      State.catalogos = JSON.parse(JSON.stringify(SEED.catalogos || {}));
    // sembrar OTs desde "Servicio técnico 2025" la primera vez
    if (raw === null) seedServicioTecnico();
  } catch (e) {
    storageOK = false;
    State = defaultState();
    seedServicioTecnico();
  }
  saveState();
}
function saveState() {
  if (!storageOK) return;
  try { localStorage.setItem(LS_KEY, JSON.stringify(State)); }
  catch (e) { storageOK = false; toast("Sin persistencia: usa Respaldar datos","bad"); }
}
function seedServicioTecnico() {
  // Convierte los registros de servicio técnico del Excel en OTs preexistentes
  (SEED.servicio || []).forEach(s => {
    const eq = SEED.equipos.find(e => e.inventario && e.inventario === s.inventario);
    const cerrada = !!s.fechaRecepcion;
    State.ots.push({
      folio: s.id ? "ST-" + s.id : nextFolio(),
      fechaOT: s.fechaEnvio || "",
      inventario: s.inventario || "",
      equipoDesc: s.equipo || (eq && eq.equipo) || "",
      serie: s.serie || (eq && eq.serie) || "",
      servicio: s.servicio || (eq && eq.servicio) || "",
      tecnico: s.responsable || "",
      requerimiento: s.observacion || "Equipo enviado a servicio técnico (registro 2025)",
      estadoInicial: "No Operativo",
      estadoActual: cerrada ? "Operativo" : "Servicio Técnico",
      estado: cerrada ? "Cerrada" : "En proceso",
      origen: "Servicio técnico 2025",
      folios: { cotizacion:s.cotizacion||"", informeTecnico:s.informeTecnico||"", oc:s.oc||"" },
      eventos: [{
        tipo:"envio", fecha:s.fechaEnvio||"", _seed:true,
        datos:{ empresaDestino:"", responsable:s.responsable||"", oc:s.oc||"", cotizacion:s.cotizacion||"" }
      }].concat(cerrada ? [{ tipo:"retorno", fecha:s.fechaRecepcion, datos:{ estadoRetorno:"Operativo" } }] : [])
    });
  });
}
function nextFolio() { return "OT-2026-" + String(State.seq++).padStart(4, "0"); }

/* ---------------------------------------------------------- *
 * 2. Utilidades
 * ---------------------------------------------------------- */
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function go(hash){ location.hash = hash; }
function toast(msg, kind=""){ const t=$("#toast"); t.className="toast show "+kind; t.textContent=msg; clearTimeout(toast._t); toast._t=setTimeout(()=>t.className="toast",2400); }
function bajasSet(){ if(!bajasSet._c){ bajasSet._c=new Set((SEED.bajas||[]).map(b=>b.inventario).filter(x=>x&&x!=="N/A")); } return bajasSet._c; }
function fmtDate(s){ if(!s) return "—"; const d=new Date(s); if(isNaN(d)) return esc(s); return d.toLocaleDateString("es-CL",{day:"2-digit",month:"2-digit",year:"numeric"}); }

/* equipos con overrides + estado derivado */
function equipos(){
  return SEED.equipos.map(e => {
    const ov = State.overrides[e.inventario] || {};
    const carta = Object.assign({}, e.carta, ov.carta || {});
    return Object.assign({}, e, { carta, _estado: estadoEquipo(e, carta) });
  });
}
function otsDe(inv){ return State.ots.filter(o => o.inventario === inv); }
function estadoEquipo(e, carta){
  if (bajasSet().has(e.inventario)) return "Baja";
  const o = otsDe(e.inventario);
  if (o.some(x => x.estado === "Baja")) return "Baja";
  const abiertas = o.filter(x => x.estado === "Abierta" || x.estado === "En proceso");
  if (abiertas.some(x => x.estadoActual === "Servicio Técnico")) return "Servicio Técnico";
  if (abiertas.some(x => x.estadoActual === "No Operativo")) return "No Operativo";
  return "Operativo";
}
function getEquipo(inv){ return equipos().find(e => e.inventario === inv); }
function getOT(folio){ return State.ots.find(o => o.folio === folio); }
function codeCell(v){ if(!v) return ""; const c=CODES[v]; const txt=c&&c.show?c.show:v; return `<span class="code ${c?c.cls:''}">${esc(txt)}</span>`; }
function estadoTag(est){ const m=ESTADO_EQ[est]||{cls:"gray"}; return `<span class="tag ${m.cls}"><span class="dot" style="background:${m.dot}"></span>${esc(est)}</span>`; }
function setCarta(inv, mes, code){
  const ov = State.overrides[inv] || (State.overrides[inv] = {});
  ov.carta = ov.carta || {};
  if (code === "") delete ov.carta[mes]; else ov.carta[mes] = code;
  saveState();
}

/* ---------------------------------------------------------- *
 * 3. Definición de formularios (mapea la Sección 3 de la spec)
 * ---------------------------------------------------------- */
function optList(arr){ return (arr||[]).map(x => ({v:x, t:x})); }

const ACTIONS = {
  terreno: {
    label:"Reparar en terreno", icon:"🛠️", desc:"Tarea · estado · cierre directo",
    fields:[
      {k:"fecha", label:"Fecha de la reparación / cierre", type:"date", req:true},
      {k:"tarea", label:"Descripción de la tarea realizada", type:"textarea", req:true, full:true},
      {k:"resuelto", label:"¿Se solucionó?", type:"select", req:true, opts:[{v:"Sí",t:"Sí"},{v:"No",t:"No, requiere derivación"}]},
      {k:"estadoFinal", label:"Estado final del equipo", type:"select", req:true, opts:[{v:"Operativo",t:"Operativo"},{v:"No Operativo",t:"No Operativo"}], cond:v=>v.resuelto==="Sí"}
    ],
    apply(ot,v){
      pushEvento(ot,"terreno",v.fecha,v);
      if(v.resuelto==="Sí"){ ot.estadoActual="Operativo"; ot.estado="Cerrada"; ot.fechaCierre=v.fecha; }
      else { ot.estadoActual="No Operativo"; ot.estado="En proceso"; }
    }
  },
  compra: {
    label:"Línea de compra", icon:"🧾", desc:"Cotización → OC (Informe Técnico si Trato Directo)",
    fields:[
      {k:"fechaCotiz", label:"Fecha de solicitud de cotización", type:"date", req:true},
      {k:"proveedor", label:"Proveedor cotizado", type:"select", req:true, opts:()=>optList(State.catalogos.marcas), hint:"Catálogo de empresas/marcas"},
      {k:"nCotiz", label:"N° de cotización", type:"text", req:true},
      {k:"monto", label:"Monto cotizado", type:"monto", req:false},
      {k:"tipoCompra", label:"Tipo de compra", type:"select", req:true, opts:[{v:"Trato Directo",t:"Trato Directo"},{v:"Compra Ágil",t:"Compra Ágil"}]},
      {k:"nInforme", label:"N° (folio) Informe Técnico", type:"text", req:true, cond:v=>v.tipoCompra==="Trato Directo", note:"Solo Trato Directo"},
      {k:"fechaInforme", label:"Fecha del informe técnico", type:"date", req:true, cond:v=>v.tipoCompra==="Trato Directo", note:"Solo Trato Directo"},
      {k:"respInforme", label:"Responsable del informe", type:"select", req:true, opts:()=>optList(State.catalogos.responsables), cond:v=>v.tipoCompra==="Trato Directo", note:"Solo Trato Directo"},
      {k:"nOC", label:"N° de OC", type:"text", req:true, hint:"Emite Finanzas"},
      {k:"fechaOC", label:"Fecha de emisión OC", type:"date", req:true},
      {k:"descOC", label:"Descripción de la OC", type:"textarea", req:false, full:true},
      {k:"fechaEnvioProv", label:"Fecha de envío al proveedor", type:"date", req:true, hint:"Envía el responsable interno"}
    ],
    apply(ot,v){
      pushEvento(ot,"compra",v.fechaOC||v.fechaCotiz,v);
      ot.folios = Object.assign(ot.folios||{}, { cotizacion:v.nCotiz, informeTecnico:v.nInforme||"", oc:v.nOC });
      ot.estado="En proceso";
    }
  },
  repuestos: {
    label:"Repuestos (Ruta A)", icon:"🔩", desc:"Llega repuesto · repara · cierra",
    fields:[
      {k:"fecha", label:"Fecha de la reparación", type:"date", req:true},
      {k:"tarea", label:"Descripción de la tarea realizada", type:"textarea", req:true, full:true},
      {k:"estadoFinal", label:"Estado final del equipo", type:"select", req:true, opts:[{v:"Operativo",t:"Operativo"}]}
    ],
    apply(ot,v){ pushEvento(ot,"repuestos",v.fecha,v); ot.estadoActual="Operativo"; ot.estado="En proceso"; }
  },
  visita: {
    label:"Visita técnica (Ruta B)", icon:"👷", desc:"Reporte de servicio · ¿reparó?",
    fields:[
      {k:"fechaVisita", label:"Fecha coordinada de la visita", type:"date", req:true},
      {k:"empresa", label:"Proveedor / empresa", type:"select", req:true, opts:()=>optList(State.catalogos.marcas)},
      {k:"ingExterno", label:"Nombre del ingeniero externo", type:"text", req:false},
      {k:"nReporte", label:"N° del Reporte de Servicio", type:"text", req:true, hint:"Se entrega siempre"},
      {k:"fechaReporte", label:"Fecha del reporte", type:"date", req:true},
      {k:"archivado", label:"Archivado en carpeta física (Cristián Beltrán)", type:"check", req:true, full:true},
      {k:"reparo", label:"¿Reparó?", type:"select", req:true, opts:[{v:"Sí",t:"Sí"},{v:"No",t:"No, necesita repuestos"}]},
      {k:"tarea", label:"Descripción de la tarea", type:"textarea", req:true, full:true, cond:v=>v.reparo==="Sí", note:"Solo si reparó"},
      {k:"estadoFinal", label:"Estado final del equipo", type:"select", req:true, opts:[{v:"Operativo",t:"Operativo"}], cond:v=>v.reparo==="Sí", note:"Solo si reparó"},
      {k:"fechaCierre", label:"Fecha de cierre", type:"date", req:true, cond:v=>v.reparo==="Sí", note:"Solo si reparó"}
    ],
    apply(ot,v){
      pushEvento(ot,"visita",v.fechaReporte||v.fechaVisita,v);
      ot.folios = Object.assign(ot.folios||{}, { reporte:v.nReporte });
      if(v.reparo==="Sí"){ ot.estadoActual="Operativo"; }
      else { ot.estadoActual="No Operativo"; }
      ot.estado="En proceso";
    }
  },
  envio: {
    label:"Servicio técnico (Ruta C)", icon:"📦", desc:"Hoja de envío · equipo sale del hospital",
    fields:[
      {k:"nHoja", label:"N° (folio) de la hoja de envío", type:"text", req:true},
      {k:"responsable", label:"Responsable que envía", type:"select", req:true, opts:()=>optList(State.catalogos.responsables)},
      {k:"fechaEnvio", label:"Fecha de envío", type:"date", req:true, hint:'Estado → "Servicio Técnico"'},
      {k:"empresaDestino", label:"Empresa / servicio técnico destino", type:"select", req:true, opts:()=>optList(State.catalogos.marcas)}
    ],
    apply(ot,v){
      pushEvento(ot,"envio",v.fechaEnvio,v);
      ot.folios = Object.assign(ot.folios||{}, { hojaEnvio:v.nHoja });
      ot.estadoActual="Servicio Técnico"; ot.estado="En proceso";
    }
  },
  retorno: {
    label:"Retorno de servicio", icon:"↩️", desc:"Guía de despacho · ¿operativo?",
    fields:[
      {k:"nReporte", label:"N° del Reporte de Servicio", type:"text", req:true, hint:"Se entrega siempre"},
      {k:"fechaReporte", label:"Fecha del reporte", type:"date", req:true},
      {k:"archivado", label:"Archivado en carpeta física (Cristián Beltrán)", type:"check", req:true, full:true},
      {k:"fechaRetorno", label:"Fecha de retorno", type:"date", req:true},
      {k:"guia", label:"Folio de la guía de despacho", type:"text", req:true},
      {k:"estadoRetorno", label:"Estado del equipo al retorno", type:"select", req:true, opts:[{v:"Operativo",t:"Operativo"},{v:"No Operativo",t:"No Operativo"}]},
      {k:"reevaluacion", label:"Decisión de reevaluación", type:"select", req:true, opts:[{v:"Repuestos",t:"Repuestos"},{v:"Nueva visita",t:"Nueva visita"},{v:"Reenvío",t:"Reenvío"},{v:"Baja",t:"Dar de baja"}], cond:v=>v.estadoRetorno==="No Operativo", note:"Solo si No Operativo"}
    ],
    apply(ot,v){
      pushEvento(ot,"retorno",v.fechaRetorno,v);
      ot.folios = Object.assign(ot.folios||{}, { reporte:v.nReporte, guia:v.guia });
      ot.estadoActual = v.estadoRetorno;
      ot.estado="En proceso";
    }
  },
  cierre: {
    label:"Cerrar OT", icon:"✅", desc:"Fecha de cierre de la OT en SIGEM",
    fields:[
      {k:"fechaCierre", label:"Fecha de cierre de la OT en SIGEM", type:"date", req:true},
      {k:"nota", label:"Nota de cierre", type:"textarea", req:false, full:true}
    ],
    apply(ot,v){ pushEvento(ot,"cierre",v.fechaCierre,v); ot.estado="Cerrada"; if(ot.estadoActual!=="Operativo") ot.estadoActual="Operativo"; ot.fechaCierre=v.fechaCierre; }
  },
  baja: {
    label:"Dar de baja", icon:"📉", desc:"Documento de baja",
    danger:true,
    fields:[
      {k:"folioBaja", label:"Folio del documento de baja", type:"text", req:true},
      {k:"responsable", label:"Responsable interno (baja)", type:"select", req:true, opts:()=>optList(State.catalogos.responsables)},
      {k:"fechaBaja", label:"Fecha de la baja", type:"date", req:true},
      {k:"motivo", label:"Motivo de la baja", type:"textarea", req:true, full:true}
    ],
    apply(ot,v){ pushEvento(ot,"baja",v.fechaBaja,v); ot.folios=Object.assign(ot.folios||{},{baja:v.folioBaja}); ot.estado="Baja"; ot.estadoActual="Baja"; }
  }
};

function pushEvento(ot, tipo, fecha, datos){
  ot.eventos = ot.eventos || [];
  ot.eventos.push({ tipo, fecha: fecha||"", datos: Object.assign({}, datos), ts: Date.now() });
}

/* siguiente paso sugerido (estilo "registro en un clic") */
function suggestNext(ot){
  if (ot.estado==="Cerrada" || ot.estado==="Baja") return null;
  const tipos = (ot.eventos||[]).map(e=>e.tipo);
  if (!tipos.includes("terreno") && ot.estado==="Abierta") return "terreno";
  if (ot.estadoActual==="Servicio Técnico") return "retorno";
  if (ot.estadoActual==="No Operativo"){ return tipos.includes("compra") ? "repuestos" : "compra"; }
  if (ot.estadoActual==="Operativo") return "cierre";
  return null;
}

/* ---------------------------------------------------------- *
 * 4. Motor de modal / formularios
 * ---------------------------------------------------------- */
function closeModal(){ $("#modalRoot").innerHTML=""; }
function openForm(opts){
  // opts: {title, icon, intro, fields, initial, submitLabel, danger, onSubmit}
  const init = opts.initial || {};
  const root = $("#modalRoot");
  root.innerHTML = `
    <div class="modal-bg" id="mbg">
      <div class="modal" role="dialog" aria-modal="true">
        <header><h3>${opts.icon||""} ${esc(opts.title)}</h3><button class="x" id="mClose" aria-label="Cerrar">✕</button></header>
        <div class="body">
          ${opts.intro?`<p class="intro">${opts.intro}</p>`:""}
          <form id="mForm"><div class="form-grid">${opts.fields.map(f=>fieldHTML(f,init[f.k])).join("")}</div></form>
        </div>
        <footer>
          <button class="btn" id="mCancel">Cancelar</button>
          <button class="btn ${opts.danger?'danger':'primary'}" id="mSave">${esc(opts.submitLabel||"Guardar")}</button>
        </footer>
      </div>
    </div>`;
  const form = $("#mForm");
  const recompute = () => {
    const v = collect(opts.fields, form);
    opts.fields.forEach(f=>{
      if(!f.cond) return;
      const wrap = $(`[data-field="${f.k}"]`, form);
      if(!wrap) return;
      wrap.classList.toggle("cond-hidden", !f.cond(v));
    });
  };
  form.addEventListener("input", recompute);
  form.addEventListener("change", recompute);
  recompute();
  $("#mClose").onclick = $("#mCancel").onclick = closeModal;
  $("#mbg").addEventListener("mousedown", e => { if(e.target.id==="mbg") closeModal(); });
  $("#mSave").onclick = () => {
    const v = collect(opts.fields, form);
    if(!validate(opts.fields, form, v)) { toast("Revisa los campos obligatorios","bad"); return; }
    opts.onSubmit(v);
  };
}
function fieldHTML(f, val){
  const cls = "field" + (f.full?" full":"") + (f.type==="check"?" check":"");
  const reqMark = f.req ? '<span class="req">*</span>' : "";
  const note = f.note ? ` <span class="cond">(${esc(f.note)})</span>` : "";
  let input = "";
  const v = val==null ? "" : val;
  if(f.type==="textarea") input = `<textarea name="${f.k}">${esc(v)}</textarea>`;
  else if(f.type==="datalist") input = `<input type="text" name="${f.k}" value="${esc(v)}" autocomplete="off">`;
  else if(f.type==="check") return `<div class="${cls}" data-field="${f.k}"><input type="checkbox" id="f_${f.k}" name="${f.k}" ${v?'checked':''}><label for="f_${f.k}">${esc(f.label)}${reqMark}</label></div>`;
  else if(f.type==="select"){
    const opts = typeof f.opts==="function" ? f.opts() : f.opts;
    input = `<select name="${f.k}"><option value="">— seleccionar —</option>${opts.map(o=>`<option value="${esc(o.v)}" ${o.v===v?'selected':''}>${esc(o.t)}</option>`).join("")}</select>`;
  }
  else if(f.type==="date") input = `<input type="date" name="${f.k}" value="${esc(v)}">`;
  else if(f.type==="monto") input = `<input type="number" name="${f.k}" min="0" step="1" value="${esc(v)}" placeholder="$">`;
  else if(f.type==="number") input = `<input type="number" name="${f.k}" value="${esc(v)}">`;
  else input = `<input type="text" name="${f.k}" value="${esc(v)}" ${f.ro?'readonly':''}>`;
  return `<div class="${cls}" data-field="${f.k}">
    <label>${esc(f.label)}${reqMark}${note}</label>${input}
    ${f.hint?`<span class="hint">${esc(f.hint)}</span>`:""}
    <span class="errmsg">Campo obligatorio</span></div>`;
}
function collect(fields, form){
  const v={};
  fields.forEach(f=>{
    const el = form.elements[f.k];
    if(!el) { v[f.k]=""; return; }
    v[f.k] = f.type==="check" ? el.checked : el.value;
  });
  return v;
}
function isHidden(f,v){ return f.cond && !f.cond(v); }
function validate(fields, form, v){
  let ok=true;
  fields.forEach(f=>{
    const wrap = $(`[data-field="${f.k}"]`, form);
    if(!wrap) return;
    wrap.classList.remove("err");
    if(isHidden(f,v)) return;
    const required = f.req===true;
    const empty = f.type==="check" ? !v[f.k] : (v[f.k]===""||v[f.k]==null);
    if(required && empty){ wrap.classList.add("err"); ok=false; }
  });
  return ok;
}

/* ---------------------------------------------------------- *
 * 5. Acciones de OT
 * ---------------------------------------------------------- */
function runAction(folio, key){
  const ot = getOT(folio); if(!ot) return;
  const a = ACTIONS[key];
  openForm({
    title: a.label, icon:a.icon, danger:a.danger,
    intro: `Expediente <b>${esc(ot.folio)}</b> · ${esc(ot.equipoDesc)}`,
    fields: a.fields,
    submitLabel: "Registrar",
    onSubmit(v){
      a.apply(ot, v);
      saveState();
      closeModal();
      toast("Registrado: " + a.label, "ok");
      maybeCartaSuggestion(ot);
      render();
    }
  });
}
function maybeCartaSuggestion(ot){
  // Si corresponde, propone el cruce con la carta (C2/C3/Baja) — solo aviso
  const eq = getEquipo(ot.inventario); if(!eq) return;
  const tieneMP = eq.carta[MES_ACTUAL]==="X";
  if(ot.estado==="Baja"){ toast("Sugerencia: marca «Baja» en la carta para "+MES_ACTUAL,""); }
  else if(ot.estadoActual==="Servicio Técnico" && tieneMP){ toast("Sugerencia carta: C2 en "+MES_ACTUAL+" (MP no ejecutable)",""); }
}

/* ---------------------------------------------------------- *
 * 6. Vistas
 * ---------------------------------------------------------- */
function render(){
  const [route, arg] = (location.hash.replace(/^#\//,"")||"dashboard").split("/");
  $$("#menu a").forEach(a=>a.classList.toggle("active", a.dataset.route===route));
  $("#b-eq").textContent = SEED.equipos.length;
  $("#b-ot").textContent = State.ots.filter(o=>o.estado==="Abierta"||o.estado==="En proceso").length;
  $("#b-bj").textContent = SEED.bajas.length;
  const app = $("#app");
  const V = {
    dashboard:viewDashboard, equipos:viewEquipos, equipo:()=>viewEquipo(decodeURIComponent(arg||"")),
    carta:viewCarta, correctivos:viewCorrectivos, correctivo:()=>viewCorrectivo(decodeURIComponent(arg||"")),
    bajas:viewBajas, catalogos:viewCatalogos
  };
  app.innerHTML = (V[route]||viewDashboard)();
  document.body.classList.remove("nav-open");
  try { window.scrollTo(0,0); } catch(_) {}
  if(route==="equipos") wireEquipos();
  if(route==="carta") wireCarta();
  if(route==="correctivos") wireCorrectivos();
}

/* ----- Tablero ----- */
function viewDashboard(){
  const eqs = equipos();
  const byEstado = {Operativo:0,"No Operativo":0,"Servicio Técnico":0,Baja:0};
  eqs.forEach(e=>byEstado[e._estado]=(byEstado[e._estado]||0)+1);
  const otsAbiertas = State.ots.filter(o=>o.estado==="Abierta"||o.estado==="En proceso");
  const mpMes = eqs.filter(e=>e.carta[MES_ACTUAL]==="X").length;
  const porFamilia = {};
  eqs.forEach(e=>{ const f=e.familia||"(sin familia)"; porFamilia[f]=(porFamilia[f]||0)+1; });

  const kpi=(k,v,d,extra="")=>`<div class="kpi ${extra}">${k}<div class="v">${v}</div><div class="d">${d}</div></div>`;
  return `
  <div class="page-head"><h1>📊 Tablero</h1><div class="sub">Mantención de equipos médicos críticos · referencia ${fmtDate(HOY)} (${MES_ACTUAL})</div></div>
  ${!storageOK?`<div class="suggest-banner"><span class="ic">⚠️</span><div class="tx">Tu navegador no permite guardar localmente (abriste el archivo sin servidor). Los cambios <b>no persistirán al recargar</b>. Usa <b>Respaldar datos</b> o publica el sistema en un servidor / GitHub Pages.</div></div>`:""}
  <div class="cards">
    ${kpi('<div class="k">🩺 Equipos</div>', eqs.length, 'inventario total', 'click" onclick="location.hash=\'#/equipos\'')}
    ${kpi('<div class="k"><span class="dot" style="background:#047857"></span> Operativos</div>', byEstado.Operativo, 'en servicio')}
    ${kpi('<div class="k"><span class="dot" style="background:#b91c1c"></span> No operativos</div>', byEstado["No Operativo"], 'requieren atención')}
    ${kpi('<div class="k"><span class="dot" style="background:#6d28d9"></span> En servicio técnico</div>', byEstado["Servicio Técnico"], 'fuera del hospital')}
    ${kpi('<div class="k">🔧 OT abiertas</div>', otsAbiertas.length, 'correctivos en curso', 'click" onclick="location.hash=\'#/correctivos\'')}
    ${kpi('<div class="k">🗓️ MP de '+MES_ACTUAL+'</div>', mpMes, 'preventivas programadas', 'click" onclick="location.hash=\'#/carta\'')}
    ${kpi('<div class="k">📉 Bajas</div>', SEED.bajas.length, 'histórico 2023–2026', 'click" onclick="location.hash=\'#/bajas\'')}
  </div>

  <div class="grid2">
    <div class="panel">
      <h2>🔧 Correctivos recientes <span class="count">${State.ots.length} en total</span></h2>
      ${tablaOTs(State.ots.slice().sort((a,b)=>(b.ts||0)-(a.ts||0)).slice(0,8), true)}
      <div class="row" style="margin-top:12px"><button class="btn primary" onclick="App.nuevaOT()">＋ Nueva OT correctiva</button><a class="btn" href="#/correctivos">Ver todos</a></div>
    </div>
    <div class="panel">
      <h2>🩺 Equipos por familia</h2>
      <div class="table-wrap"><table><tbody>
        ${Object.entries(porFamilia).sort((a,b)=>b[1]-a[1]).map(([f,n])=>`
          <tr class="click" onclick="location.hash='#/equipos'"><td class="strong">${esc(f)}</td><td style="text-align:right">${n}</td>
          <td style="width:50%"><div style="background:var(--primary-light);height:8px;border-radius:4px;overflow:hidden"><div style="background:var(--primary);height:8px;width:${Math.round(n/eqs.length*100)}%"></div></div></td></tr>`).join("")}
      </tbody></table></div>
    </div>
  </div>`;
}

/* ----- Equipos (listado) ----- */
function viewEquipos(){
  const cat = State.catalogos;
  return `
  <div class="page-head"><h1>🩺 Equipos</h1><div class="spacer"></div><button class="btn primary" onclick="App.nuevaOT()">＋ Nueva OT correctiva</button></div>
  <div class="toolbar">
    <input type="search" id="qEq" placeholder="Buscar por inventario, equipo, serie, marca, ubicación…">
    <select id="fFam"><option value="">Toda familia</option>${(cat.familias||[]).map(f=>`<option>${esc(f)}</option>`).join("")}</select>
    <select id="fServ"><option value="">Todo servicio</option>${(cat.servicios||[]).map(s=>`<option>${esc(s)}</option>`).join("")}</select>
    <select id="fEst"><option value="">Todo estado</option>${Object.keys(ESTADO_EQ).map(s=>`<option>${esc(s)}</option>`).join("")}</select>
  </div>
  <div id="eqResult"></div>`;
}
function wireEquipos(){
  const render = () => {
    const q = $("#qEq").value.trim().toLowerCase();
    const fam=$("#fFam").value, serv=$("#fServ").value, est=$("#fEst").value;
    let list = equipos().filter(e=>{
      if(fam && e.familia!==fam) return false;
      if(serv && e.servicio!==serv) return false;
      if(est && e._estado!==est) return false;
      if(q){ const blob=`${e.inventario} ${e.equipo} ${e.serie} ${e.marca} ${e.modelo} ${e.ubicacion} ${e.servicio} ${e.responsable}`.toLowerCase(); if(!blob.includes(q)) return false; }
      return true;
    });
    const total=list.length, cap=400; const shown=list.slice(0,cap);
    $("#eqResult").innerHTML = `
      <div class="row" style="margin-bottom:10px"><span class="muted small">${total} equipo(s)${total>cap?` · mostrando ${cap}, refina la búsqueda`:""}</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Inventario</th><th>Equipo</th><th>Familia</th><th>Servicio / Ubicación</th><th>Marca / Modelo</th><th>Responsable</th><th>Estado</th></tr></thead>
        <tbody>${shown.map(e=>`
          <tr class="click" onclick="location.hash='#/equipo/${encodeURIComponent(e.inventario||e.id)}'">
            <td class="strong nowrap">${esc(e.inventario||"—")}</td>
            <td>${esc(e.equipo)}</td>
            <td><span class="pill">${esc(e.familia||"—")}</span></td>
            <td>${esc(e.servicio||"—")}<div class="muted small">${esc(e.ubicacion||"")}</div></td>
            <td>${esc(e.marca||"—")}<div class="muted small">${esc(e.modelo||"")}</div></td>
            <td class="nowrap">${esc(e.responsable||"—")}</td>
            <td>${estadoTag(e._estado)}</td>
          </tr>`).join("") || `<tr><td colspan="7" class="empty">Sin resultados</td></tr>`}
        </tbody></table></div>`;
  };
  ["qEq"].forEach(id=>$("#"+id).addEventListener("input", render));
  ["fFam","fServ","fEst"].forEach(id=>$("#"+id).addEventListener("change", render));
  render();
}

/* ----- Ficha de equipo + expedientes ----- */
function viewEquipo(inv){
  const e = getEquipo(inv) || equipos().find(x=>x.id===inv);
  if(!e) return `<div class="panel"><p>Equipo no encontrado. <a href="#/equipos">Volver</a></p></div>`;
  const ots = otsDe(e.inventario).slice().sort((a,b)=>(b.ts||0)-(a.ts||0));
  const m=(l,v)=>`<div class="m"><div class="l">${l}</div><div class="vv">${esc(v||"—")}</div></div>`;
  return `
  <div class="breadcrumb"><a href="#/equipos">Equipos</a> › ${esc(e.equipo)} ${esc(e.inventario||"")}</div>
  <div class="page-head"><h1>${esc(e.equipo)}</h1> ${estadoTag(e._estado)}<div class="spacer"></div>
    <button class="btn primary" onclick="App.nuevaOT('${esc(e.inventario)}')">🔧 Abrir OT correctiva</button></div>

  <div class="panel">
    <h2>Identidad del equipo</h2>
    <div class="meta-grid">
      ${m("N° Inventario",e.inventario)} ${m("N° Serie",e.serie)} ${m("N° Carpeta",e.carpeta)}
      ${m("Familia",e.familia)} ${m("Marca",e.marca)} ${m("Modelo",e.modelo)}
      ${m("Servicio clínico",e.servicio)} ${m("Unidad",e.unidad)} ${m("Ubicación",e.ubicacion)}
      ${m("Procedencia",e.procedencia)} ${m("Clasificación",e.clasificacion)} ${m("Año instalación",e.anioInstalacion)}
      ${m("Frecuencia MP",e.frecuencia)} ${m("Responsable MP",e.responsable)} ${m("Vida útil residual",e.vidaUtil)}
    </div>
    ${e.observacion?`<hr class="sep"><div class="kv"><b>Observación:</b> ${esc(e.observacion)}</div>`:""}
  </div>

  <div class="panel">
    <h2>🗓️ Carta MP 2026 <span class="count">click en un mes para editar</span></h2>
    <div class="carta-wrap"><table class="carta"><thead><tr>${MESES.map(mm=>`<th class="${mm===MES_ACTUAL?'':''}">${mm}${mm===MES_ACTUAL?' •':''}</th>`).join("")}</tr></thead>
      <tbody><tr>${MESES.map(mm=>`<td class="mes" onclick="App.editCarta('${esc(e.inventario)}','${mm}')">${codeCell(e.carta[mm])}</td>`).join("")}</tr></tbody></table></div>
    ${cartaLegend()}
  </div>

  <div class="panel">
    <h2>🔧 Expedientes correctivos <span class="count">${ots.length}</span></h2>
    ${tablaOTs(ots, true) }
  </div>`;
}

/* ----- Carta MP (grilla) ----- */
function viewCarta(){
  const cat=State.catalogos;
  return `
  <div class="page-head"><h1>🗓️ Carta MP 2026</h1><div class="sub">Carta Gantt de mantención preventiva · click en una celda para registrar el resultado del mes</div></div>
  <div class="toolbar">
    <input type="search" id="qC" placeholder="Buscar equipo / inventario / serie…">
    <select id="cFam"><option value="">Toda familia</option>${(cat.familias||[]).map(f=>`<option>${esc(f)}</option>`).join("")}</select>
    <select id="cServ"><option value="">Todo servicio</option>${(cat.servicios||[]).map(s=>`<option>${esc(s)}</option>`).join("")}</select>
    <select id="cResp"><option value="">Todo responsable</option>${(cat.responsables||[]).map(s=>`<option>${esc(s)}</option>`).join("")}</select>
  </div>
  ${cartaLegend()}
  <div id="cResult"></div>`;
}
function cartaLegend(){
  return `<div class="legend">${Object.entries(CODES).map(([k,c])=>`<span>${codeCell(k)} ${esc(c.label)}</span>`).join("")}</div>`;
}
function wireCarta(){
  const render = () => {
    const q=$("#qC").value.trim().toLowerCase(), fam=$("#cFam").value, serv=$("#cServ").value, resp=$("#cResp").value;
    let list = equipos().filter(e=>{
      if(fam&&e.familia!==fam) return false;
      if(serv&&e.servicio!==serv) return false;
      if(resp&&e.responsable!==resp) return false;
      if(q){ const b=`${e.inventario} ${e.equipo} ${e.serie} ${e.marca}`.toLowerCase(); if(!b.includes(q)) return false; }
      return true;
    });
    const cap=150, total=list.length, shown=list.slice(0,cap);
    $("#cResult").innerHTML = `
      <div class="row" style="margin-bottom:10px"><span class="muted small">${total} equipo(s)${total>cap?` · mostrando ${cap}, refina los filtros`:""}</span></div>
      <div class="carta-wrap"><table class="carta">
        <thead><tr><th style="text-align:left">Equipo</th><th style="text-align:left">Servicio</th>${MESES.map(mm=>`<th>${mm}${mm===MES_ACTUAL?' •':''}</th>`).join("")}</tr></thead>
        <tbody>${shown.map(e=>`<tr>
          <td class="meta" title="${esc(e.equipo)} ${esc(e.inventario)}"><a href="#/equipo/${encodeURIComponent(e.inventario||e.id)}">${esc(e.equipo)}</a><div class="muted small">${esc(e.inventario)}</div></td>
          <td class="meta muted small">${esc(e.servicio)}</td>
          ${MESES.map(mm=>`<td class="mes" onclick="App.editCarta('${esc(e.inventario)}','${mm}',true)">${codeCell(e.carta[mm])}</td>`).join("")}
        </tr>`).join("") || `<tr><td colspan="14" class="empty">Sin resultados</td></tr>`}
        </tbody></table></div>`;
  };
  $("#qC").addEventListener("input", render);
  ["cFam","cServ","cResp"].forEach(id=>$("#"+id).addEventListener("change", render));
  render();
}

/* ----- Correctivos (listado) ----- */
function viewCorrectivos(){
  return `
  <div class="page-head"><h1>🔧 Mantención correctiva</h1><div class="spacer"></div><button class="btn primary" onclick="App.nuevaOT()">＋ Nueva OT</button></div>
  <div class="toolbar">
    <input type="search" id="qOT" placeholder="Buscar por folio, equipo, inventario, técnico…">
    <select id="fOTEst"><option value="">Todo estado</option>${Object.keys(ESTADO_OT).map(s=>`<option>${esc(s)}</option>`).join("")}</select>
  </div>
  <div id="otResult"></div>`;
}
function wireCorrectivos(){
  const render=()=>{
    const q=$("#qOT").value.trim().toLowerCase(), est=$("#fOTEst").value;
    let list=State.ots.filter(o=>{
      if(est&&o.estado!==est) return false;
      if(q){ const b=`${o.folio} ${o.equipoDesc} ${o.inventario} ${o.tecnico} ${o.servicio}`.toLowerCase(); if(!b.includes(q)) return false; }
      return true;
    }).sort((a,b)=>(b.ts||0)-(a.ts||0));
    $("#otResult").innerHTML = `<div class="row" style="margin-bottom:10px"><span class="muted small">${list.length} expediente(s)</span></div>${tablaOTs(list,false)}`;
  };
  $("#qOT").addEventListener("input",render);
  $("#fOTEst").addEventListener("change",render);
  render();
}
function tablaOTs(list, compact){
  if(!list.length) return `<div class="table-wrap"><div class="empty">Sin expedientes correctivos.${compact?'':' Crea uno con «Nueva OT».'}</div></div>`;
  return `<div class="table-wrap"><table>
    <thead><tr><th>Folio</th><th>Equipo</th>${compact?'':'<th>Servicio</th>'}<th>Técnico</th><th>Estado equipo</th><th>OT</th></tr></thead>
    <tbody>${list.map(o=>`<tr class="click" onclick="location.hash='#/correctivo/${encodeURIComponent(o.folio)}'">
      <td class="strong nowrap">${esc(o.folio)}</td>
      <td>${esc(o.equipoDesc)}<div class="muted small">${esc(o.inventario||"")}</div></td>
      ${compact?'':`<td>${esc(o.servicio||"—")}</td>`}
      <td class="nowrap">${esc(o.tecnico||"—")}</td>
      <td>${estadoTag(o.estadoActual||"—")}</td>
      <td><span class="tag ${ESTADO_OT[o.estado]||'gray'}">${esc(o.estado)}</span></td>
    </tr>`).join("")}</tbody></table></div>`;
}

/* ----- Expediente (OT) ----- */
function viewCorrectivo(folio){
  const ot = getOT(folio);
  if(!ot) return `<div class="panel"><p>Expediente no encontrado. <a href="#/correctivos">Volver</a></p></div>`;
  const eq = getEquipo(ot.inventario);
  const sug = suggestNext(ot);
  const terminal = ot.estado==="Cerrada"||ot.estado==="Baja";
  const folios = ot.folios||{};
  const m=(l,v)=>`<div class="m"><div class="l">${l}</div><div class="vv">${esc(v||"—")}</div></div>`;

  // botones de acción
  const order = ["terreno","compra","repuestos","visita","envio","retorno","cierre","baja"];
  const btns = order.map(k=>{
    const a=ACTIONS[k];
    const dis = terminal;
    return `<button onclick="App.action('${esc(ot.folio)}','${k}')" ${dis?'disabled':''} class="${k===sug?'hot':''}">
      <div class="t"><span class="ic">${a.icon}</span> ${esc(a.label)} ${k===sug?'<span class="pill" style="background:var(--primary-light);color:var(--primary-dark)">sugerido</span>':''}</div>
      <div class="s">${esc(a.desc)}</div></button>`;
  }).join("");

  // sugerencia de cruce con la carta
  let banner="";
  if(eq){
    const tieneMP = eq.carta[MES_ACTUAL]==="X";
    let code=null,txt="";
    if(ot.estado==="Baja"){ code="Baja"; txt=`Equipo dado de baja → marcar <b>Baja</b> en la carta de ${MES_ACTUAL}.`; }
    else if(ot.estadoActual==="Servicio Técnico" && tieneMP){ code="C2"; txt=`Equipo en servicio técnico con MP programada en ${MES_ACTUAL} → corresponde <b>C2</b> en la carta.`; }
    else if(ot.estadoActual==="No Operativo" && (ot.eventos||[]).some(e=>e.tipo==="compra") && tieneMP){ code="C3"; txt=`Equipo no operativo esperando repuestos con MP en ${MES_ACTUAL} → corresponde <b>C3</b>.`; }
    if(code) banner=`<div class="suggest-banner"><span class="ic">💡</span><div class="tx">${txt}</div><button class="btn sm" onclick="App.aplicarCarta('${esc(ot.inventario)}','${MES_ACTUAL}','${code}')">Aplicar ${code} a la carta</button></div>`;
  }

  return `
  <div class="breadcrumb"><a href="#/correctivos">Correctivos</a> › ${esc(ot.folio)}</div>
  <div class="page-head"><h1>${esc(ot.folio)}</h1> ${estadoTag(ot.estadoActual||"—")} <span class="tag ${ESTADO_OT[ot.estado]||'gray'}">${esc(ot.estado)}</span>
    <div class="spacer"></div>${ot.inventario?`<a class="btn" href="#/equipo/${encodeURIComponent(ot.inventario)}">Ver ficha del equipo</a>`:""}</div>

  ${banner}

  <div class="panel">
    <h2>Datos heredados de la OT</h2>
    <div class="meta-grid">
      ${m("Folio SIGEM",ot.folio)} ${m("Fecha de la OT",fmtDate(ot.fechaOT))} ${m("Técnico asignado",ot.tecnico)}
      ${m("Equipo",ot.equipoDesc)} ${m("N° Inventario",ot.inventario)} ${m("N° Serie",ot.serie)}
      ${m("Servicio clínico",ot.servicio)} ${m("Estado inicial",ot.estadoInicial)} ${m("Estado actual",ot.estadoActual)}
    </div>
    <hr class="sep">
    <div class="kv"><b>Requerimiento:</b> ${esc(ot.requerimiento||"—")}</div>
    ${Object.values(folios).some(Boolean)?`<hr class="sep"><div class="row small">
      ${folios.cotizacion?`<span class="pill">Cotización: ${esc(folios.cotizacion)}</span>`:""}
      ${folios.informeTecnico?`<span class="pill">Informe Téc.: ${esc(folios.informeTecnico)}</span>`:""}
      ${folios.oc?`<span class="pill">OC: ${esc(folios.oc)}</span>`:""}
      ${folios.hojaEnvio?`<span class="pill">Hoja envío: ${esc(folios.hojaEnvio)}</span>`:""}
      ${folios.reporte?`<span class="pill">Reporte: ${esc(folios.reporte)}</span>`:""}
      ${folios.guia?`<span class="pill">Guía despacho: ${esc(folios.guia)}</span>`:""}
      ${folios.baja?`<span class="pill">Doc. baja: ${esc(folios.baja)}</span>`:""}
    </div>`:""}
  </div>

  <div class="grid2">
    <div class="panel">
      <h2>Menú de acciones ${terminal?'<span class="count">expediente cerrado</span>':''}</h2>
      <div class="action-menu">${btns}</div>
    </div>
    <div class="panel">
      <h2>Historial del expediente <span class="count">${(ot.eventos||[]).length} evento(s)</span></h2>
      ${timelineHTML(ot)}
    </div>
  </div>`;
}
function timelineHTML(ot){
  const evs=(ot.eventos||[]).slice().sort((a,b)=>(a.ts||0)-(b.ts||0));
  if(!evs.length) return `<p class="muted">Aún sin registros. Usa el menú de acciones (sugerido: <b>Reparar en terreno</b>).</p>`;
  return `<div class="timeline">${evs.map(ev=>{
    const a=ACTIONS[ev.tipo]||{label:ev.tipo,icon:"•"};
    const cls = ev.tipo==="cierre"?"close":ev.tipo==="baja"?"baja":"";
    const d=ev.datos||{};
    const lines=Object.entries(d).filter(([k,v])=>v!==""&&v!=null&&v!==false).map(([k,v])=>{
      const f=(a.fields||[]).find(x=>x.k===k);
      const lbl=f?f.label:k;
      let val = v===true?"Sí":v;
      if(/fecha/i.test(k)) val=fmtDate(v);
      return `<div><b>${esc(lbl)}:</b> ${esc(val)}</div>`;
    }).join("");
    return `<div class="ev ${cls}">
      <div class="when">${fmtDate(ev.fecha)}${ev._seed?' · registro histórico':''}</div>
      <div class="head">${a.icon} ${esc(a.label)}</div>
      <div class="body">${lines||'<span class="muted">—</span>'}</div></div>`;
  }).join("")}</div>`;
}

/* ----- Bajas ----- */
function viewBajas(){
  const list=SEED.bajas.slice().sort((a,b)=>(b.anio||"").localeCompare(a.anio||""));
  return `
  <div class="page-head"><h1>📉 Bajas</h1><div class="sub">Equipos dados de baja · histórico 2023–2026 (${list.length})</div></div>
  <div class="toolbar"><input type="search" id="qB" placeholder="Buscar…" oninput="App.filterBajas(this.value)">
    <select id="fBAnio" onchange="App.filterBajas()"><option value="">Todo año</option>${[...new Set(list.map(b=>b.anio))].map(a=>`<option>${esc(a)}</option>`).join("")}</select></div>
  <div id="bResult">${tablaBajas(list)}</div>`;
}
function tablaBajas(list){
  return `<div class="table-wrap"><table>
    <thead><tr><th>Año</th><th>Inventario</th><th>Equipo</th><th>Servicio</th><th>Marca / Modelo</th><th>Motivo</th></tr></thead>
    <tbody>${list.map(b=>`<tr>
      <td><span class="pill">${esc(b.anio)}</span></td><td class="strong nowrap">${esc(b.inventario||"—")}</td>
      <td>${esc(b.equipo)}</td><td>${esc(b.servicio||"—")}</td><td>${esc(b.marca||"")}<div class="muted small">${esc(b.modelo||"")}</div></td>
      <td class="small">${esc(b.motivo||"—")}</td></tr>`).join("") || `<tr><td colspan="6" class="empty">Sin resultados</td></tr>`}
    </tbody></table></div>`;
}

/* ----- Catálogos ----- */
function viewCatalogos(){
  const c=State.catalogos;
  const block=(titulo,key,arr)=>`<div class="panel"><h2>${titulo} <span class="count">${(arr||[]).length}</span></h2>
    <div class="row" style="gap:6px">${(arr||[]).map(x=>`<span class="pill">${esc(x)}</span>`).join("")||'<span class="muted">vacío</span>'}</div></div>`;
  return `
  <div class="page-head"><h1>📚 Catálogos</h1><div class="sub">Listas compartidas (derivadas de la Programación MP 2026)</div></div>
  <div class="grid2">
    ${block("👷 Ingenieros / Responsables","responsables",c.responsables)}
    ${block("🏥 Servicios clínicos","servicios",c.servicios)}
  </div>
  <div class="grid2">
    ${block("🏷️ Familias de equipos","familias",c.familias)}
    ${block("⚙️ Frecuencias MP","frecuencias",c.frecuencias)}
  </div>
  ${block("🏭 Empresas / Marcas / Proveedores","marcas",c.marcas)}
  ${block("🧭 Clasificaciones","clasificaciones",c.clasificaciones)}`;
}

/* ---------------------------------------------------------- *
 * 7. API pública (onclick) + acciones de carta / OT
 * ---------------------------------------------------------- */
const App = {
  nuevaOT(inv){
    const eqs = equipos();
    const dl = eqs.filter(e=>e.inventario).map(e=>`${e.inventario} · ${e.equipo} · ${e.servicio}`);
    const preset = inv ? eqs.find(e=>e.inventario===inv) : null;
    openForm({
      title:"Nueva OT correctiva", icon:"🔧",
      intro:"Apertura del expediente (SIGEM). El equipo aporta el núcleo heredable.",
      fields:[
        {k:"fechaOT", label:"Fecha de la OT", type:"date", req:true},
        {k:"folio", label:"Folio de solicitud SIGEM", type:"text", req:true, hint:"Raíz del expediente"},
        {k:"equipoSel", label:"Equipo (buscar por inventario / nombre)", type:"datalist", req:true, full:true, list:dl, hint:"Selecciona de la lista de 966 equipos"},
        {k:"tecnico", label:"Técnico asignado", type:"select", req:true, opts:()=>optList(State.catalogos.responsables)},
        {k:"estadoInicial", label:"Estado inicial del equipo", type:"select", req:true, opts:[{v:"Operativo",t:"Operativo"},{v:"No Operativo",t:"No Operativo"}]},
        {k:"requerimiento", label:"Requerimiento (falla reportada)", type:"textarea", req:true, full:true}
      ],
      initial: preset ? { equipoSel:`${preset.inventario} · ${preset.equipo} · ${preset.servicio}`, tecnico:preset.responsable } : {},
      submitLabel:"Abrir expediente",
      onSubmit(v){
        const invSel = (v.equipoSel||"").split(" · ")[0].trim();
        const e = getEquipo(invSel);
        if(!e){ toast("Selecciona un equipo válido de la lista","bad"); return; }
        const ot = {
          folio: v.folio.trim(), fechaOT:v.fechaOT, inventario:e.inventario,
          equipoDesc:e.equipo, serie:e.serie, servicio:e.servicio, tecnico:v.tecnico,
          requerimiento:v.requerimiento, estadoInicial:v.estadoInicial,
          estadoActual:v.estadoInicial, estado:"Abierta", folios:{}, eventos:[], ts:Date.now()
        };
        if(getOT(ot.folio)){ toast("Ya existe una OT con ese folio","bad"); return; }
        State.ots.push(ot); saveState(); closeModal();
        toast("OT abierta: "+ot.folio,"ok"); go("#/correctivo/"+encodeURIComponent(ot.folio));
      }
    });
    // habilita datalist
    setTimeout(()=>{
      const wrap=$('[data-field="equipoSel"]'); if(!wrap) return;
      const inp=wrap.querySelector('input'); if(!inp) return;
      const id="dl_eq"; if(!document.getElementById(id)){ const d=document.createElement("datalist"); d.id=id; d.innerHTML=dl.slice(0,966).map(x=>`<option value="${esc(x)}">`).join(""); document.body.appendChild(d); }
      inp.setAttribute("list",id);
    },0);
  },
  action(folio,key){ runAction(folio,key); },
  editCarta(inv, mes, fromGrid){
    const e=getEquipo(inv); const cur=e?e.carta[mes]:"";
    openForm({
      title:`Carta · ${mes}`, icon:"🗓️",
      intro:`${esc(e?e.equipo:'')} ${esc(inv)} — resultado del mes`,
      fields:[{k:"code",label:"Código del mes",type:"select",req:false,opts:CODES_EDIT.map(c=>({v:c,t:c===""?"— vacío —":(CODES[c]?c+" · "+CODES[c].label:c)}))}],
      initial:{code:cur||""}, submitLabel:"Guardar",
      onSubmit(v){ setCarta(inv,mes,v.code); closeModal(); toast("Carta actualizada","ok"); render(); }
    });
  },
  aplicarCarta(inv,mes,code){ setCarta(inv,mes,code); toast(`Carta: ${code} en ${mes}`,"ok"); render(); },
  filterBajas(q){
    q=(q!=null?q:($("#qB")?$("#qB").value:"")).trim().toLowerCase();
    const anio=$("#fBAnio")?$("#fBAnio").value:"";
    const list=SEED.bajas.filter(b=>{
      if(anio&&b.anio!==anio) return false;
      if(q){ const s=`${b.inventario} ${b.equipo} ${b.servicio} ${b.marca} ${b.motivo}`.toLowerCase(); if(!s.includes(q)) return false; }
      return true;
    });
    $("#bResult").innerHTML=tablaBajas(list);
  },
  exportar(){
    const blob=new Blob([JSON.stringify(State,null,2)],{type:"application/json"});
    const a=document.createElement("a"); a.href=URL.createObjectURL(blob);
    a.download="mp2026-respaldo-"+new Date().toISOString().slice(0,10)+".json"; a.click();
    toast("Respaldo descargado","ok");
  },
  importar(file){
    const r=new FileReader();
    r.onload=()=>{ try{ const s=JSON.parse(r.result); if(!s.ots) throw 0; State=s; storageOK=true; saveState(); toast("Respaldo restaurado","ok"); render(); }catch(e){ toast("Archivo inválido","bad"); } };
    r.readAsText(file);
  }
};
window.App = App;

/* ---------------------------------------------------------- *
 * 8. Init
 * ---------------------------------------------------------- */
function init(){
  loadState();
  $("#btnExport").onclick = App.exportar;
  $("#btnImport").onclick = () => $("#fileImport").click();
  $("#fileImport").addEventListener("change", e => { if(e.target.files[0]) App.importar(e.target.files[0]); e.target.value=""; });
  const tgl=$("#navToggle"); if(tgl) tgl.onclick=()=>document.body.classList.toggle("nav-open");
  window.addEventListener("hashchange", render);
  if(!location.hash) location.hash="#/dashboard";
  render();
}
if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", init); else init();

})();
