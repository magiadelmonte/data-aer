// Modal de trayectoria: todo el mapa vive acá. Depende de aer_iconos.js (ICONS) y de aer_tabla.js (bearing, distKm, hourMin, WEEK_REFRESH_MS).
// ============================================================
// Modal de trayectoria (vuelos de hoy): mapa plano oscuro + 3 anillos
// ============================================================
let TRAJ = { flights: [], rings_km: [25, 50, 65] };
const TKEY = {};                       // k -> vuelo con trayectoria
const TRAJ_DIAS = {};                  // 'yyyy-mm-dd' -> payload del día (trayectos_AAAAMMDD.json)
const TRAJ_PEDIDOS = {};               // 'yyyy-mm-dd' -> descarga en curso (evita pedir dos veces)
// Basemap: CARTO Dark Matter (vectorial, plano, con etiquetas; gratis con atribución)
// Mapa plano y oscuro: sin relieve.
const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
// Recolor de los azules del estilo Nova: todo color con matiz azul/cian/índigo se pasa a TINTE.
// h = matiz destino (0-360; 40 = ocre del sitio) y s = fracción de saturación que se conserva (0 = gris puro, 1 = igual de saturado).
const TINTE = { h: 40, s: 0.30 };
const AZUL_H = [165, 265], AZUL_S_MIN = 0.12;   // rango de matiz que se considera "azul" y saturación mínima
// Aclareo del mapa base: se suma esta fracción de la luminosidad que falta hasta el blanco
// (0 = estilo original; 0,14 ≈ tierras #0e0e0e -> #2f2f2f, más del doble de brillo).
// Los halos de las etiquetas quedan oscuros para no perder contraste.
const ACLARAR = 0.02;
// Colores del skin (aer_skin.css, los mismos que el overlay mapa_aer). Los fallbacks
// son la paleta 3450, para que el mapa se dibuje igual si el CSS no esta.
function cssVar(name, fallback){
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}
function alfaC(hex, a){
  const c = parseColor(hex);
  return c ? 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')' : hex;
}
const BLANCO = cssVar('--c11', '#ffffff');     // anillos, sector, trayectos, textos
const ROJO = cssVar('--c7', '#ff4d4d');        // trayecto con altura / punto "alto"
const GRIS = cssVar('--c8', '#ced19f');        // grilla y textos del FOV
const SIERRA = cssVar('--c1', '#b4bf41');      // silueta del cerro (color 1 del skin)
const MAP_BG = cssVar('--c5', '#000702');      // fondo del mapa
const CELESTE = alfaC(cssVar('--c12', '#9ab87a'), .5);   // lineas y rotulos del base
function parseColor(v){
  let m = /^#([0-9a-f]{3,8})$/i.exec(v);
  if(m){
    let x = m[1]; if(x.length < 6) x = x.split('').map(c => c + c).join('');
    return {r: parseInt(x.slice(0,2),16), g: parseInt(x.slice(2,4),16), b: parseInt(x.slice(4,6),16),
            a: x.length === 8 ? parseInt(x.slice(6,8),16) / 255 : 1};
  }
  m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?\s*\)$/i.exec(v);
  if(m) return {r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4])};
  m = /^hsla?\(\s*([\d.]+)(?:deg)?[ ,]+([\d.]+)%[ ,]+([\d.]+)%(?:[ ,/]+([\d.]+%?))?\s*\)$/i.exec(v);
  if(m){
    const c = hsl2rgb(+m[1], +m[2] / 100, +m[3] / 100);
    return {r: c[0], g: c[1], b: c[2], a: m[4] == null ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4])};
  }
  return null;
}
function rgb2hsl(r, g, b){
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if(d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function hsl2rgb(h, s, l){
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
function recolorAzul(v){     // un color: los azules/cianes pasan al tinte del sitio
  const c = parseColor(v); if(!c) return v;
  const [h, s, l] = rgb2hsl(c.r, c.g, c.b);
  if(h < AZUL_H[0] || h > AZUL_H[1] || s < AZUL_S_MIN) return v;
  const n = hsl2rgb(TINTE.h, s * TINTE.s, l);
  return 'rgba(' + n[0] + ',' + n[1] + ',' + n[2] + ',' + c.a + ')';
}
function aclararColor(v){    // un color: sube la luminosidad conservando matiz y saturación
  const c = parseColor(v); if(!c) return v;
  const [h, s, l] = rgb2hsl(c.r, c.g, c.b);
  const n = hsl2rgb(h, s, l + (1 - l) * ACLARAR);
  return 'rgba(' + n[0] + ',' + n[1] + ',' + n[2] + ',' + c.a + ')';
}
function mapColores(v, fn){  // recorre arrays/objetos (expresiones, stops) y aplica fn solo a strings de color
  if(Array.isArray(v)) return v.map(x => mapColores(x, fn));
  if(v && typeof v === 'object'){ for(const k in v) v[k] = mapColores(v[k], fn); return v; }
  if(typeof v !== 'string') return v;
  return fn(v);
}
function recolorAzules(v){ return mapColores(v, recolorAzul); }
// Etiquetas del mapa base: "Capilla del Monte" se parte en dos renglones ("Capilla del" / "Monte").
function partirCapilla(tf){
  let base;
  if(typeof tf === 'string'){   // plantilla "{name}" -> expresión
    const parts = tf.split(/(\{[^}]+\})/).filter(Boolean)
      .map(x => /^\{.+\}$/.test(x) ? ['to-string', ['coalesce', ['get', x.slice(1, -1)], '']] : x);
    if(parts.length === 0) return tf;   // text-field vacío: se deja como está
    base = parts.length === 1 ? parts[0] : ['concat', ...parts];
  } else if(Array.isArray(tf) && tf[0] === 'step'){
    // text-field que cambia con el zoom: "zoom" solo puede ser la entrada de un "step" de primer nivel,
    // así que se transforma cada salida del step (índices pares desde el 2) y no la expresión completa.
    return tf.map((x, i) => (i >= 2 && i % 2 === 0) ? partirCapilla(x) : x);
  } else if(Array.isArray(tf) && tf[0] !== 'format' && JSON.stringify(tf).indexOf('"zoom"') < 0){
    base = ['to-string', tf];
  } else return tf;
  return ['let', 'n', base, ['case', ['==', ['var', 'n'], 'Capilla del Monte'], 'Capilla del\nMonte', ['var', 'n']]];
}
let MMAP = null, MMAP_READY = null, MACTUAL = null;
let MTRAJ_IDS = [], MPLANE = null;

function trajOf(k){                      // trayecto del vuelo (trayectos_AAAAMMDD.json)
  return TKEY[k] || null;
}
const diaDeClave = k => dayKey(String(k).split('|')[1] || '');   // fecha del vuelo

function cargarDia(day, force){
  // Baja el JSON del día (una vez por sesión; `force` refresca el día en curso).
  if(!day) return Promise.resolve(null);
  if(!force && TRAJ_DIAS[day]) return Promise.resolve(TRAJ_DIAS[day]);
  if(!force && TRAJ_PEDIDOS[day]) return TRAJ_PEDIDOS[day];
  // getJson() (aer_tabla.js) reintenta 3 veces: el publish reescribe el día entero.
  const pedido = getJson('trayectos_' + day.replace(/-/g, '') + '.json')
    .then(j => {
      j = j || {flights: []};
      Object.keys(TKEY).forEach(k => { if(diaDeClave(k) === day) delete TKEY[k]; });
      (j.flights || []).forEach(f => { TKEY[f.k] = f; });
      TRAJ_DIAS[day] = j;
      marcarFilas();
      return j;
    })
    .finally(() => { delete TRAJ_PEDIDOS[day]; });
  TRAJ_PEDIDOS[day] = pedido;
  return pedido;
}

function cargarHoy(force){
  const day = (typeof DATA !== 'undefined' && DATA.today) ||
    new Date().toLocaleDateString('en-CA');
  return cargarDia(day, force).catch(() => {});
}

function marcarFilas(){
  document.querySelectorAll('.mlink[data-k]').forEach(a => {
    a.title = a.dataset.modo === 'fov' ? 'Mapa del sector FOV' : 'Mapa del trayecto';
  });
  // El día en curso se precarga (es el que se abre y el que cambia); los demás
  // días de la ventana se bajan recién al abrir su mapa.
  cargarHoy(false);
}

function destino(lat, lon, brg, km){
  // Punto de destino por rumbo/distancia (fórmula directa sobre esfera).
  const R = 6371, d = km / R, b = toRad(brg);
  const f1 = toRad(lat), l1 = toRad(lon);
  const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(f1),
                             Math.cos(d) - Math.sin(f1) * Math.sin(f2));
  return [f2 * 180 / Math.PI, ((l2 * 180 / Math.PI + 540) % 360) - 180];
}

// Arma el estilo del mapa (recolor de CARTO en 3 niveles de tolerancia).
function estiloMapa(base, nivel){
  const st = JSON.parse(base);
  if(nivel >= 1){
    (st.layers || []).forEach(l => {
      if(!l.paint) return;
      l.paint = recolorAzules(l.paint);               // por si quedara algún azul
      for(const k in l.paint){                         // tierras, aguas, rutas, bordes y textos más visibles
        if(!/color/.test(k) || /halo/.test(k)) continue;   // los halos de texto quedan oscuros (contraste)
        l.paint[k] = mapColores(l.paint[k], aclararColor);
      }
    });
    (st.layers || []).forEach(l => {
      if(l.type === 'line'){
        l.paint = l.paint || {};
        l.paint['line-color'] = CELESTE;
      } else if(l.type === 'symbol'){
        l.paint = l.paint || {};
        l.paint['text-color'] = CELESTE;
        l.paint['text-halo-color'] = alfaC(MAP_BG, .92);
        if(l.paint['icon-color'] !== undefined) l.paint['icon-color'] = CELESTE;
      }
    });
    const bg = (st.layers || []).find(l => l.type === 'background');
    if(bg){ bg.paint = bg.paint || {}; bg.paint['background-color'] = MAP_BG; }
  }
  if(nivel >= 2){
    (st.layers || []).forEach(l => {
      if(l.type === 'symbol' && l.layout && l.layout['text-field']) l.layout['text-field'] = partirCapilla(l.layout['text-field']);
    });
  }
  return st;
}

// Rótulo del mapa con el mismo estilo que mapa_sat: el texto va en un span que se
// puede girar (para que quede paralelo a su anillo o radial en la marca de acimut).
// Rótulos y marcas del mapa (DOM, no capas): se guardan para poder sacarlos
// cuando se re-aplica el estilo del basemap y se vuelven a dibujar (si no,
// quedaban duplicados).
let MLABELS = [];
function etiquetaMapa(m, texto, lat, lon, clase, offset, rot){
  const el = document.createElement('div');
  el.className = 'mlab ' + clase;
  const sp = document.createElement('span');
  sp.textContent = texto;
  if(rot) sp.style.transform = 'rotate(' + rot + 'deg)';
  el.appendChild(sp);
  MLABELS.push(new maplibregl.Marker({element: el, anchor: 'center', offset: offset || [0, 0]})
    .setLngLat([lon, lat]).addTo(m));
}
function marcaMapa(m, lat, lon, az){
  const el = document.createElement('div');
  el.className = 'mlab mlab_tick';
  const sp = document.createElement('span');
  sp.className = 'tk';
  sp.style.transform = 'rotate(' + az + 'deg)';
  el.appendChild(sp);
  MLABELS.push(new maplibregl.Marker({element: el, anchor: 'center'})
    .setLngLat([lon, lat]).addTo(m));
}
// Angulo de la tangente en un azimut (para girar el rótulo de km sobre su anillo).
function tangente(az){
  let r = ((az % 180) + 180) % 180;
  if(r > 90) r -= 180;
  return r;
}
function enFovAz(az, F){
  if(!F || F.az_min == null || F.az_max == null) return false;
  const a = ((az % 360) + 360) % 360;
  return a >= F.az_min && a <= F.az_max;
}

function initMapa(cont){
  const lat = TRAJ.center_lat, lon = TRAJ.center_lon;
  const rings = TRAJ.rings_km || [25, 50, 65];
  const m = new maplibregl.Map({
    container: cont || 'mmap',
    style: {version: 8, sources: {}, layers: [
      {id: 'fondo', type: 'background', paint: {'background-color': MAP_BG}}]},
    center: [lon, lat], zoom: 8, attributionControl: false, interactive: false,
    fadeDuration: 0,
  });
  // El mapa arranca con un estilo mínimo (fondo liso) y las capas propias
  // (sector, anillos, cardinales, distancias) se agregan apenas ese estilo está
  // listo: así los features no dependen de CARTO. Cuando el basemap llega, se
  // aplica y se vuelven a agregar las capas (setStyle las borra).
  const agregarCapas = () => {
      MLABELS.forEach(mk => mk.remove());
      MLABELS = [];
      // Si el estilo se re-aplica (validación en varios niveles) las capas
      // propias pueden estar: se sacan antes de volver a agregarlas.
      ['sector'].concat(rings.map(r => 'ring' + r)).forEach(id => {
        try {
          if(m.getLayer(id)) m.removeLayer(id);
          if(m.getSource(id)) m.removeSource(id);
        } catch(e) { /* estilo a medio cargar */ }
      });
      // Porción de "pizza": encuadre de la cámara (az_min..az_max) hasta su alcance.
      const FOV = TRAJ.fov;
      if(FOV){
        const alcance = FOV.radius_km || rings[2];
        const sector = [[lon, lat]];
        for(let a = FOV.az_min; a <= FOV.az_max; a += 2){
          const q = destino(lat, lon, a, alcance);
          sector.push([q[1], q[0]]);
        }
        const q = destino(lat, lon, FOV.az_max, alcance);
        sector.push([q[1], q[0]], [lon, lat]);
        m.addSource('sector', {type: 'geojson', data: {type: 'Feature',
          geometry: {type: 'Polygon', coordinates: [sector]}}});
        m.addLayer({id: 'sector', type: 'fill', source: 'sector',
          paint: {'fill-color': BLANCO, 'fill-opacity': .182}});
      }
      // Mismos estilos que el mapa de mapa_sat: anillos (el último con puntos chicos),
      // vuelta de acimut cada 10° con los grados dentro del FOV y rayitas afuera,
      // cardinales en la vuelta y diagonales adentro, y el rótulo de km girado,
      // apoyado sobre su anillo del lado interno.
      const MAPA = TRAJ.mapa || {};
      rings.forEach((r, i) => {
        const pts = [];
        for(let a = 0; a <= 360; a += 2){
          const p = destino(lat, lon, a, r);
          pts.push([p[1], p[0]]);
        }
        m.addSource('ring' + r, {type: 'geojson', data: {type: 'Feature',
          geometry: {type: 'LineString', coordinates: pts}}});
        const ult = i === rings.length - 1;
        m.addLayer({id: 'ring' + r, type: 'line', source: 'ring' + r,
          layout: {'line-cap': ult ? 'round' : 'butt', 'line-join': 'round'},
          paint: {'line-color': BLANCO, 'line-opacity': ult ? .224 : .23,
            'line-width': ult ? 1.5 : .42,
            'line-dasharray': ult ? [.1, 3] : [16, 16]}});
        const az = MAPA.ring_label_az == null ? 247.5 : MAPA.ring_label_az;
        const p = destino(lat, lon, az, r - 1.6);
        etiquetaMapa(m, r + ' km', p[0], p[1], 'mlab_km', [0, 0], tangente(az));
      });
      const CARD = {0: 'N', 45: 'NE', 90: 'E', 135: 'SE',
                    180: 'S', 225: 'SO', 270: 'O', 315: 'NO'};
      const azKm = rings[rings.length - 1] + (MAPA.az_label_km == null ? 1.8 : MAPA.az_label_km);
      for(let az = 0; az < 360; az += 10){
        const p = destino(lat, lon, az, azKm);
        if(CARD[az] && az % 90 === 0){
          etiquetaMapa(m, CARD[az], p[0], p[1], 'mlab_az mlab_card');
        } else if(CARD[az]){
          continue;                       // las diagonales van adentro
        } else if(enFovAz(az, FOV)){
          etiquetaMapa(m, az + '°', p[0], p[1], 'mlab_az');
        } else {
          marcaMapa(m, p[0], p[1], az);
        }
      }
      const diagKm = rings[rings.length - 1] - (MAPA.diag_km == null ? 4 : MAPA.diag_km);
      [45, 135, 225, 315].forEach(az => {
        const p = destino(lat, lon, az, diagKm);
        etiquetaMapa(m, CARD[az], p[0], p[1], 'mlab_az mlab_diag');
      });
  };
  const inicial = new Promise(res => {
    if(m.isStyleLoaded()) return res();
    m.once('style.load', res);
  });
  MMAP_READY = inicial.then(() => agregarCapas());
  inicial.then(() => {
    fetch(MAP_STYLE, {cache: 'force-cache'})
      .then(r => r.json())
      .then(st => {
        if(!st) return;
        const base = JSON.stringify(st);
        let nivel = 2;
        const aplicarBase = () => {
          m.once('style.load', () => {
            agregarCapas();
            if(typeof MACTUAL !== 'undefined' && MACTUAL){
              dibujarTrayecto(MACTUAL);
              encuadrar('sat');
            }
          });
          m.setStyle(estiloMapa(base, nivel), {diff: false});
        };
        const onErr = e => {
          const msg = (e && e.error && e.error.message) || '';
          if(nivel > 0 && /layers\[\d+\]|sources\.|Expected|Invalid/i.test(msg) &&
             !/Failed to fetch|NetworkError|AJAX|404|403/i.test(msg)){
            console.warn('Estilo rechazado en nivel ' + nivel + ': ' + msg);
            nivel--;
            aplicarBase();
          }
        };
        m.on('error', onErr);
        aplicarBase();
      })
      .catch(() => {});
  });
  return m;
}

function limpiarTrayecto(){
  MTRAJ_IDS.forEach(id => {
    if(MMAP.getLayer(id)) MMAP.removeLayer(id);
    if(MMAP.getSource(id)) MMAP.removeSource(id);
  });
  MTRAJ_IDS = [];
  if(MPLANE){ MPLANE.remove(); MPLANE = null; }
}

// Separa el trayecto en tramos dentro/fuera del FOV. El corte se calcula en el
// punto exacto donde el segmento cruza un límite (azimut, elevación o alcance) y
// no en el vértice: así la línea no queda sólida afuera ni punteada adentro.
function tramosFlags(lls){                 // respaldo si falta el bloque fov en los datos
  const out = [];
  let run = [lls[0]], ok = lls[0][3] !== 0;
  for(let i = 1; i < lls.length; i++){
    const ok2 = lls[i][3] !== 0;
    if(ok2 === ok){ run.push(lls[i]); continue; }
    run.push(lls[i]);
    out.push({ok: ok, pts: run});
    run = [lls[i]];
    ok = ok2;
  }
  out.push({ok: ok, pts: run});
  return out.filter(tr => tr.pts.length > 1);
}

function tramosFov(lls){
  const F = TRAJ.fov;
  if(!F || lls.length < 2 || typeof bearing !== 'function' || typeof distKm !== 'function')
    return tramosFlags(lls);
  const half = F.fovH / 2, dmax = F.radius_km || 65, top = F.el_max;
  // Valores de cada vértice que definen el FOV, con el azimut relativo al centro
  // desenvuelto para que un cruce por el sur no salte de +180 a -180.
  const S = lls.map(p => ({
    e: p[4],
    r: ((bearing(TRAJ.center_lat, TRAJ.center_lon, p[0], p[1]) - F.az0 + 540) % 360) - 180,
    d: distKm(p[0], p[1], TRAJ.center_lat, TRAJ.center_lon)}));
  for(let i = 1; i < S.length; i++){
    while(S[i].r - S[i-1].r > 180) S[i].r -= 360;
    while(S[i].r - S[i-1].r < -180) S[i].r += 360;
  }
  const inside = r => Math.abs(r) <= half;   // sector azimutal (la altura se evalúa aparte)
  const dentro = (r, d) => inside(r) && d <= dmax;
  const out = [];
  // `ok` = trazo a opacidad plena (dentro del sector FOV);
  // `alto` = dentro del sector y por encima del techo del encuadre: se pinta de rojo
  // (pasa sobre la cámara). Fuera del sector FOV nunca va rojo: no está en cuadro.
  const push = (ok, alto, pts) => {
    if(pts.length < 2) return;
    const last = out[out.length - 1];
    if(last && last.ok === ok && last.alto === alto)
      last.pts = last.pts.concat(pts.slice(1));
    else out.push({ok: ok, alto: alto, pts: pts});
  };
  for(let i = 0; i < lls.length - 1; i++){
    const a = lls[i], b = lls[i + 1], sa = S[i], sb = S[i + 1];
    const ts = [0, 1];
    const addT = (v0, v1, target) => {
      if(v0 == null || v1 == null) return;
      const den = v1 - v0;
      if(!den) return;
      const t = (target - v0) / den;
      if(t > 1e-9 && t < 1 - 1e-9) ts.push(t);
    };
    addT(sa.r, sb.r, -half);
    addT(sa.r, sb.r, half);
    addT(sa.d, sb.d, dmax);
    addT(sa.e, sb.e, top);              // corte exacto en el techo del encuadre
    ts.sort((x, y) => x - y);
    const lim = ts.filter((x, j) => j === 0 || x - ts[j - 1] > 1e-7);
    const at = t => {
      const e = (sa.e == null || sb.e == null) ? null : sa.e + t * (sb.e - sa.e);
      const alt = (a[2] == null || b[2] == null) ? (a[2] == null ? b[2] : a[2])
                                                : a[2] + t * (b[2] - a[2]);
      const hora = (t < .5 ? a[5] : b[5]) || null;
      return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), alt, 1, e, hora];
    };
    for(let j = 0; j < lim.length - 1; j++){
      const t0 = lim[j], t1 = lim[j + 1], tm = (t0 + t1) / 2;
      const r = sa.r + tm * (sb.r - sa.r);
      const d = sa.d + tm * (sb.d - sa.d);
      const e = (sa.e == null || sb.e == null) ? null : sa.e + tm * (sb.e - sa.e);
      const cuadro = dentro(r, d);
      const alto = cuadro && e != null && top != null && e > top;
      push(cuadro, alto, [at(t0), at(t1)]);
    }
  }
  return out;
}

