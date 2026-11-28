// Pagina de resumen de un vuelo (`aer_resumen.html?k=<callsign>|<ts_start_iso>`).
// Muestra el mapa SAT del trayecto (izquierda), el mapa FOV (derecha arriba), la
// foto y los datos del vuelo y de la aeronave en una grilla 2x2. Reusa el motor de
// dibujo del listado (`aer_mapa.js`): mapa SAT, FOV, hover y cielo nocturno.

const Q = new URLSearchParams(location.search);
const CLAVE = Q.get('k') || '';
const esc2 = s => String(s == null ? '' : s).replace(/[&<>"]/g,
  c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const num = (v, dec) => v == null || v === '' || isNaN(+v) ? null
  : (+v).toLocaleString('es-AR', {minimumFractionDigits: dec || 0,
                                  maximumFractionDigits: dec || 0});
const hhmm = iso => {
  const m = /T(\d{2}):(\d{2})/.exec(iso || '');
  return m ? m[1] + ':' + m[2] : null;
};
const bandera = c => /^[a-z]{2}$/i.test(String(c || ''))
  ? '<img class="flag" src="https://flagcdn.com/w20/' + String(c).toLowerCase() +
    '.png" onerror="this.style.display=\'none\'">' : '';

function fila(etiqueta, valor){
  return '<tr><th>' + esc2(etiqueta) + '</th><td>' +
    (valor == null || valor === '' ? '<span class="na">—</span>' : valor) + '</td></tr>';
}
function bloque(titulo, filas){
  return '<h2>' + esc2(titulo) + '</h2>' +
    '<table class="rtabla"><tbody>' + filas.join('') + '</tbody></table>';
}
function mensaje(texto){
  const m = document.getElementById('rmensaje');
  m.hidden = false;
  m.textContent = texto;
}

function pintarFoto(d, f){
  const box = document.getElementById('rfoto');
  const ph = d.photo || f.photo || null;
  const url = ph && (ph.url || ph.thumb);
  box.innerHTML = url
    ? '<img src="' + esc2(url) + '" alt="Foto de la aeronave">'
    : '<div class="rplaceholder">sin foto</div>';
}

function pintarDatos(d, f){
  const fa = d.fa || f.fa || {};
  const ac = d.ac_detail || {};
  const origen = fa.origin || {}, destino = fa.destination || {};
  const pais = d.country_name || f.country_name_spa || f.country_name_eng ||
    d.country || f.country || '';
  // Origen/destino: hora (despegue o aterrizaje) + bandera + SOLO el codigo del
  // aeropuerto + pais.
  const punto = (p, hora) => {
    if(!p || (!p.iata && !p.icao)) return null;
    const cod = p.iata || p.icao || '';
    const pais = p.country_name || p.country || '';
    return [
      hora ? '<span class="rhora">' + esc2(hora) + '</span> ' : '',
      p.country ? bandera(p.country) : '',
      '<b>' + esc2(cod) + '</b>',
      pais ? ' ' + esc2(pais) : '',
    ].join('');
  };
  const modelo = ac.model
    ? (ac.manufacturer ? ac.manufacturer + ' ' + ac.model : ac.model)
    : (d.type_label || d.icao_type || f.type_label || null);
  const motor = [ac.engine_type, ac.engine_count ? ac.engine_count + '×' : null]
    .filter(Boolean).join(' ') || d.engine_class || null;
  const mp = d.min_point || {};
  const alt = mp.alt_m == null ? null : num(Math.round(mp.alt_m)) + ' m';
  const gr = mp.elev_deg == null ? null : num(mp.elev_deg, 1) + '°';
  const altitud = alt ? alt + (gr ? ' (' + gr + ')' : '') : null;
  const paso = d.fov_in
    ? (d.fov_in + (d.fov_out && d.fov_out !== d.fov_in ? ' – ' + d.fov_out : ''))
    : null;

  // Matrícula con la bandera y el país en la misma fila.
  const reg = d.registration || f.registration || null;
  const matricula = [
    reg ? '<span class="reg">' + esc2(reg) + '</span>' : null,
    pais ? bandera(d.country || f.country) + esc2(pais) : null,
  ].filter(Boolean).join(' ');
  document.getElementById('raeronave').innerHTML = bloque('Aeronave', [
    fila('Matrícula', matricula || null),
    fila('Modelo', modelo),
    fila('Categoría', d.category_label || d.class_label || d.ac_type_label || null),
    fila('Motor', motor),
  ]);
  document.getElementById('rvuelo').innerHTML = bloque('Vuelo', [
    fila('Paso por FOV', paso),
    fila('Distancia mínima', d.min_dist_km != null
      ? num(d.min_dist_km, 1) + ' km' : null),
    fila('Altitud', altitud),
  ]);
  document.getElementById('rruta').innerHTML = bloque('Ruta', [
    fila('Aerolínea', fa.airline && fa.airline.name
      ? esc2(fa.airline.name) + (fa.airline.iata ? ' (' + esc2(fa.airline.iata) + ')' : '')
      : (fa.iata ? esc2(fa.iata) : null)),
    fila('Origen', punto(origen, hhmm(fa.takeoff))),
    fila('Destino', punto(destino, hhmm(fa.landing))),
  ]);
}

// Mapa vectorial para el PDF: el canvas de MapLibre (WebGL) no se imprime, asi
// que se dibuja el mismo encuadre en SVG (anillos, grados, cardinales, sector
// FOV, "Capilla del Monte" y el trayecto) y ocupa el lugar del mapa en el papel.
function mapaPrint(f){
  const svg = document.getElementById('mapa_print');
  if(!svg || !f || !TRAJ) return;
  const NS = 'http://www.w3.org/2000/svg';
  const C = 500, RAD = 430;
  const rings = TRAJ.rings_km || [25, 50, 65];
  const kmax = rings[rings.length - 1] || 65;
  const k = RAD / kmax;
  const lat0 = TRAJ.center_lat, lon0 = TRAJ.center_lon;
  const P = (lat, lon) => [
    C + (lon - lon0) * 111.32 * Math.cos(lat0 * Math.PI / 180) * k,
    C - (lat - lat0) * 110.57 * k,
  ];
  svg.innerHTML = '';
  const add = (tag, at, txt) => {
    const e = document.createElementNS(NS, tag);
    for(const a in at) e.setAttribute(a, at[a]);
    if(txt != null) e.textContent = txt;
    svg.appendChild(e);
    return e;
  };

  // Sector del FOV (mismo encuadre que el mapa de pantalla).
  const F = TRAJ.fov;
  if(F){
    const rad = F.radius_km || kmax;
    const pts = [[C, C]];
    for(let a = F.az_min; a <= F.az_max; a += 2){
      const q = destino(lat0, lon0, a, rad);
      pts.push(P(q[0], q[1]));
    }
    add('path', {d: 'M' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' L') + ' Z',
      fill: 'rgba(255,255,255,.14)', stroke: 'rgba(255,255,255,.45)',
      'stroke-width': 1.2});
  }
  // Anillos.
  rings.forEach((r, i) => add('circle', {cx: C, cy: C, r: r * k, fill: 'none',
    stroke: BLANCO, 'stroke-opacity': i === rings.length - 1 ? .35 : .28,
    'stroke-width': i === rings.length - 1 ? 1.6 : 1,
    'stroke-dasharray': i === rings.length - 1 ? '1 6' : '14 14'}));
  // Kilometros sobre su anillo.
  rings.forEach(r => {
    const q = destino(lat0, lon0, 247.5, Math.max(1, r - 2));
    const p = P(q[0], q[1]);
    add('text', {x: p[0].toFixed(1), y: p[1].toFixed(1), fill: GRIS,
      'font-size': 18, 'text-anchor': 'middle', 'dominant-baseline': 'middle',
      transform: 'rotate(' + tangente(247.5).toFixed(1) + ' ' + p[0].toFixed(1) + ' ' +
        p[1].toFixed(1) + ')'}, r + ' km');
  });
  // Grados cada 10 en la vuelta exterior (sin los 4 cardinales, que van aparte).
  for(let az = 0; az < 360; az += 10){
    if(az === 0 || az === 90 || az === 180 || az === 270) continue;
    const q = destino(lat0, lon0, az, kmax + 2.4);
    const p = P(q[0], q[1]);
    add('text', {x: p[0].toFixed(1), y: p[1].toFixed(1), fill: GRIS,
      'font-size': 16, 'text-anchor': 'middle', 'dominant-baseline': 'middle'},
      az + '°');
  }
  // Cardinales, un poco mas afuera y en blanco.
  const CARD = {0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO',
                270: 'O', 315: 'NO'};
  Object.keys(CARD).forEach(az => {
    az = +az;
    const q = destino(lat0, lon0, az, kmax + 2.4);
    const p = P(q[0], q[1]);
    add('text', {x: p[0].toFixed(1), y: p[1].toFixed(1), fill: BLANCO,
      'font-size': 28, 'font-weight': 700, 'text-anchor': 'middle',
      'dominant-baseline': 'middle'}, CARD[az]);
  });
  // Observatorio y trayecto.
  add('text', {x: C, y: C - 12, fill: GRIS, 'font-size': 20, 'text-anchor': 'middle'},
    'Capilla del Monte');
  add('circle', {cx: C, cy: C, r: 4, fill: BLANCO});
  const pts = (f.path || []).map(p => P(p[0], p[1]));
  if(pts.length > 1){
    add('polyline', {points: pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '),
      fill: 'none', stroke: BLANCO, 'stroke-width': 2.4, 'stroke-dasharray': '3 7'});
  }
  if(pts.length){
    const b = pts[pts.length - 1];
    const a = pts.length > 1 ? pts[pts.length - 2] : [b[0], b[1] - 1];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 90;
    add('path', {d: 'M0 -16 L5 6 L0 2 L-5 6 Z', fill: BLANCO,
      transform: 'translate(' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) +
        ') rotate(' + ang.toFixed(1) + ')'});
  }
}

