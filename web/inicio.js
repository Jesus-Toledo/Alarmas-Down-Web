/* Inicio: resumen en vivo de cada reporte */
(function () {
  function $(s) { return document.querySelector(s); }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  var MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var MC = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  NOC.alarmas().then(function (a) {
    if (!a) return;
    $('#al-req').textContent = fmt(a.req); $('#al-casi').textContent = fmt(a.casi); $('#al-con').textContent = fmt(a.con);
    if (!a.req) $('#al-req').className = 'verde';
    if (a.ultimo) {
      var p = a.ultimo.split('-'), f = new Date(+p[0], +p[1] - 1, +p[2]), h = new Date();
      var dias = Math.round((new Date(h.getFullYear(), h.getMonth(), h.getDate()) - f) / 86400000);
      $('#chip-datos').hidden = false;
      $('#txt-datos').textContent = 'Alarmas · datos al ' + (+p[2]) + ' ' + MC[+p[1] - 1] + (dias > 1 ? ' · hace ' + dias + ' días' : '');
      $('#pt-datos').className = 'pt' + (dias > 1 ? ' viejo' : '');
    }
  });

  fetch('/api/omisiones', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
    if (j.error || !j.tickets || !j.tickets.length) return;
    var porMes = {};
    j.tickets.forEach(function (t) {
      var vacios = [t.a === '', t.b === '', t.d1 === '', t.d2 === ''].filter(Boolean).length, m = (t.t || '').slice(0, 7);
      if (!m) return;
      var g = porMes[m] = porMes[m] || { n: 0, v: 0, pend: 0 };
      g.n++; g.v += vacios; if (vacios > 0 && !t.f) g.pend++;
    });
    var meses = Object.keys(porMes).sort(), ult = meses[meses.length - 1];
    var pct = function (g) { return g.n ? (g.n * 4 - g.v) / (g.n * 4) : null; };
    var u = porMes[ult], pu = pct(u);
    $('#om-pct').textContent = pu === null ? '—' : (pu * 100).toFixed(1) + '%';
    $('#om-mes').textContent = 'cumplimiento · ' + MES[+ult.slice(5, 7) - 1];
    $('#om-pend').textContent = fmt(u.pend);
    var y = +ult.slice(0, 4), m = +ult.slice(5, 7) - 1; if (m === 0) { m = 12; y--; }
    var ant = y + '-' + (m < 10 ? '0' + m : m), pa = porMes[ant] ? pct(porMes[ant]) : null;
    if (pu !== null && pa !== null) {
      var d = (pu - pa) * 100, ab = Math.abs(d).toFixed(1).replace(/\.0$/, '');
      var el = $('#om-var');
      if (Math.abs(d) < 0.05) el.textContent = '0';
      else { el.textContent = (d > 0 ? '▲ ' : '▼ ') + ab; el.className = d > 0 ? 'verde' : 'rojo'; }
      $('#om-vs').textContent = (ab === '1' ? 'punto' : 'puntos') + ' vs ' + MES[+ant.slice(5, 7) - 1];
    } else { $('#om-vs').textContent = 'sin mes anterior'; }
  }).catch(function () {});
})();