function dibujarTrayecto(f){
  limpiarTrayecto();
  const lls = f.path.map(p => [p[0], p[1], p[2], p[3], p[4], p[5]]);
  const altOf = i => {              // altura (m): si falta el dato se arrastra el último conocido
    for(let j = i; j >= 0; j--) if(lls[j][2] != null) return lls[j][2];
    for(let j = i; j < lls.length; j++) if(lls[j][2] != null) return lls[j][2];
    return 0;
  };
  const elOf = i => {               // altura relativa (grados sobre el horizonte), idem
    for(let j = i; j >= 0; j--) if(lls[j][4] != null) return lls[j][4];
    for(let j = i; j < lls.length; j++) if(lls[j][4] != null) return lls[j][4];
    return null;
  };
  // Todo el trayecto va punteado, de principio a fin. Fuera del FOV el punteado
  // es un 50% más liviano; adentro, opacidad normal. Dentro del sector FOV, los
  // tramos por encima del techo del encuadre van en rojo: la cámara no los ve
  // (el vuelo pasa por arriba). Fuera del sector no hay rojo: no está en cuadro.
  tramosFov(lls).forEach((tr, i) => {
    const id = 'traj' + i;
    MMAP.addSource(id, {type: 'geojson', data: {type: 'Feature',
      geometry: {type: 'LineString', coordinates: tr.pts.map(p => [p[1], p[0]])}}});
    MMAP.addLayer({id: id, type: 'line', source: id,
      layout: {'line-join': 'round', 'line-cap': 'round'},
      paint: {'line-color': tr.alto ? ROJO : BLANCO, 'line-width': 1.6,
        'line-opacity': tr.ok ? 1 : .45, 'line-dasharray': [.4, 2.2]}});
    MTRAJ_IDS.push(id);
  });
  // Altura y altura relativa en cada vértice, para el globo del hover.
  MHOVER = lls.map((p, i) => ({lat: p[0], lon: p[1],
    alt: p[2] != null ? p[2] : altOf(i),
    el: p[4] != null ? p[4] : elOf(i), hora: p[5] || null}));
  const hasAlt = lls.some(p => p[2] != null);
  if(!hasAlt) MHOVER = null;
  MMAP.addSource('trajhover', {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
  MMAP.addLayer({id: 'trajhover', type: 'circle', source: 'trajhover',
    paint: {'circle-radius': 4, 'circle-color': BLANCO,
      'circle-stroke-color': MAP_BG, 'circle-stroke-width': 1.5}});
  MTRAJ_IDS.push('trajhover');
  activarHover();
  // Avión en el último punto, orientado al rumbo final.
  const brg = rumboFinal(lls);
  const el = document.createElement('div');
  el.innerHTML = iconHTML(f.icon, brg);
  MPLANE = new maplibregl.Marker({element: el, anchor: 'center'})
    .setLngLat([lls[lls.length - 1][1], lls[lls.length - 1][0]]).addTo(MMAP);
}


// ============================================================
// Mapa FOV: la vista de la cámara (encuadre 16:9), no el mapa de arriba.
// Mismo contorno de sierras que sat_camara.html y el trayecto proyectado en
// azimut/elevación desde el observatorio: cada punto cae donde lo vería la cámara.
// ============================================================
let MFOV_ON = false, MFOV_PTS = null, MFOV_TIP = null, MFOV_CV = null;
// Alto maximo del lienzo FOV (px). La pagina de resumen lo fija para que el FOV
// no se coma el alto de los datos en pantallas bajas; si el ancho entra en ese
// alto, el lienzo ocupa todo el ancho de la caja.
let FOV_MAX_ALTO = null;

function camBasis(F){                    // vectores de la cámara (ENU), igual que SAT
  const ca = F.az0 * Math.PI / 180, ce = F.el0 * Math.PI / 180;
  const FWD = [Math.sin(ca) * Math.cos(ce), Math.cos(ca) * Math.cos(ce), Math.sin(ce)];
  const RGT = [Math.cos(ca), -Math.sin(ca), 0];
  const UPV = [RGT[1] * FWD[2] - RGT[2] * FWD[1],
               RGT[2] * FWD[0] - RGT[0] * FWD[2],
               RGT[0] * FWD[1] - RGT[1] * FWD[0]];
  return {FWD: FWD, RGT: RGT, UPV: UPV};
}
function proyector(F, W, H){
  const B = camBasis(F);
  const f = (W / 2) / Math.tan(F.fovH / 2 * Math.PI / 180);
  return (az, el) => {                  // az/el (grados) -> píxel del encuadre (o null)
    const a = az * Math.PI / 180, e = el * Math.PI / 180;
    const v = [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)];
    const z = v[0] * B.FWD[0] + v[1] * B.FWD[1] + v[2] * B.FWD[2];
    if(z <= 0.02) return null;
    const x = v[0] * B.RGT[0] + v[1] * B.RGT[1];
    const y = v[0] * B.UPV[0] + v[1] * B.UPV[1] + v[2] * B.UPV[2];
    return [W / 2 + f * x / z, H / 2 - f * y / z];
  };
}
const elDe = (lls, i) => {              // elevación del vértice; si falta, la del más cercano
  for(let j = i; j >= 0; j--) if(lls[j][4] != null) return lls[j][4];
  for(let j = i; j < lls.length; j++) if(lls[j][4] != null) return lls[j][4];
  return null;
};

function sierraFov(g, S, W, H, conRelleno){
  if(!S || !S.pts || S.pts.length < 2) return;
  const sx = W / (S.ancho || 1920), sy = H / (S.alto || 1080);
  const xmax = (S.ancho || 1920) - 1, paso = S.paso || 8;
  const trazo = () => {
    g.beginPath();
    S.pts.forEach((v, i) => {
      const x = Math.min(i * paso, xmax) * sx, y = v * sy;
      if(i) g.lineTo(x, y); else g.moveTo(x, y);
    });
  };
  if(conRelleno){
    trazo(); g.lineTo(W, H); g.lineTo(0, H); g.closePath();
    g.fillStyle = alfaC(MAP_BG, S.opacidad == null ? .7 : S.opacidad);
    g.fill();
  }
  trazo(); g.strokeStyle = SIERRA; g.lineWidth = 2 * (W / 1920);
  g.setLineDash([]); g.stroke();
}

function dibujarFov(f){
  const cv = document.getElementById('mfov'), caja = document.getElementById('mfovbox');
  if(!cv || !caja) return;
  ocultarIconoFov();               // si este vuelo no tiene punta visible, no queda el ícono anterior
  const F = TRAJ.fov;
  const dispW = caja.clientWidth, dispH = caja.clientHeight;
  if(!F || !dispW || !dispH || !f.path || f.path.length < 1) return;
  // Lienzo con la relación exacta del encuadre (tan H / tan V), a todo el ancho.
  const ratio = Math.tan(F.fovH / 2 * Math.PI / 180) / Math.tan(F.fovV / 2 * Math.PI / 180);
  // El lienzo ocupa todo el ancho de la caja, salvo que haya un alto maximo
  // (`FOV_MAX_ALTO`, solo en el resumen) y el ancho no entre: ahi manda el alto.
  const W = FOV_MAX_ALTO ? Math.min(dispW, FOV_MAX_ALTO * ratio) : dispW;
  const H = W / ratio;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.fillStyle = MAP_BG; g.fillRect(0, 0, W, H);

  const P = proyector(F, W, H);
  const top = F.el0 + F.fovV / 2, bot = Math.max(0, F.el0 - F.fovV / 2);
  const azL = F.az0 - F.fovH / 2, azR = F.az0 + F.fovH / 2;
  g.font = '11px "Courier New", monospace';

  // Grilla: azimut cada 10°, elevación cada 5°. Los grados de acimut van en la franja
  // superior (se dibujan al final, para que el trayecto y el cerro no los tapen).
  const azTags = [];
  for(let az = Math.ceil(azL / 10) * 10; az <= azR; az += 10){
    g.beginPath();
    for(let el = bot; el <= top; el += 1){
      const p = P(az, el);
      if(!p) continue;
      if(el === bot) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]);
    }
    g.strokeStyle = alfaC(GRIS, .14); g.lineWidth = 1; g.stroke();
    const lp = P(az, top - .5);
    if(lp && lp[0] > 16 && lp[0] < W - 16) azTags.push({x: lp[0], az: az});
  }
  for(let el = Math.ceil(bot / 5) * 5; el <= top; el += 5){
    g.beginPath();
    for(let az = azL; az <= azR; az += 1){
      const p = P(az, el);
      if(!p) continue;
      if(az === azL) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]);
    }
    g.strokeStyle = alfaC(GRIS, .14); g.lineWidth = 1; g.stroke();
    const lp = P(azL + 1.2, el);
    if(lp && lp[1] > 12 && lp[1] < H - 16){
      g.fillStyle = alfaC(GRIS, .45); g.fillText(el + '°', 5, lp[1] - 3);
    }
  }

  // Cielo de fondo (sólo vuelos nocturnos): motor único del módulo AST.
  // Va antes que el trayecto y que la silueta del cerro, que tapan lo que está detrás.
  if(typeof astCieloDibujar === 'function')
    astCieloDibujar({
      g: g, P: P, W: W, H: H,
      focal: (W / 2) / Math.tan(F.fovH / 2 * Math.PI / 180),
      ts: f.ts_start ? f.ts_start * 1000 : Date.now(),
      iso: f.ts_start_iso, lat: TRAJ.center_lat, lon: TRAJ.center_lon,
      texto: 1, noche: true,
      listo: () => { if(MACTUAL === f && MODO === 'fov') dibujarFov(f); }
    });

  // Cresta del Uritorco (la silueta rellena va al final, para tapar lo que pasa detrás).
  sierraFov(g, F.sierra, W, H, false);

  // Trayecto: continuo dentro del FOV, punteado afuera; se corta en el cruce real.
  const lls = f.path.map(p => [p[0], p[1], p[2], p[3], p[4], p[5]]);
  const clat = TRAJ.center_lat, clon = TRAJ.center_lon;
  MFOV_PTS = lls.map((p, i) => {
    const el = elDe(lls, i);
    const q = el == null ? null : P(bearing(clat, clon, p[0], p[1]), el);
    return {x: q ? q[0] : null, y: q ? q[1] : null, alt: p[2], el: el,
      lat: p[0], lon: p[1], hora: p[5] || null};
  });
  // Trayecto punteado y fino (la mitad del espesor del trazo del mapa SAT).
  g.beginPath(); let pen = false;
  lls.forEach((p, i) => {
    const q = MFOV_PTS[i];
    if(q.x == null){ pen = false; return; }
    if(!pen){ g.moveTo(q.x, q.y); pen = true; } else g.lineTo(q.x, q.y);
  });
  g.strokeStyle = BLANCO; g.lineWidth = .9; g.setLineDash([2, 3]); g.stroke();
  g.setLineDash([]);

  // Punta del trayecto: el ícono de la aeronave (mismo arte, categoría y color que
  // el mapa SAT) con la nariz hacia la dirección del vuelo. Se ubica con un margen
  // de seguridad para no quedar pegado al borde cuando el trayecto sale del encuadre.
  const MARGEN = 18;
  let ult = null;
  for(let i = 1; i < MFOV_PTS.length; i++){
    const A = MFOV_PTS[i - 1], B = MFOV_PTS[i];
    if(A.x == null || B.x == null) continue;
    for(let k = 0; k <= 40; k++){
      const tt = k / 40, x = A.x + (B.x - A.x) * tt, y = A.y + (B.y - A.y) * tt;
      if(x >= MARGEN && x <= W - MARGEN && y >= MARGEN && y <= H - MARGEN)
        ult = {x: x, y: y, dx: B.x - A.x, dy: B.y - A.y};
    }
  }
  if(ult){
    // En pantalla +y va hacia abajo: el ángulo medido desde el eje x (antihorario en
    // coordenadas de pantalla) se pasa a giro CSS sumando 90° (la nariz apunta arriba).
    const ang = (ult.dx || ult.dy) ? Math.atan2(ult.dy, ult.dx) : -Math.PI / 2;
    ponerIconoFov(f, ult.x, ult.y, ang * 180 / Math.PI + 90);
  }
  // El cerro tapa (atenúa) lo que pasa por detrás, igual que en data-sat.
  sierraFov(g, F.sierra, W, H, true);
  // Grados de acimut en la franja superior (el marco lo pone la modal).
  g.font = '11px "Courier New", monospace'; g.fillStyle = alfaC(GRIS, .7);
  g.textAlign = 'center';
  azTags.forEach(t => g.fillText(t.az + '°', t.x, 14));
  g.textAlign = 'left';
  activarHoverFov(cv);
}

