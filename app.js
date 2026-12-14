(function () {
  'use strict';

  var SAMPLE = window.DATOS;       // datos de ejemplo (data.js), solo si no hay servidor
  var P = window.PLANTILLAS;

  var TITULOS = {
    down: 'Repetitividad de caída de puertos',
    nr: 'Repetitividad de pérdida de comunicación'
  };
  var MAX_LISTA = 200;
  var N_COLS = 6, N_ROWS = 5, PASO_X = 68, PASO_Y = 30;

  var FONT = "'Segoe UI', Arial, sans-serif";
  var MONO = "Consolas, 'Courier New', monospace";
  var AZUL = '#267D8F';
  var AMBAR = '#F9B641';

  var modelo = null;   // { modo: 'excel' | 'ejemplo', archivo, leido, tickets, tipos: { down, nr } }
  var estado = { verTodos: {}, tipo: 'down', filtro: 'todos', busqueda: '', mes: { down: 0, nr: 0 }, sel: { down: null, nr: null }, puerto: 0, manual: {} };
  var tokenDetalle = 0;

  /* ---------- utilidades ---------- */
  function $(s) { return document.querySelector(s); }
  function add(a, b) { return a + b; }
  function sum(arr) { return arr.reduce(add, 0); }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function argmax(arr) { return arr.indexOf(Math.max.apply(null, arr)); }
  function lbl(d) { return typeof d === 'string' ? d : 'Día ' + d; }
  function rangoDias(dias) {
    if (!dias.length) return '';
    if (typeof dias[0] === 'string') return dias.length === 1 ? dias[0] : 'del ' + dias[0] + ' al ' + dias[dias.length - 1];
    return dias.length === 1 ? 'día ' + dias[0] : 'días ' + dias[0] + ' al ' + dias[dias.length - 1];
  }

  /* ---------- datos de ejemplo (solo cuando no hay servidor) ---------- */
  var BASE = [7480, 7016, 7222, 8402, 7738, 10366, 8515, 8000, 8100, 8300, 8300, 7500, 7400, 7300, 7200, 8000, 8900, 10400, 9000, 9900, 9800, 10800, 11000, 13500];

  function detalleEjemplo(eq, rep, tipo) {
    var rnd = mulberry(hash(eq.nombre));
    var d = BASE.map(function (v) { return v * (0.85 + rnd() * 0.3); });
    var s = sum(d);
    var diario = d.map(function (v) { return Math.round(v * eq.total / s); });
    diario[argmax(diario)] += eq.total - sum(diario);
    var hw = [];
    for (var h = 0; h < 24; h++) hw.push(0.5 + rnd() + (h < 4 ? 0.6 : 0));
    var shw = sum(hw);
    var matriz = hw.map(function (w) {
      return diario.map(function (dia) { return Math.round(dia * w / shw); });
    });
    var g = sum(rep.semanasGlobal.map(function (x) { return x[1]; }));
    var semanas = rep.semanasGlobal.map(function (x) {
      return { label: x[0], valor: Math.round(x[1] * eq.total / g) };
    });
    var dias = []; for (var i = 1; i <= 24; i++) dias.push(i);
    return { dias: dias, diario: diario, matriz: matriz, semanas: semanas, puertos: tipo === 'down' ? rep.puertos : [] };
  }

  function modeloEjemplo() {
    var m = { modo: 'ejemplo', archivo: 'Datos de ejemplo', leido: '', tickets: true, tipos: {} };
    var dias = []; for (var i = 1; i <= 24; i++) dias.push(i);
    ['down', 'nr'].forEach(function (t) {
      var rep = SAMPLE[t];
      var equipos = rep.equipos.map(function (e) {
        var eq = { id: e.nombre + '|' + e.ip, nombre: e.nombre, ip: e.ip, total: e.total, ticket: e.ticket };
        eq._d = detalleEjemplo(eq, rep, t);
        return eq;
      });
      m.tipos[t] = {
        ticketsCreados: rep.ticketsCreados,
        meses: [{ clave: '2026-11', etiqueta: SAMPLE.mes, dias: dias, equipos: equipos }]
      };
    });
    return m;
  }

  function modeloExcel(j) {
    var m = { modo: 'excel', archivo: j.archivo, leido: j.leido, tickets: !!(j.tickets && !j.tickets.error), infoTickets: j.tickets || null, tipos: {} };
    ['down', 'nr'].forEach(function (t) {
      var info = j.datos[t] || { meses: [] };
      m.tipos[t] = {
        error: info.error,
        regla: info.regla || null,
        ticketsCreados: null,
        meses: (info.meses || []).map(function (mes) {
          
          return mes;
        })
      };
    });
    return m;
  }

  function avisar(msg) {
    var a = $('#aviso-datos');
    if (!a) return;
    a.textContent = msg || '';
    a.hidden = !msg;
  }

  function cargar(forzar) {
    if (location.protocol === 'file:') {
      modelo = modeloEjemplo();
      avisar('Estás viendo datos de ejemplo porque abriste el archivo directamente. Para leer tu Excel abre iniciar.bat.');
      return Promise.resolve();
    }
    return fetch('/api/resumen' + (forzar ? '?forzar=1' : ''), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.cargando) {
          avisar('Leyendo el Excel por primera vez… la página se actualiza sola en unos segundos.');
          return new Promise(function (ok) { setTimeout(ok, 2000); }).then(function () { return cargar(forzar); });
        }
        if (j.error) throw new Error(j.error);
        modelo = modeloExcel(j);
        avisar(j.depuracion || '');
      })
      .catch(function (err) {
        modelo = modeloEjemplo();
        avisar((err && err.message ? err.message + ' ' : '') + 'Mientras tanto se muestran datos de ejemplo.');
      });
  }

  function asegurarSeleccion() {
    ['down', 'nr'].forEach(function (t) {
      var info = modelo.tipos[t];
      var i = estado.mes[t];
      if (i >= info.meses.length) i = estado.mes[t] = Math.max(0, info.meses.length - 1);
      var mes = info.meses[i];
      if (!mes || !mes.equipos.length) { estado.sel[t] = null; return; }
      var ok = mes.equipos.some(function (e) { return e.id === estado.sel[t]; });
      if (!ok) estado.sel[t] = mes.equipos[0].id;
    });
  }

  /* ---------- acceso al modelo ---------- */
  function info() { return modelo.tipos[estado.tipo]; }
  function mesActual() { return info().meses[estado.mes[estado.tipo]] || null; }
  function eqSel() {
    var mes = mesActual();
    if (!mes) return null;
    for (var i = 0; i < mes.equipos.length; i++) if (mes.equipos[i].id === estado.sel[estado.tipo]) return mes.equipos[i];
    return null;
  }
  function obtenerDetalle(eq) {
    if (eq._d) return Promise.resolve(eq._d);
    var url = '/api/equipo?tipo=' + estado.tipo + '&mes=' + encodeURIComponent(mesActual().clave) + '&id=' + encodeURIComponent(eq.id);
    return fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.error) throw new Error(j.error);
      eq._d = j;
      return j;
    });
  }
  /* Puertos que van al ticket y a la imagen.
     Por defecto: los que caen de forma recurrente (al menos 3 caídas y 10 % o más de las del puerto que más cae; máximo 4).
     El usuario puede marcar o desmarcar puertos en la tabla. */
  function claveSel(eq) { return estado.tipo + '|' + mesActual().clave + '|' + eq.id; }
  function autoPuertos(pu) {
    if (!pu.length) return [];
    var top = pu[0].total, out = [0];
    for (var i = 1; i < pu.length && out.length < 4; i++) {
      if (pu[i].total >= 3 && pu[i].total >= top * 0.1) out.push(i);
    }
    return out;
  }
  function idxPuertos(eq) {
    if (estado.tipo !== 'down' || !eq || !eq._d) return [];
    var m = estado.manual[claveSel(eq)];
    return m ? m.filter(function (i) { return i < eq._d.puertos.length; }) : autoPuertos(eq._d.puertos);
  }
  function puertosSel(eq) {
    return idxPuertos(eq).sort(function (a, b) { return a - b; }).map(function (i) { return eq._d.puertos[i]; });
  }

  /* ---------- tickets ---------- */
  var MES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function fechaCorta(iso) { var p = String(iso).split('-'); return Number(p[2]) + ' ' + MES_C[Number(p[1]) - 1]; }
  function diasDesde(iso) {
    var p = String(iso).split('-'); if (p.length < 3) return null;
    var f = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])), h = new Date();
    h = new Date(h.getFullYear(), h.getMonth(), h.getDate());
    return Math.max(0, Math.round((h - f) / 86400000));
  }
  function edadTicket(eq) { var n = eq.ticket && eq.ticket.fecha ? diasDesde(eq.ticket.fecha) : null; return n === null ? '' : ' · ' + n + ' d'; }

  /* Equipos en los que NO se levanta ticket aunque tengan muchas alarmas */
  var EXCLUSIONES = [
    { re: /SAIN_ALTO/i, txt: 'Microondas · no levantar ticket', motivo: 'Tecnología de microondas (Sain Alto, Zacatecas): mucha interferencia, genera muchas alarmas. No se levanta ticket.' },
    { re: /^CPE_.*IDRAC|IDRAC.*CAMPECHE/i, txt: 'No levantar ticket · pendiente revisión de proveedor', motivo: 'iDRAC CTC Campeche: el proveedor debe revisar el equipo. No se levanta ticket hasta que lo revise.' }
  ];
  function exclusion(eq) {
    for (var i = 0; i < EXCLUSIONES.length; i++) if (EXCLUSIONES[i].re.test(eq.nombre || '')) return EXCLUSIONES[i];
    return null;
  }

  function badge(eq) {
    if (!modelo.tickets) return null;
    var reg = estadoRegla(eq);
    if (!eq.ticket) {
      if (reg === 'excl') return { cls: 'gris', txt: exclusion(eq).txt };
      if (reg === 'req') return { cls: 'rojo', txt: 'Levantar ticket', previo: eq.previo || null };
      if (reg === 'casi') return { cls: 'ambar', txt: 'Falta 1 día', previo: eq.previo || null };
      return null;
    }
    var cls = eq.ticket.estado === 'Asignado' ? 'morado' : 'verde';
    var txt = eq.ticket.id ? '#' + eq.ticket.id + edadTicket(eq) : 'Con ticket';
    if (eq.ticket.n > 1) txt += ' (+' + (eq.ticket.n - 1) + ')';
    return { cls: cls, txt: txt };
  }

  /* ---------- fragmentos SVG ---------- */
  function niceTop(max) {
    if (max <= 0) return 4;
    var raw = max / 4;
    var p = Math.pow(10, Math.floor(Math.log10(raw)));
    var ms = [1, 1.5, 2, 2.5, 3, 4, 5, 10];
    for (var i = 0; i < ms.length; i++) {
      if (ms[i] * p * 4 >= max) return ms[i] * p * 4;
    }
    return 10 * p * 4;
  }
  function fmtEje(v) {
    if (v >= 1000) return (Math.round(v / 100) / 10).toString().replace(/\.0$/, '') + ' mil';
    return (Math.round(v * 10) / 10).toString();
  }

  function lineChart(serie, dias, x, y, w, h) {
    var top = niceTop(Math.max.apply(null, serie));
    y = y + 18; h = h - 18; // espacio arriba para el número del día pico
    var padL = 56, padB = 22;
    var pw = w - padL, ph = h - padB, n = serie.length;
    var out = '';
    for (var i = 0; i <= 4; i++) {
      var yy = y + ph - ph * i / 4;
      out += '<line x1="' + (x + padL) + '" y1="' + yy + '" x2="' + (x + w) + '" y2="' + yy + '" stroke="' + (i === 0 ? '#C9D2DC' : '#EEF1F5') + '"/>';
      out += '<text x="' + (x + padL - 8) + '" y="' + (yy + 4) + '" font-size="11" fill="#5B6773" text-anchor="end" font-family="' + FONT + '">' + fmtEje(top * i / 4) + '</text>';
    }
    var coords = serie.map(function (v, k) {
      return [x + padL + (k + 0.5) * pw / n, y + ph - (v / top) * ph];
    });
    var pts = coords.map(function (c) { return c[0].toFixed(1) + ',' + c[1].toFixed(1); });
    var base = y + ph;
    if (n > 1) {
      out += '<polygon points="' + coords[0][0].toFixed(1) + ',' + base + ' ' + pts.join(' ') + ' ' + coords[n - 1][0].toFixed(1) + ',' + base + '" fill="' + AZUL + '" fill-opacity="0.14"/>';
      out += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + AZUL + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
    }
    var pico = Math.max.apply(null, serie) > 0 ? argmax(serie) : -1;
    coords.forEach(function (c, k) {
      if (k === pico) return;
      if (n <= 15) {
        out += '<circle cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" r="3.5" fill="' + AZUL + '" stroke="#FFFFFF" stroke-width="1.5"/>';
      }
    });
    if (pico >= 0) {
      var pc = coords[pico];
      var arriba = true;
      var ty = arriba ? pc[1] - 12 : pc[1] + 4;
      var tx = arriba ? pc[0] : pc[0] + 11;
      out += '<circle cx="' + pc[0].toFixed(1) + '" cy="' + pc[1].toFixed(1) + '" r="6" fill="' + AMBAR + '" stroke="#FFFFFF" stroke-width="2"/>';
      out += txt(tx.toFixed(1), ty.toFixed(1), fmt(serie[pico]), 12, '#8A5A00', 700, arriba ? 'middle' : 'start');
    }
    var paso = Math.max(1, Math.ceil(n / 8));
    coords.forEach(function (c, k) {
      if (k % paso === 0 || k === n - 1) {
        out += '<text x="' + c[0].toFixed(1) + '" y="' + (y + ph + 16) + '" font-size="11" fill="#5B6773" text-anchor="middle" font-family="' + FONT + '">' + dias[k] + '</text>';
      }
    });
    return out;
  }

  function txt(x, y, s, size, fill, weight, anchor, family) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" fill="' + fill + '"' +
      (weight ? ' font-weight="' + weight + '"' : '') +
      (anchor ? ' text-anchor="' + anchor + '"' : '') +
      ' font-family="' + (family || FONT) + '">' + esc(s) + '</text>';
  }

  function maxMatriz(matriz) {
    var max = 1;
    matriz.forEach(function (r) { r.forEach(function (v) { if (v > max) max = v; }); });
    return max;
  }

  /* Ventana de la tabla fecha x hora que se copia en la imagen (6 fechas x 5 horas) */
  function heatVentana(matriz, dias, x, y, c0, r0) {
    var max = maxMatriz(matriz);
    var LW = 44, CW = 64, CH = 26, GAP = 4, out = '';
    var nv = Math.min(N_COLS, dias.length);
    out += txt(x + LW - 8, y + 16, 'Hora', 11, '#5B6773', null, 'end');
    for (var c = 0; c < nv; c++) {
      out += txt(x + LW + c * (CW + GAP) + CW / 2, y + 16, lbl(dias[c0 + c]), 11, '#5B6773', null, 'middle');
    }
    for (var r = 0; r < N_ROWS; r++) {
      var ry = y + 26 + r * (CH + GAP);
      out += txt(x + LW - 8, ry + 17, String(r0 + r), 11, '#5B6773', null, 'end');
      for (var k = 0; k < nv; k++) {
        var v = matriz[r0 + r][c0 + k];
        var cx = x + LW + k * (CW + GAP);
        if (v > 0) {
          var a = 0.1 + 0.8 * Math.pow(v / max, 0.8);
          out += '<rect x="' + cx + '" y="' + ry + '" width="' + CW + '" height="' + CH + '" rx="2" fill="' + AZUL + '" fill-opacity="' + a.toFixed(2) + '"/>';
          out += txt(cx + CW / 2, ry + 17, String(v), 12, a > 0.5 ? '#FFFFFF' : '#14202B', 600, 'middle');
        } else {
          out += '<rect x="' + cx + '" y="' + ry + '" width="' + CW + '" height="' + CH + '" rx="2" fill="#F4F6F9"/>';
        }
      }
    }
    return { svg: out, h: 26 + N_ROWS * (CH + GAP) };
  }

  /* Tabla con números por fecha y hora, con barras de desplazamiento */
  function heatTabla(matriz, dias, chico) {
    var max = maxMatriz(matriz);
    var h = '<div class="heat-scroll' + (chico ? ' chico' : '') + '"><div class="heat-grid" role="table" aria-label="Caídas por fecha y hora" style="grid-template-columns:44px repeat(' + dias.length + ',' + (chico ? 64 : 52) + 'px)">';
    h += '<div class="heat-corner">Hora</div>';
    dias.forEach(function (d) { h += '<div class="heat-h">' + esc(lbl(d)) + '</div>'; });
    matriz.forEach(function (fila, i) {
      h += '<div class="heat-hora">' + i + '</div>';
      fila.forEach(function (v) {
        var a = 0.1 + 0.8 * Math.pow(v / max, 0.8);
        var st = v > 0
          ? 'background:rgba(38,125,143,' + a.toFixed(2) + ');color:' + (a > 0.5 ? '#FFFFFF' : '#14202B')
          : 'background:#F4F6F9;color:#5B6773';
        h += '<div class="heat-c" style="' + st + '">' + (v > 0 ? v : '') + '</div>';
      });
    });
    return h + '</div></div>';
  }

  /* ---------- imagen para el ticket (un solo SVG) ---------- */
  // opts.copia = true: incluye la fila inferior (tabla fecha x hora en la ventana c0, r0 + barras por semana) y el borde.
  // Sin opts: solo la parte de arriba; la fila inferior se arma en pantalla, con la tabla desplazable.
  function evidenciaSVG(tipo, eq, puerto, opts) {
    var W = 1000, y = 24, o = '';
    var d = eq._d, mes = mesActual();
    var copia = !!(opts && opts.copia);

    // Encabezado
    o += '<rect x="24" y="' + y + '" width="548" height="68" rx="4" fill="#F4F6F9"/>';
    o += txt(40, y + 22, 'Elemento de red', 12, '#5B6773');
    o += txt(40, y + 50, eq.nombre, 17, '#14202B', 700, null, MONO);
    o += '<rect x="584" y="' + y + '" width="180" height="68" rx="4" fill="#F4F6F9"/>';
    o += txt(600, y + 22, 'IP', 12, '#5B6773');
    o += txt(600, y + 50, eq.ip, 17, '#14202B', 700, null, MONO);
    o += '<rect x="776" y="' + y + '" width="200" height="68" rx="4" fill="#E3F1F4"/>';
    o += txt(792, y + 22, 'Caídas totales', 12, '#5B6773');
    o += txt(792, y + 54, fmt(eq.total), 28, AZUL, 700);
    y += 68 + 14;

    // Puertos específicos (solo down): uno por renglón, con sus caídas a la derecha
    if (tipo === 'down' && puerto && puerto.length) {
      var MAXP = 6, mostrar = puerto.slice(0, MAXP), extra = puerto.length - mostrar.length;
      var hb = 18 + mostrar.length * 26 + (extra > 0 ? 22 : 0);
      o += '<rect x="24" y="' + y + '" width="952" height="' + hb + '" rx="4" fill="#FDF3E3"/>';
      o += txt(40, y + 28, puerto.length > 1 ? 'Puertos específicos' : 'Puerto específico', 12, '#8A5A00', 700);
      mostrar.forEach(function (p, i) {
        var py = y + 28 + i * 26;
        o += txt(190, py, p.nombre, 12, '#14202B', 700, null, MONO);
        o += txt(960, py, fmt(p.total) + (p.total === 1 ? ' caída' : ' caídas'), 12, '#8A5A00', 600, 'end');
      });
      if (extra > 0) o += txt(190, y + 28 + mostrar.length * 26, '+ ' + extra + ' puerto' + (extra > 1 ? 's' : '') + ' más', 12, '#5B6773');
      y += hb + 14;
    }

    // Dos gráficas lado a lado: caídas por día (10 más recientes) y promedio por hora
    var n = d.diario.length, k = Math.min(10, n), v = d.diario.slice(n - k), dl = d.dias.slice(n - k);
    var CW = 580, X0 = 24, ytop = y + 52, bot = ytop + 180;
    o += txt(X0, y + 14, 'Caídas por día', 14, '#14202B', 700);
    var umbI = info().regla ? info().regla.umbral : null;
    o += txt(X0, y + 33, 'Últimos ' + k + ' días' + (umbI !== null ? ' · en rojo los días con ' + umbI + ' o más caídas' : ''), 11, '#5B6773');
    var mxd = Math.max.apply(null, v.concat([1, umbI || 0])) * 1.12;
    var Yd = function (x) { return ytop + (bot - ytop) * (1 - x / mxd); };
    var slot = CW / k, bw = Math.min(40, slot * 0.7);
    [0.25, 0.5, 0.75, 1].forEach(function (f) {
      var gy = Yd(mxd * f / 1.12 * 1.0);
      o += '<line x1="' + X0 + '" x2="' + (X0 + CW) + '" y1="' + gy.toFixed(1) + '" y2="' + gy.toFixed(1) + '" stroke="#EEF1F5"/>';
    });
    v.forEach(function (x, i) {
      var cx = X0 + slot * (i + 0.5), ult = umbI !== null ? x >= umbI : i === k - 1, yy = Yd(x);
      o += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, bot - yy).toFixed(1) + '" rx="3" fill="' + (ult ? '#D9603B' : AZUL) + '"/>';
      o += txt(cx, yy - 6, fmt(x), 13, '#14202B', 700, 'middle');
      o += txt(cx, bot + 18, lbl(dl[i]).replace(/^Día /, ''), 11, i === k - 1 ? '#14202B' : '#5B6773', i === k - 1 ? 700 : null, 'middle');
    });
    if (umbI !== null) {
      o += '<line x1="' + X0 + '" x2="' + (X0 + CW) + '" y1="' + Yd(umbI).toFixed(1) + '" y2="' + Yd(umbI).toFixed(1) + '" stroke="#D9603B" stroke-width="1.5" stroke-dasharray="6 4"/>';
    }
    o += '<line x1="' + X0 + '" x2="' + (X0 + CW) + '" y1="' + bot + '" y2="' + bot + '" stroke="#C9D2DC"/>';

    var HX = 650, HW = 326;
    var horas = d.matriz.map(function (r) { return r.reduce(function (a, b2) { return a + b2; }, 0); });
    var mxh = Math.max.apply(null, horas.concat([0.0001])), hs = HW / 24;
    o += txt(HX, y + 14, '¿A qué hora caen?', 14, '#14202B', 700);
    o += txt(HX, y + 33, 'Horas con más caídas', 11, '#5B6773');
    horas.forEach(function (x, i) {
      var h = (bot - ytop) * x / mxh, pico = x > 0 && x >= mxh * 0.85;
      o += '<rect x="' + (HX + i * hs + 1).toFixed(1) + '" y="' + (bot - h).toFixed(1) + '" width="' + (hs - 2.5).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="' + (pico ? AMBAR : '#B5D8DF') + '"/>';
      if (pico) o += txt(HX + i * hs + hs / 2 - 0.5, bot - h - 5, fmt(x), 10, '#8A5A00', 700, 'middle');
      if (i % 3 === 0) o += txt(HX + i * hs + hs / 2, bot + 18, i + ' h', 11, '#5B6773', null, 'middle');
    });
    o += '<line x1="' + HX + '" x2="' + (HX + HW) + '" y1="' + bot + '" y2="' + bot + '" stroke="#C9D2DC"/>';
    y = bot + 34;

    var H = y;
    var borde = true
      ? '<rect x="0.5" y="0.5" width="' + (W - 1) + '" height="' + (H - 1) + '" rx="6" fill="none" stroke="#C9D2DC"/>'
      : '';
    return {
      w: W, h: H,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
        '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#FFFFFF"/>' + borde + o + '</svg>'
    };
  }

  /* ---------- render ---------- */
  function renderEncabezado() {
    $('#titulo').textContent = TITULOS[estado.tipo];
    $('#subtitulo').textContent = '';
    var rg = info().regla, punto = $('#punto-datos'), fe = $('#fuente');
    if (modelo.modo === 'excel' && rg && rg.ultimo) {
      var viejo = diasDesde(rg.ultimo);
      fe.textContent = fechaCorta(rg.ultimo) + (viejo > 1 ? ' · hace ' + viejo + ' días' : '');
      fe.title = modelo.archivo + (modelo.leido ? ' · leído el ' + modelo.leido : '');
      punto.className = 'punto' + (viejo > 1 ? ' viejo' : '');
      $('#datos-label').textContent = viejo > 1 ? 'Datos atrasados al' : 'Datos al';
    } else {
      fe.textContent = modelo.modo === 'excel' ? modelo.archivo : 'Datos de ejemplo';
      $('#datos-label').textContent = 'Fuente de datos';
    }
    $('#regla').hidden = !rg;
    if (rg) $('#regla-valor').textContent = rg.dias + ' días × ' + rg.umbral + ' al día';
    var meses = info().meses;
    var cont = $('#mes');
    if (meses.length > 1) {
      cont.innerHTML = '<select id="sel-mes" aria-label="Mes">' + meses.map(function (m, i) {
        return '<option value="' + i + '"' + (i === estado.mes[estado.tipo] ? ' selected' : '') + '>' + esc(m.etiqueta) + '</option>';
      }).join('') + '</select>';
    } else {
      cont.textContent = meses.length ? meses[0].etiqueta : '—';
    }
    $('#tab-down').className = estado.tipo === 'down' ? 'activo' : '';
    $('#tab-nr').className = estado.tipo === 'nr' ? 'activo' : '';
    $('#tab-down').setAttribute('aria-selected', estado.tipo === 'down');
    $('#tab-nr').setAttribute('aria-selected', estado.tipo === 'nr');
    $('#filtros').hidden = !modelo.tickets;
  }

  function kpi(label, valor, color, extra, sub, filtro) {
    var cuerpo = '<span class="kpi-label">' + label + '</span><span class="kpi-valor ' + color + '">' + valor + '</span>' +
      (sub ? '<span class="kpi-sub">' + sub + '</span>' : '');
    if (!filtro) return '<div class="kpi ' + extra + '">' + cuerpo + '</div>';
    return '<button type="button" class="kpi click ' + extra + (estado.filtro === filtro ? ' activo' : '') + '" data-kf="' + filtro + '" aria-pressed="' + (estado.filtro === filtro) + '" title="Clic para ver estos equipos en la lista">' + cuerpo + '</button>';
  }

  function coincideFiltro(eq, f) {
    var reg = estadoRegla(eq);
    if (f === 'req') return reg === 'req' && !eq.ticket;
    if (f === 'casi') return reg === 'casi' && !eq.ticket;
    if (f === 'excl') return reg === 'excl' && !eq.ticket;
    if (f === 'con') return !!eq.ticket;
    if (f === 'seg') return reg === 'req' && !!eq.ticket;
    return true;
  }

  function aplicarFiltro(f) {
    estado.filtro = f;
    var bs = $('#filtros').querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) bs[i].className = bs[i].getAttribute('data-f') === f ? 'activo' : '';
    // si el equipo seleccionado ya no está en la lista, se selecciona el primero que sí
    var mes = mesActual(), cambio = false;
    if (mes) {
      var lista = mes.equipos.filter(function (e) { return coincideFiltro(e, f); });
      var actual = estado.sel[estado.tipo];
      if (lista.length && !lista.some(function (e) { return e.id === actual; })) { estado.sel[estado.tipo] = lista[0].id; cambio = true; }
    }
    renderKpis();
    renderLista();
    if (cambio) renderDetalle();
  }

  /* Regla de ticket: N días seguidos con al menos X caídas por día (la define servidor.py) */
  function estadoRegla(eq) {
    var rg = info().regla;
    if (!rg || eq.racha === undefined) return 'ninguno';
    if (exclusion(eq)) return 'excl';
    if (eq.racha >= rg.dias) return 'req';
    if (eq.racha === rg.dias - 1) return 'casi';
    return 'ninguno';
  }

  function renderKpis() {
    var mes = mesActual(), rg = info().regla;
    if (!mes) { $('#kpis').innerHTML = ''; return; }
    var n = mes.equipos.length;
    var alarmas = mes.total || sum(mes.equipos.map(function (e) { return e.total; }));
    if (!rg) {
      $('#kpis').innerHTML = kpi('Equipos con caídas', fmt(n), '', '', '') + kpi('Alarmas en el periodo', fmt(alarmas), 'verde', '', esc(rangoDias(mes.dias)));
      return;
    }
    var req = mes.equipos.filter(function (e) { return coincideFiltro(e, 'req'); });
    var casi = mes.equipos.filter(function (e) { return coincideFiltro(e, 'casi'); });
    var html = kpi('Requieren ticket', fmt(req.length), req.length ? 'naranja' : 'verde', 'alerta', '', 'req') +
      kpi('Por cumplir', fmt(casi.length), casi.length ? 'naranja' : '', '', '', 'casi');
    if (modelo.tickets) {
      var con = mes.equipos.filter(function (e) { return e.ticket; });
      var seg = con.filter(function (e) { return estadoRegla(e) === 'req'; }).length;
      html += kpi('Con ticket', fmt(con.length), 'verde', '', '', 'con') +
        kpi('Con ticket y siguen cayendo', fmt(seg), seg ? 'naranja' : '', '', '', 'seg');
    } else {
      html += kpi('Con ticket', '—', '', '', '') + kpi('Con ticket y siguen cayendo', '—', '', '', '');
    }
    $('#kpis').innerHTML = html.replace(/<div class="kpi alerta">/, '<div class="kpi alerta">');
  }

  function filaEquipo(eq, max) {
    var b = badge(eq);
    return '<button type="button" class="fila' + (eq.id === estado.sel[estado.tipo] ? ' sel' : '') + '" data-id="' + esc(eq.id) + '">' +
      '<div class="fila-top"><div class="fila-nombre"><span class="nombre">' + esc(eq.nombre) + '</span><span class="ip">' + esc(eq.ip) + '</span></div>' +
      '<div class="fila-der"><span class="total">' + fmt(eq.total) + '</span>' + (b ? '<span class="badge ' + b.cls + '"' + (eq.ticket ? ' title="' + esc(eq.ticket.estado) + '"' : '') + '>' + esc(b.txt) + '</span>' : '') + '</div></div>' +
      '<div class="barra"><span style="width:' + Math.max(1, Math.round(eq.total / max * 100)) + '%"></span></div></button>';
  }

  function renderLista() {
    var mes = mesActual();
    if (!mes) { $('#lista').innerHTML = '<div class="vacio">No hay datos para este reporte.</div>'; $('#nota-lista').textContent = ''; return; }
    var max = mes.equipos.length ? mes.equipos[0].total : 1;
    var q = estado.busqueda.trim().toLowerCase();
    var visibles = mes.equipos.filter(function (eq) {
      if (!coincideFiltro(eq, estado.filtro)) return false;
      return !(q && eq.nombre.toLowerCase().indexOf(q) < 0 && eq.ip.toLowerCase().indexOf(q) < 0);
    });
    // Con "Todos" la lista se agrupa por prioridad; con cualquier otro filtro va en un solo bloque
    var grupos = [];
    if (estado.filtro === 'todos' && info().regla && modelo.tickets) {
      var defs = [['req', 'Requieren ticket', '#D9603B'], ['casi', 'Por cumplir', '#F9B641'], ['seg', 'Con ticket · siguen cayendo', '#8895A3'], ['excl', 'No levantar ticket', '#5B6773'], ['resto', 'Demás equipos', '#C9D2DC']];
      defs.forEach(function (d) {
        var l = visibles.filter(function (e) {
          if (d[0] === 'resto') return !coincideFiltro(e, 'req') && !coincideFiltro(e, 'casi') && !coincideFiltro(e, 'seg') && !coincideFiltro(e, 'excl');
          return coincideFiltro(e, d[0]);
        });
        if (l.length) grupos.push({ titulo: d[1], color: d[2], lista: l });
      });
    } else {
      grupos.push({ titulo: '', lista: visibles });
    }
    var html = '', mostrados = 0;
    grupos.forEach(function (g) {
      var parte = '';
      g.lista.forEach(function (eq) {
        if (mostrados >= MAX_LISTA) return;
        mostrados++;
        parte += filaEquipo(eq, max);
      });
      if (!parte) return;
      html += (g.titulo ? '<div class="grupo-lista"><i style="background:' + g.color + '"></i>' + esc(g.titulo) + ' <span>' + fmt(g.lista.length) + '</span></div>' : '') + parte;
    });
    $('#lista').innerHTML = html || '<div class="vacio">No hay equipos con ese filtro.</div>';
    $('#nota-lista').textContent = visibles.length > mostrados
      ? 'Mostrando los primeros ' + mostrados + ' de ' + fmt(visibles.length) + ' equipos · usa el buscador para encontrar otros' : '';
  }

  function habilitarAcciones(si) {
    $('#btn-homologar').disabled = !si;
    $('#btn-grafico').disabled = !si;
  }

  var posDetalle = {};

  function renderDetalle() {
    var eq = eqSel();
    var cont = $('#detalle');
    if (!eq) { cont.innerHTML = '<div class="vacio">Selecciona un equipo.</div>'; habilitarAcciones(false); return; }
    var mi = ++tokenDetalle;
    habilitarAcciones(false);
    if (!eq._d) cont.innerHTML = '<div class="vacio">Cargando el detalle de ' + esc(eq.nombre) + '…</div>';
    obtenerDetalle(eq).then(function () {
      if (mi !== tokenDetalle) return;
      pintarDetalle(eq);
      habilitarAcciones(true);
    }).catch(function (err) {
      if (mi !== tokenDetalle) return;
      cont.innerHTML = '<div class="vacio">No pude cargar el detalle: ' + esc(err.message || err) + '</div>';
    });
  }

  /* Caídas por día: barras, el último día en rojo y el promedio en línea punteada */
  /* Ancho útil del panel de detalle: las gráficas se dibujan a este tamaño real para que no cambien de proporción */
  function anchoDetalle() {
    var el = document.getElementById('detalle');
    var cs = el ? getComputedStyle(el) : null;
    var w = el ? el.clientWidth - (cs ? parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) : 40) : 700;
    anchoUsado = Math.max(360, Math.round(w));
    return anchoUsado;
  }
  var anchoUsado = 0, reintentoAncho = false;

  function graficaDias(d) {
    var v = d.diario, n = v.length, sin = d.sin_datos || [];
    var H = 230, L = 8, R = 52, T = 26, B = 28, cw = anchoDetalle(), W = Math.max(cw, 56 * n + L + R);
    var base = H - B, slot = (W - L - R) / n, bw = Math.min(48, slot * 0.72);
    var rgd = info().regla, umb = rgd ? rgd.umbral : null;
    var mx = Math.max.apply(null, v.concat([1, umb || 0])), paso = mx > 400 ? 100 : (mx > 160 ? 50 : (mx > 60 ? 20 : 10));
    mx = Math.ceil(mx / paso) * paso;
    function Y(x) { return T + (base - T) * (1 - x / mx); }
    var o = '';
    for (var t = 0; t <= mx; t += paso) {
      o += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '" stroke="#EEF1F5"/>';
    }
    if (umb !== null) {
      o += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(umb).toFixed(1) + '" y2="' + Y(umb).toFixed(1) + '" stroke="#D9603B" stroke-width="1.5" stroke-dasharray="6 4"/>';
      o += '<text x="' + (W - R + 6) + '" y="' + (Y(umb) + 4).toFixed(1) + '" font-size="12" font-weight="700" fill="#D9603B">' + umb + '</text>';
    }
    var ult = -1;
    for (var k = n - 1; k >= 0; k--) { if (!sin[k]) { ult = k; break; } }
    v.forEach(function (x, i) {
      var cx = L + slot * (i + 0.5), es = i === ult;
      if (sin[i]) {
        o += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + (base - 18) + '" width="' + bw.toFixed(1) + '" height="18" rx="3" fill="#F4F6F9" stroke="#C9D2DC" stroke-dasharray="3 3"/>';
        if (bw >= 40) o += '<text x="' + cx.toFixed(1) + '" y="' + (base - 6) + '" font-size="9" fill="#8895A3" text-anchor="middle">sin registro</text>';
      } else {
        var y = Y(x);
        o += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, base - y).toFixed(1) + '" rx="3" fill="' + ((umb !== null ? x >= umb : es) ? '#D9603B' : '#267D8F') + '"><title>' + esc(lbl(d.dias[i])) + ': ' + fmt(x) + ' caídas</title></rect>';
        if (bw >= 22 || es) o += '<text x="' + cx.toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" font-size="12" font-weight="700" text-anchor="middle" fill="#14202B">' + fmt(x) + '</text>';
      }
      {
        var et = typeof d.dias[i] === 'string' ? d.dias[i] : String(d.dias[i]);
        o += '<text x="' + cx.toFixed(1) + '" y="' + (H - 9) + '" font-size="11" fill="' + (es ? '#14202B' : '#5B6773') + '" font-weight="' + (es ? 700 : 400) + '" text-anchor="middle">' + esc(et) + '</text>';
      }
    });
    return '<div class="dia-scroll"><svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" style="display:block" role="img" aria-label="Caídas por día" font-family="Segoe UI, Arial, sans-serif">' + o + '</svg></div>';
  }

  /* Caídas por hora (suma de todos los días): en amarillo las horas con más caídas */
  function graficaHoras(d) {
    var h = d.matriz.map(function (r) { return r.reduce(function (a, b) { return a + b; }, 0); });
    var mx = Math.max.apply(null, h.concat([1]));
    var W = Math.max(480, anchoDetalle()), H = 200, L = 4, T = 26, B = 28, base = H - B, slot = (W - L - 4) / 24, bw = slot - 3;
    var o = '';
    h.forEach(function (x, i) {
      var pico = x > 0 && x >= mx * 0.85, alto = Math.max(x > 0 ? 2 : 0, (base - T) * x / mx), cx = L + slot * (i + 0.5);
      o += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + (base - alto).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + alto.toFixed(1) + '" rx="2" fill="' + (pico ? '#F9B641' : '#B5D8DF') + '"><title>' + i + ':00 h · ' + fmt(x) + ' caídas</title></rect>';
      if (pico) o += '<text x="' + cx.toFixed(1) + '" y="' + (base - alto - 5).toFixed(1) + '" font-size="' + (W > 400 ? 12 : 10) + '" font-weight="700" text-anchor="middle" fill="#8A5A00">' + fmt(x) + '</text>';
      if (i % 3 === 0) o += '<text x="' + cx.toFixed(1) + '" y="' + (H - 9) + '" font-size="' + (W > 400 ? 12 : 10) + '" fill="#5B6773" text-anchor="middle">' + i + ' h</text>';
    });
    o += '<line x1="' + L + '" x2="' + (W - 4) + '" y1="' + base + '" y2="' + base + '" stroke="#C9D2DC"/>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" style="display:block;max-width:100%" role="img" aria-label="Caídas por hora" font-family="Segoe UI, Arial, sans-serif">' + o + '</svg>';
  }

  function pintarDetalle(eq) {
    var d = eq._d, b = badge(eq);

    var html = '<div class="det-head"><div><div class="det-nombre">' + esc(eq.nombre) + '</div>' +
      '<div class="det-info">' + esc(eq.ip) + ' · ' + fmt(eq.total) + ' caídas' +
      '</div></div>' +
      (b ? '<span class="badge ' + b.cls + '">' + esc(b.txt) + (eq.ticket ? ' · ' + esc(eq.ticket.estado) : '') + '</span>' : '') + '</div>';

    var ex = exclusion(eq);
    if (ex && !eq.ticket) html += '<p class="aviso-regla">' + esc(ex.motivo) + '</p>';

    html += '<div class="det-grid apilado"><div class="col-dia"><h3>Caídas por día</h3>' + graficaDias(d) + '</div>' +
      '<div class="col-hora"><h3>¿A qué hora caen?</h3>' + graficaHoras(d) + '</div></div>';

    if (estado.tipo === 'down') {
      var pu = d.puertos;
      var dias = {};
      pu.forEach(function (p) { Object.keys(p.dias).forEach(function (k) { dias[k] = 1; }); });
      var lista = d.dias.map(String).filter(function (k) { return dias[k]; });
      var anchoDia = (typeof d.dias[0] === 'string' ? 60 : 48);
      var cols = 'grid-template-columns:minmax(260px,1fr) repeat(' + lista.length + ',' + anchoDia + 'px) 56px';
      var minAncho = 260 + lista.length * (anchoDia + 6) + 56 + 6 + 12;
      var marcadosIdx = idxPuertos(eq), topP = pu.length ? pu[0].total : 0, verTodos = !!estado.verTodos[claveSel(eq)];
      var relevantes = pu.map(function (p, i) { return i; }).filter(function (i) {
        return verTodos || marcadosIdx.indexOf(i) >= 0 || (pu[i].total >= 3 && pu[i].total >= topP * 0.1);
      });
      var ocultos = pu.length - relevantes.length;
      html += '<div class="seccion"><h3>Puertos que más caen</h3><div class="tabla-puertos"><div class="tp" style="min-width:' + minAncho + 'px">';
      html += '<div class="tp-fila tp-head" style="' + cols + '"><span>Puerto</span>' + lista.map(function (k) { return '<span style="text-align:center">' + esc(lbl(/^\d+$/.test(k) ? Number(k) : k)) + '</span>'; }).join('') + '<span style="text-align:right">Total</span></div>';
      var marcados = idxPuertos(eq);
      relevantes.forEach(function (i) {
        var p = pu[i];
        html += '<button type="button" class="tp-fila' + (marcados.indexOf(i) >= 0 ? ' sel' : '') + '" data-p="' + i + '" aria-pressed="' + (marcados.indexOf(i) >= 0) + '" style="' + cols + '"><span class="tp-nombre"><span class="tp-check">' + (marcados.indexOf(i) >= 0 ? '✓' : '') + '</span>' + esc(p.nombre) + '</span>';
        lista.forEach(function (k) {
          var v = p.dias[k] || 0;
          var st = v > 0
            ? 'background:rgba(38,125,143,' + Math.min(0.9, 0.15 + v * 0.1).toFixed(2) + ');color:' + (v >= 5 ? '#FFFFFF' : '#14202B')
            : 'background:#F4F6F9;color:#5B6773';
          html += '<span class="tp-celda" style="' + st + '">' + (v > 0 ? v : '') + '</span>';
        });
        html += '<span class="tp-total">' + p.total + '</span></button>';
      });
      html += '</div></div>' + (ocultos > 0 ? '<button type="button" class="btn-mini" id="ver-puertos">Ver ' + ocultos + ' puerto' + (ocultos > 1 ? 's' : '') + ' con pocas caídas</button>'
        : (verTodos && pu.length > relevantes.length - 0 && pu.some(function (p) { return p.total < 3 || p.total < topP * 0.1; }) ? '<button type="button" class="btn-mini" id="ver-puertos">Ocultar puertos con pocas caídas</button>' : '')) + '</div>';
    }
    var previo = {};
    var clave = claveSel(eq);
    if (posDetalle.id === clave) { previo = posDetalle; } else { posDetalle = { id: clave }; }
    $('#detalle').innerHTML = html;
    // Si el panel cambió de ancho al pintarse, se redibujan las gráficas una sola vez con el ancho real
    var wReal = Math.max(360, Math.round($('#detalle').clientWidth - 40));
    if (!reintentoAncho && Math.abs(wReal - anchoUsado) > 6) { reintentoAncho = true; pintarDetalle(eq); reintentoAncho = false; return; }
    // La fecha más reciente queda a la vista; si ya desplazaste este equipo, se respeta tu posición.
    [['.dia-scroll', 'dia'], ['.tabla-puertos', 'puertos']].forEach(function (par) {
      var box = document.querySelector('#detalle ' + par[0]);
      if (!box) return;
      var ant = previo[par[1]];
      box.scrollLeft = ant ? ant.x : box.scrollWidth;
      if (ant) box.scrollTop = ant.y;
      box.addEventListener('scroll', function () {
        posDetalle[par[1]] = { x: box.scrollLeft, y: box.scrollTop };
      });
    });
  }

  function renderTodo() {
    asegurarSeleccion();
    renderEncabezado();
    renderKpis();
    renderLista();
    renderDetalle();
  }

  /* ---------- modales ---------- */
  var abierto = null;

  function abrir(id) {
    var m = $(id);
    m.hidden = false;
    abierto = m;
    var b = m.querySelector('button');
    if (b) b.focus();
  }
  function cerrar() {
    if (abierto) { abierto.hidden = true; abierto = null; }
  }

  function abrirHomologar() {
    var eq = eqSel();
    if (!eq || !eq._d) return;
    var pl = P[estado.tipo];
    var pn = puertosSel(eq).map(function (p) { return p.nombre; });
    $('#mh-t').textContent = pl.titulo(eq, pn);
    $('#mh-c').textContent = pl.cuerpo(eq, pn);
    abrir('#modal-homologar');
  }

  function abrirGrafico() {
    var eq = eqSel();
    if (!eq || !eq._d) return;
    var arriba = evidenciaSVG(estado.tipo, eq, puertosSel(eq));
    $('#mg-imagen').innerHTML = '<div class="evid">' + arriba.svg + '</div>';
    $('#mg-aviso').textContent = '';
    abrir('#modal-grafico');
  }

  /* ---------- portapapeles ---------- */
  function copiarTexto(texto) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(texto).catch(function () { return copiarViejo(texto); });
    }
    return copiarViejo(texto);
  }
  function copiarViejo(texto) {
    return new Promise(function (ok, fallo) {
      var t = document.createElement('textarea');
      t.value = texto;
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.appendChild(t);
      t.select();
      var res = false;
      try { res = document.execCommand('copy'); } catch (e) { res = false; }
      document.body.removeChild(t);
      res ? ok() : fallo(new Error('No se pudo copiar'));
    });
  }
  function destello(btn, texto) {
    var original = btn.textContent;
    btn.textContent = texto;
    setTimeout(function () { btn.textContent = original; }, 1500);
  }

  function copiarImagen() {
    var aviso = $('#mg-aviso');
    var eq = eqSel();
    if (!eq || !eq._d) return;
    if (!(navigator.clipboard && window.ClipboardItem)) {
      aviso.textContent = 'Este navegador no permite copiar imágenes. Usa Chrome o Edge.';
      return;
    }
    var img = evidenciaSVG(estado.tipo, eq, puertosSel(eq), { copia: true });
    var scale = 2;
    var blob = new Blob([img.svg], { type: 'image/svg+xml;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var im = new Image();
    im.onload = function () {
      var c = document.createElement('canvas');
      c.width = img.w * scale;
      c.height = img.h * scale;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (png) {
        navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(function () {
          destello($('#mg-copiar'), '¡Imagen copiada!');
          aviso.textContent = 'Lista para pegar en el ticket (Ctrl + V).';
        }).catch(function () {
          aviso.textContent = 'No se pudo copiar la imagen. Revisa los permisos del navegador.';
        });
      }, 'image/png');
    };
    im.onerror = function () { aviso.textContent = 'No se pudo generar la imagen.'; };
    im.src = url;
  }

  /* ---------- eventos ---------- */
  $('#tab-down').addEventListener('click', function () { estado.tipo = 'down'; estado.puerto = 0; renderTodo(); });
  $('#tab-nr').addEventListener('click', function () { estado.tipo = 'nr'; renderTodo(); });

  $('#filtros').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-f]');
    if (!b) return;
    aplicarFiltro(b.getAttribute('data-f'));
  });
  $('#kpis').addEventListener('click', function (ev) {
    var k = ev.target.closest('button[data-kf]');
    if (!k) return;
    var f = k.getAttribute('data-kf');
    aplicarFiltro(estado.filtro === f ? 'todos' : f);
  });

  $('#buscar').addEventListener('input', function (ev) {
    estado.busqueda = ev.target.value;
    renderLista();
  });

  $('#lista').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-id]');
    if (!b) return;
    estado.sel[estado.tipo] = b.getAttribute('data-id');
    estado.puerto = 0;
    renderLista();
    renderDetalle();
  });

  $('#detalle').addEventListener('click', function (ev) {
    var vp = ev.target.closest('#ver-puertos');
    if (vp) {
      var e0 = eqSel();
      if (e0 && e0._d) { var k0 = claveSel(e0); estado.verTodos[k0] = !estado.verTodos[k0]; pintarDetalle(e0); }
      return;
    }
    var b = ev.target.closest('button[data-p]');
    if (!b) return;
    var eq = eqSel();
    if (!eq || !eq._d) return;
    var i = Number(b.getAttribute('data-p'));
    var act = idxPuertos(eq).slice();
    var pos = act.indexOf(i);
    if (pos >= 0) { if (act.length > 1) act.splice(pos, 1); } else act.push(i);
    estado.manual[claveSel(eq)] = act;
    pintarDetalle(eq);
  });

  $('#mes').addEventListener('change', function (ev) {
    if (!ev.target || ev.target.id !== 'sel-mes') return;
    estado.mes[estado.tipo] = Number(ev.target.value);
    estado.sel[estado.tipo] = null;
    estado.puerto = 0;
    renderTodo();
  });

  $('#btn-homologar').addEventListener('click', abrirHomologar);
  $('#btn-grafico').addEventListener('click', abrirGrafico);
  $('#mg-copiar').addEventListener('click', copiarImagen);

  document.addEventListener('click', function (ev) {
    var c = ev.target.closest('[data-copiar]');
    if (c) {
      var texto = $('#' + c.getAttribute('data-copiar')).textContent;
      copiarTexto(texto).then(function () { destello(c, '¡Copiado!'); }).catch(function () { destello(c, 'No se pudo'); });
      return;
    }
    if (ev.target.closest('[data-cerrar]')) { cerrar(); return; }
    if (ev.target.classList && ev.target.classList.contains('scrim')) cerrar();
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') cerrar();
  });

  /* ---------- inicio ---------- */
  habilitarAcciones(false);
  $('#titulo').textContent = TITULOS[estado.tipo];
  $('#subtitulo').textContent = 'Leyendo datos…';
  cargar(false).then(renderTodo);
})();