// Mapa SAT: el mismo del modal (anillos, sector FOV, trayecto y avión).
function dibujarSat(f){
  MMAP = initMapa('mmap');
  MMAP_READY.then(() => {
    if(MACTUAL !== f) return;
    MMAP.resize();
    dibujarTrayecto(f);
    encuadrar('sat');
  });
}

// Si el contenido de los datos no entra en el alto disponible se escala entero
// (sin scroll): se mide sin transformar y se aplica el factor que lo hace entrar.
function ajustarDatos(){
  const box = document.querySelector('.rdatos');
  const fit = document.getElementById('rfit');
  if(!box || !fit) return;
  fit.style.transform = 'none';
  const alto = fit.getBoundingClientRect().height;
  const cs = getComputedStyle(box);
  // clientHeight incluye padding: el contenido entra en el area interna.
  const disp = box.clientHeight - parseFloat(cs.paddingTop || 0) -
    parseFloat(cs.paddingBottom || 0);
  if(!alto || !disp) return;
  const s = Math.min(1, disp / alto);
  fit.style.transform = s < 0.995 ? 'scale(' + s.toFixed(4) + ')' : 'none';
}

// Alto del FOV: se le reservan ~310 px a los datos (su alto natural con la
// tipografia normal) y el resto es del FOV. En una pantalla alta el lienzo entra
// a todo el ancho (no se limita); en una baja se achica lo justo para que los
// datos se vean enteros, sin scroll.
function altoFov(){
  const col = document.querySelector('.rcol');
  FOV_MAX_ALTO = col ? Math.max(140, Math.round(col.clientHeight - 320)) : null;
}