// Ícono de la aeronave sobre el lienzo FOV: es un overlay DOM (no canvas) para
// reusar el mismo SVG enmascarado y el color por categoría del mapa SAT.
let MFOV_ICO = null;
function ponerIconoFov(f, x, y, deg){
  const caja = document.getElementById('mfovbox'), cv = document.getElementById('mfov');
  if(!caja || !cv) return;
  if(!MFOV_ICO){
    MFOV_ICO = document.createElement('div');
    MFOV_ICO.className = 'mfovico';
    caja.appendChild(MFOV_ICO);
  }
  MFOV_ICO.innerHTML = iconHTML(f.icon, deg);
  MFOV_ICO.style.left = (cv.offsetLeft + x) + 'px';
  MFOV_ICO.style.top = (cv.offsetTop + y) + 'px';
  MFOV_ICO.style.display = 'block';
}
function ocultarIconoFov(){
  if(MFOV_ICO) MFOV_ICO.style.display = 'none';
}

function activarHoverFov(cv){
  if(MFOV_CV === cv) return;
  MFOV_CV = cv;
  if(!MFOV_TIP){
    MFOV_TIP = document.createElement('div');
    MFOV_TIP.className = 'mtip';
    document.getElementById('mfovbox').appendChild(MFOV_TIP);
  }
  cv.addEventListener('mousemove', e => {
    if(!MFOV_PTS){ MFOV_TIP.style.display = 'none'; return; }
    let best = null;
    const W = cv.clientWidth, H = cv.clientHeight;
    MFOV_PTS.forEach(p => {
      if(p.x == null || p.x < 0 || p.x > W || p.y < 0 || p.y > H) return;
      const d = Math.hypot(e.offsetX - p.x, e.offsetY - p.y);
      if(!best || d < best.d) best = {d: d, x: p.x, y: p.y, alt: p.alt, el: p.el,
        lat: p.lat, lon: p.lon, hora: p.hora};
    });
    if(!best || best.d > 16 || best.alt == null){ MFOV_TIP.style.display = 'none'; return; }
    // Distancia del punto al observatorio (Capilla del Monte).
    const dkm = distKm(best.lat, best.lon, TRAJ.center_lat, TRAJ.center_lon);
    MFOV_TIP.textContent = (best.hora ? best.hora + ' · ' : '') +
      Math.round(best.alt).toLocaleString('es-AR') + ' m' +
      (best.el == null ? '' : ' · ' + (Math.round(best.el * 10) / 10)
        .toLocaleString('es-AR') + '°') +
      ' · ' + (Math.round(dkm * 10) / 10).toLocaleString('es-AR') + ' km';
    MFOV_TIP.style.display = 'block';
    const bx = cv.offsetLeft, by = cv.offsetTop;
    const bw = document.getElementById('mfovbox').clientWidth, tw = MFOV_TIP.offsetWidth;
    MFOV_TIP.style.left = Math.max(4, Math.min(bw - tw - 4, bx + best.x + 12)) + 'px';
    MFOV_TIP.style.top = Math.max(4, by + best.y - 30) + 'px';
  });
  cv.addEventListener('mouseleave', () => { MFOV_TIP.style.display = 'none'; });
}
window.addEventListener('resize', () => {
  if(MFOV_ON && MACTUAL) dibujarFov(MACTUAL);
});

