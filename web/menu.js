/* Menú lateral del Portal NOC.
   Para agregar una sección nueva: añade una línea en SECCIONES (y crea su página .html). */
(function () {
  var SECCIONES = [
    { ruta: '/', archivos: ['index.html'], texto: 'Inicio', ico: '<path d="M3 11l9-8 9 8v10H3z"/>' },
    { grupo: 'Reportes' },
    { ruta: 'alarmas.html', archivos: ['alarmas.html'], texto: 'Alarmas', ico: '<path d="M3 12h4l3-8 4 16 3-8h4"/>' },
    { ruta: 'omisiones.html', archivos: ['omisiones.html', 'omisiones_grupos.html'], texto: 'Omisiones', ico: '<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h4"/>' },
    { ruta: 'repetitividad.html', archivos: ['repetitividad.html'], texto: 'Repetitividad', ico: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4"/>' },
    { ruta: 'estadistica.html', archivos: ['estadistica.html'], texto: 'Estadística', ico: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
    { grupo: 'Herramientas' },
    { ruta: 'creacion.html', archivos: ['creacion.html'], texto: 'Limpieza de archivos', ico: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="5" rx="1"/><rect x="13" y="12" width="8" height="9" rx="1"/><rect x="3" y="15" width="8" height="6" rx="1"/>' }
  ];
  var NOMBRE = 'Jesús Toledo';

  /* Conteo de alarmas, compartido por el menú (insignia) y por Inicio */
  var promesa = null;
  window.NOC = { alarmas: function () {
    if (promesa) return promesa;
    promesa = fetch('/api/resumen', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.error || !j.datos) return null;
      var o = { req: 0, casi: 0, con: 0, ultimo: null };
      ['down', 'nr'].forEach(function (t) {
        var d = j.datos[t]; if (!d || !d.meses) return;
        var ms = d.meses.filter(function (m) { return m.clave !== 'todos'; });
        var ult = ms[ms.length - 1], rg = d.regla; if (!ult || !rg) return;
        if (rg.ultimo && (!o.ultimo || rg.ultimo > o.ultimo)) o.ultimo = rg.ultimo;
        ult.equipos.forEach(function (e) {
          if (e.ticket) o.con++;
          else if (e.racha >= rg.dias) o.req++;
          else if (e.racha === rg.dias - 1) o.casi++;
        });
      });
      return o;
    }).catch(function () { return null; });
    return promesa;
  } };
  var actual = (location.pathname.split('/').pop() || 'index.html').toLowerCase();

  function leer() { try { return localStorage.getItem('menu-contraido') === '1'; } catch (e) { return false; } }
  function guardar(v) { try { localStorage.setItem('menu-contraido', v ? '1' : '0'); } catch (e) {} }

  var h = '<a class="menu-logo" href="/"><i>N</i><span class="menu-txt">Portal NOC</span></a>';
  SECCIONES.forEach(function (s) {
    if (s.grupo) { h += '<div class="menu-sec"><span>' + s.grupo + '</span></div>'; return; }
    var act = s.archivos.indexOf(actual) >= 0 ? ' act' : '';
    h += '<a class="menu-it' + act + '" href="' + s.ruta + '" title="' + s.texto + '"' + (act ? ' aria-current="page"' : '') + '><svg viewBox="0 0 24 24">' + s.ico + '</svg><span class="menu-txt">' + s.texto + '</span></a>';
  });
  h += '<div class="menu-pie"><div class="menu-perfil" title="' + NOMBRE + '"><img src="foto.jpg" alt=""><span class="menu-txt">' + NOMBRE + '</span></div>' +
    '<button type="button" class="menu-col" id="menu-col" title="Contraer o abrir el menú"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg><span class="menu-txt">Contraer menú</span></button></div>';

  var nav = document.createElement('nav');
  nav.className = 'menu'; nav.setAttribute('aria-label', 'Menú principal'); nav.innerHTML = h;
  var cont = document.createElement('div'); cont.className = 'contenido';
  var hijos = Array.prototype.slice.call(document.body.childNodes);
  hijos.forEach(function (n) { if (!(n.nodeName === 'SCRIPT')) cont.appendChild(n); });
  document.body.insertBefore(cont, document.body.firstChild);
  document.body.insertBefore(nav, cont);
  document.body.classList.add('con-menu');
  if (leer()) document.body.classList.add('menu-c');
  if (location.protocol !== 'file:') window.NOC.alarmas().then(function (a) {
    if (!a || !a.req) return;
    var it = nav.querySelector('a[href="alarmas.html"]');
    if (it) { var b = document.createElement('span'); b.className = 'menu-ins'; b.textContent = a.req; b.title = a.req + ' equipos requieren ticket'; it.appendChild(b); }
  });
  document.getElementById('menu-col').addEventListener('click', function () {
    var c = document.body.classList.toggle('menu-c'); guardar(c);
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
  });
})();