// Mapa FOV: si el vuelo no cruzó el sector, queda el aviso. El dibujo en sí es
// el de `aer_mapa.js` (mismo motor que el modal).
function pintarFovVuelo(f){
  const caja = document.getElementById('rfovbox');
  if(!(f.fov_az && TRAJ.fov)){
    caja.classList.add('sinfov');
    document.getElementById('rfovmsg').hidden = false;
    return;
  }
  caja.classList.remove('sinfov');
  document.getElementById('rfovmsg').hidden = true;
  MFOV_ON = true;
  MODO = 'fov';      // el cielo (AST) redibuja el FOV cuando termina de cargar
  altoFov();
  requestAnimationFrame(() => {
    if(MACTUAL !== f) return;
    dibujarFov(f);
    requestAnimationFrame(ajustarDatos);
  });
}

// El cielo de AST necesita config y catálogo: si la red demora, se reintenta el
// FOV cada 700 ms hasta que estén (sin depender de un refresh de la página).
function esperarCielo(){
  let n = 0;
  const tick = () => {
    if(!MACTUAL || !MFOV_ON) return;
    const A = window.AST;
    if(A && A.cat && A.cfg && A.cfg.noche) return;
    if(++n > 30) return;
    if(TRAJ && TRAJ.fov) dibujarFov(MACTUAL);
    setTimeout(tick, 700);
  };
  setTimeout(tick, 700);
}