// Hover sobre el trayecto: muestra la altura (msnm) del punto más cercano al mouse.
let MHOVER = null, MTIP = null, HOVER_ON = false;
function activarHover(){
  if(HOVER_ON) return;
  HOVER_ON = true;
  MTIP = document.createElement('div');
  MTIP.className = 'mtip';
  MMAP.getContainer().appendChild(MTIP);
  const ocultar = () => {
    MTIP.style.display = 'none';
    MMAP.getCanvas().style.cursor = '';
    const src = MMAP.getSource('trajhover');
    if(src) src.setData({type: 'FeatureCollection', features: []});
  };
  MMAP.on('mousemove', e => {
    if(!MHOVER || MHOVER.length < 2 || !MMAP.getSource('trajhover')) return ocultar();
    const mx = e.point.x, my = e.point.y;
    let best = null;
    for(let i = 0; i < MHOVER.length - 1; i++){
      const A = MMAP.project([MHOVER[i].lon, MHOVER[i].lat]);
      const B = MMAP.project([MHOVER[i + 1].lon, MHOVER[i + 1].lat]);
      const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy;
      let t = L2 ? ((mx - A.x) * dx + (my - A.y) * dy) / L2 : 0;
      t = Math.max(0, Math.min(1, t));
      const px = A.x + t * dx, py = A.y + t * dy;
      const d = Math.hypot(mx - px, my - py);
      if(!best || d < best.d) best = {d: d, i: i, t: t, x: px, y: py};
    }
    if(!best || best.d > 14) return ocultar();
    const P = MHOVER[best.i], Q = MHOVER[best.i + 1];
    const alt = P.alt + best.t * (Q.alt - P.alt);
    // Altura relativa (grados): se interpola igual que la altura; null si no hay dato.
    const elev = (P.el == null && Q.el == null) ? null
      : (P.el == null ? Q.el : Q.el == null ? P.el : P.el + best.t * (Q.el - P.el));
    const lon = P.lon + best.t * (Q.lon - P.lon), lat = P.lat + best.t * (Q.lat - P.lat);
    MMAP.getSource('trajhover').setData({type: 'Feature',
      geometry: {type: 'Point', coordinates: [lon, lat]}});
    // El punto de hover se pinta de rojo sólo dentro del sector FOV y sobre el techo
    // del encuadre (fuera del sector no está en cuadro, aunque esté alto).
    const F = TRAJ.fov;
    let alto = false;
    if(F && elev != null && F.el_max != null && elev > F.el_max
        && typeof bearing === 'function' && typeof distKm === 'function'){
      const rel = ((bearing(TRAJ.center_lat, TRAJ.center_lon, lat, lon) - F.az0 + 540) % 360) - 180;
      alto = Math.abs(rel) <= F.fovH / 2
        && distKm(lat, lon, TRAJ.center_lat, TRAJ.center_lon) <= (F.radius_km || 65);
    }
    MMAP.setPaintProperty('trajhover', 'circle-color', alto ? ROJO : BLANCO);
    const hora = (best.t < .5 ? P.hora : Q.hora) || null;
    // Distancia del punto al observatorio (Capilla del Monte), la misma del centro
    // de los anillos.
    const dkm = distKm(lat, lon, TRAJ.center_lat, TRAJ.center_lon);
    MTIP.textContent = (hora ? hora + ' · ' : '') +
      Math.round(alt).toLocaleString('es-AR') + ' m' +
      (elev == null ? '' : ' · ' + (Math.round(elev * 10) / 10).toLocaleString('es-AR') + '°') +
      ' · ' + (Math.round(dkm * 10) / 10).toLocaleString('es-AR') + ' km';
    MTIP.style.display = 'block';
    const W = MMAP.getContainer().clientWidth, tw = MTIP.offsetWidth;
    MTIP.style.left = Math.max(4, Math.min(W - tw - 4, best.x + 12)) + 'px';
    MTIP.style.top = Math.max(4, best.y - 30) + 'px';
    MMAP.getCanvas().style.cursor = 'crosshair';
  });
  MMAP.getCanvas().addEventListener('mouseleave', ocultar);
}