function arrancar(){
  // Precarga del catálogo en paralelo con los datos del vuelo.
  if(typeof astCieloCargar === 'function') astCieloCargar();
  if(!CLAVE){
    mensaje('Falta el vuelo: abrí el resumen desde la columna Mapas del listado.');
    return;
  }
  const iso = String(CLAVE).split('|')[1] || '';
  const dia = dayKey(iso);
  if(!dia){ mensaje('La clave del vuelo no tiene fecha.'); return; }
  const ymd = dia.replace(/-/g, '');
  const trayectos = getJson('trayectos_' + ymd + '.json');
  // El detalle puede faltar (día viejo): un solo intento y se sigue con lo básico.
  const detalle = getJson('detalle_' + ymd + '.json', 1).catch(() => null);

  trayectos.then(tr => {
    const f = (tr.flights || []).find(x => x.k === CLAVE) ||
      (tr.flights || []).find(x => String(x.k).split('|')[1] === iso);
    if(!f){ mensaje('Ese vuelo no está en el snapshot publicado.'); return; }
    TRAJ = tr;
    MACTUAL = f;
    document.title = (f.callsign || 'Vuelo') + ' · Resumen | Estación de rastreo aéreo';
    // El mapa y el FOV salen con el primer JSON; los datos llegan enseguida.
    dibujarSat(f);
    mapaPrint(f);
    pintarFovVuelo(f);
    esperarCielo();
    window.addEventListener('resize', () => {
      if(MMAP){ MMAP.resize(); encuadrar('sat'); }
      if(f.fov_az && TRAJ.fov){
        altoFov();
        requestAnimationFrame(() => { dibujarFov(f); requestAnimationFrame(ajustarDatos); });
      }
      ajustarDatos();
    });
    detalle.then(dt => {
      const d = (dt && dt.flights && (dt.flights[CLAVE] || dt.flights[f.k])) || {};
      if(d.ts_start && !f.ts_start) f.ts_start = d.ts_start;
      // El `fov_az` viaja en los trayectos nuevos; si el JSON es viejo, lo trae el
      // detalle (es el que decide si se dibuja el mapa FOV).
      const teniaFov = !!(f.fov_az && TRAJ.fov);
      if(d.fov_az != null) f.fov_az = d.fov_az;
      if(d.fov != null) f.fov = d.fov;
      pintarFoto(d, f);
      pintarDatos(d, f);
      requestAnimationFrame(ajustarDatos);
      if(!teniaFov && f.fov_az && TRAJ.fov) pintarFovVuelo(f);
    });
  }).catch(() => mensaje('No se pudieron cargar los datos del vuelo.'));
}

// Guardar PDF: dialogo de impresion del navegador (ahi se elige PDF). El CSS de
// `@media print` deja la ficha en una pagina apaisada sin los botones.
const rpdf = document.getElementById('rpdf');
if(rpdf) rpdf.addEventListener('click', () => window.print());

// Vista previa del mapa vectorial sin imprimir (`?print=1`) y regeneracion antes
// de imprimir (por si el vuelo se cargo despues del primer dibujo).
if(Q.get('print') === '1') document.body.classList.add('print');
window.addEventListener('beforeprint', () => { if(MACTUAL) mapaPrint(MACTUAL); });

arrancar();