function iconHTML(key, deg){
  // Un SVG de img/aer_icons/ por categoría, pintado como máscara: el archivo es
  // negro y acá se le da el color (y el giro al rumbo, si el ícono tiene nariz).
  const name = ICONS[key] ? key : 'unknown';
  const spec = ICONS[name];
  const rot = spec.rot ? 'transform:rotate(' + deg.toFixed(0) + 'deg);' : '';
  const url = "url('" + ICON_DIR + '/' + name + ".svg')";
  return '<div class="mplane" style="' + rot + '"><span class="mico" style="' +
    '-webkit-mask-image:' + url + ';mask-image:' + url +
    ';background:' + spec.color + '"></span></div>';
}

function rumboFinal(lls){
  const b = lls[lls.length - 1];
  for(let i = lls.length - 2; i >= 0; i--){
    const a = lls[i];
    if(Math.abs(a[0] - b[0]) > 1e-5 || Math.abs(a[1] - b[1]) > 1e-5)
      return bearing(a[0], a[1], b[0], b[1]);
  }
  return 0;
}

// Encuadre según el mapa: SAT = los tres anillos completos; FOV = solo el sector
// de la cámara (az_min..az_max hasta su alcance) con el trayecto adentro.
function encuadrar(modo){
  if(!MMAP || TRAJ.center_lat == null) return;
  const lat = TRAJ.center_lat, lon = TRAJ.center_lon;
  const rings = TRAJ.rings_km || [25, 50, 65];
  const F = TRAJ.fov;
  if(modo === 'fov' && F){
    const r = F.radius_km || rings[2];
    let x0 = lon, x1 = lon, y0 = lat, y1 = lat;
    for(let a = F.az_min; a <= F.az_max; a += 2){
      const q = destino(lat, lon, a, r);
      x0 = Math.min(x0, q[1]); x1 = Math.max(x1, q[1]);
      y0 = Math.min(y0, q[0]); y1 = Math.max(y1, q[0]);
    }
    MMAP.fitBounds([[x0, y0], [x1, y1]], {padding: 44, duration: 0});
    return;
  }
  const dLat = (rings[2] * 1000 / 6371000) * (180 / Math.PI);
  const dLon = dLat / Math.cos(lat * Math.PI / 180);
  // Margen para los cardinales y los grados que van fuera del anillo exterior.
  MMAP.fitBounds([[lon - dLon, lat - dLat], [lon + dLon, lat + dLat]],
                 {padding: 44, duration: 0});
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g,
  c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

// Lineas 2 y 3 del modal: aeropuerto (codigo) + ciudad, pais + bandera.
//   hora despegue - ORIGEN - Ciudad, Pais (bandera)
//   DESTINO - Ciudad, Pais (bandera)
// Sin hora de aterrizaje: cuando vemos el vuelo (y cuando lo damos por cerrado) la
// aeronave sigue en vuelo, asi que FlightAware no la tiene todavia.
// Prefiere la ficha de FlightAware (`fa`); si no hay, cae a la ruta de adsbdb (`route`).
function rutaModal(f, modo){
  const box = document.getElementById('mruta');
  // El boton SAT/FOV no depende de la ruta: se arma siempre (salvo que el vuelo
  // no tenga FOV) y antes de cualquier salida temprana por falta de datos.
  const hayFov = !SIN_FOV;
  document.getElementById('mracc').innerHTML = hayFov
    ? '<button type="button" class="mbtn" data-modo="' +
      (modo === 'fov' ? 'sat' : 'fov') + '">VER ' +
      (modo === 'fov' ? 'SAT' : 'FOV') + '</button>'
    : '';
  // FA es la única fuente de ruta (ficha del vuelo y fecha). adsbdb se descartó:
  // su base es por callsign y casi siempre estaba mal (el backend manda `route: null`).
  const fa = f.fa || null;
  // Un extremo "sirve" sólo si trae código o país (FA manda el objeto vacío).
  const sirve = a => !!(a && (a.iata || a.icao ||
    (a.country && /^[a-z]{2}$/i.test(a.country)) || a.country_name));
  const ruta = fa;
  const origen = ruta && sirve(ruta.origin) ? ruta.origin : null;
  const destino = ruta && sirve(ruta.destination) ? ruta.destination : null;
  if(!origen && !destino){
    // Sin ruta: se dice explícitamente y se deja el boton SAT/FOV.
    document.getElementById('mrdatos').innerHTML =
      '<div class="mrl"><span class="msinruta">no informa ruta de vuelo</span></div>';
    box.hidden = false;
    return;
  }
  const hora = iso => {
    const m = String(iso || '').match(/T(\d{2}:\d{2})/);   // ISO local (UTC-3) del server
    return m ? m[1] : null;
  };
  const bandera = a => {
    const c = String((a && a.country) || '').toLowerCase();
    return /^[a-z]{2}$/.test(c)
      ? '<img class="flag" src="https://flagcdn.com/w20/' + c +
        '.png" onerror="this.style.display=\'none\'">' : '';
  };
  const punto = a => {
    if(!a) return '<span class="mci">?</span>';
    const pais = a.country_name || a.country || '';
    return '<span class="map">' + esc(a.iata || a.icao || '') + '</span>' +
      (a.municipality ? '<span class="mci">' + esc(a.municipality) + '</span>' : '') +
      bandera(a) +
      (pais ? '<span class="mpais">' + esc(pais) + '</span>' : '');
  };
  const salida = hora(fa && fa.takeoff);
  document.getElementById('mrdatos').innerHTML =
    '<div class="mrl">' +
    (salida ? '<span class="mh">' + esc(salida) + '</span>' : '') +
    punto(origen) + '<span class="marr">→</span>' + punto(destino) +
    '</div>';
  box.hidden = false;
}


// Título del modal: tipo de vuelo · vuelo · bandera + matrícula · fecha y hora.
function tituloModal(f, modo){
  const tipo = f.ac_type_label || f.type_label || '';
  const flag = f.country
    ? '<img class="flag" src="https://flagcdn.com/w40/' +
      encodeURIComponent(f.country) + '.png" onerror="this.style.display=\'none\'">'
    : '';
  document.getElementById('mtit').innerHTML =
    '<span class="mmodo">MAPA ' + (modo === 'fov' ? 'FOV' : 'SAT') + '</span>' +
    (tipo ? '<span class="mtipo">' + esc(tipo) + '</span>' : '') +
    '<span class="mcall">' + esc(f.callsign || '') + '</span>' +
    ((flag || f.registration)
      ? '<span class="mreg">' + flag + esc(f.registration || '') + '</span>' : '');
  // misma hora que la columna "Hora" de la tabla (paso por la zona)
  document.getElementById('msub').textContent = fechaHora(f.ts_paso_iso || f.ts_start_iso);
  rutaModal(f, modo);
}

let MODO = 'sat';
let SIN_FOV = false;   // true: el vuelo no tiene FOV, la modal no ofrece ese mapa
function abrirTrayecto(k, modo, nofov){
  if(nofov) modo = 'sat';
  const day = diaDeClave(k);
  // Día todavía no bajado: se pide su JSON en paralelo.
  if(day && !TRAJ_DIAS[day]) cargarDia(day).catch(() => {});
  const f = trajOf(k);
  if(f){ mostrarTrayecto(f, modo, nofov); return; }
  cargarDia(day).then(() => {
    const g = trajOf(k);
    if(g) mostrarTrayecto(g, modo, nofov);
  }).catch(() => {});
}

function mostrarTrayecto(f, modo, nofov){
  const day = diaDeClave(f.k);
  if(!TRAJ_DIAS[day]) return;      // el día todavía no está publicado
  TRAJ = TRAJ_DIAS[day];
  SIN_FOV = !!nofov || modo === 'nofov';
  MODO = (modo === 'fov' && !SIN_FOV) ? 'fov' : 'sat';
  tituloModal(f, MODO);
  document.querySelector('#modal .mbox').classList.toggle('fov', MODO === 'fov');
  document.getElementById('modal').classList.add('on');
  document.body.style.overflow = 'hidden';
  MACTUAL = f;
  if(MODO === 'fov'){
    MFOV_ON = true;
    if(MFOV_TIP) MFOV_TIP.style.display = 'none';
    requestAnimationFrame(() => { if(MACTUAL === f) dibujarFov(f); });
    return;
  }
  MFOV_ON = false;
  if(!MMAP) MMAP = initMapa();
  MMAP_READY.then(() => {
    if(MACTUAL !== f) return;
    MMAP.resize();
    dibujarTrayecto(f);
    encuadrar(MODO);
  });
}

function cerrarModal(){
  const m = document.getElementById('modal');
  if(!m) return;
  m.classList.remove('on');
  document.body.style.overflow = '';
}

// La modal solo existe en `index.html`; la pagina de resumen reusa el mapa y el
// FOV sin su estructura, asi que los listeners se cuelgan si el nodo esta.
const MRACC = document.getElementById('mracc');
if(MRACC) MRACC.addEventListener('click', e => {
  const b = e.target.closest('button[data-modo]');
  if(!b || !MACTUAL) return;
  mostrarTrayecto(MACTUAL, b.dataset.modo, SIN_FOV);
});

const MODAL = document.getElementById('modal');
if(MODAL) MODAL.addEventListener('click', e => {
  if(e.target.id === 'modal') cerrarModal();
});
document.addEventListener('keydown', e => {
  if(e.key === 'Escape') cerrarModal();
});
document.addEventListener('click', e => {
  const a = e.target.closest('a.mlink[data-k]');
  if(!a) return;
  e.preventDefault();
  // si el día no está, lo baja; data-nofov evita ofrecer el mapa FOV
  abrirTrayecto(a.dataset.k, a.dataset.modo, a.dataset.nofov === '1');
});

// El día en curso se refresca cada 5 min (suma los puntos de los vuelos abiertos);
// los días anteriores quedan en memoria y no se vuelven a pedir.
setInterval(() => cargarHoy(true), WEEK_REFRESH_MS);