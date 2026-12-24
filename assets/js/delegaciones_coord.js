/**
 * PIMAgs 2026 - Coordinación Delegaciones Urbanas y Rurales y Desarrollo Social
 * Mapa interactivo de 16 Delegaciones + Bitácora de Actividades (2025-2026) + Servicios Públicos
 */
window.DelegacionesCoordApp = {
  inicializado: false,
  mapa: null,
  capaDelegaciones: null,
  capaEtiquetas: null,
  modoMapa: 'actividades', // 'actividades' | 'asistentes' | 'sp'
  tabActual: 'bitacora', // 'bitacora' | 'servicios' | 'comparativo'
  filtroAnio: 'todos',
  filtroMes: 'todos',
  filtroDelegacion: 'todos',
  filtroIndicador: 'todos',
  busquedaTexto: '',
  paginaActual: 1,
  porPagina: 25,
  filtrados: [],
  chartMeses: null,
  chartIndicadores: null,

  DELEG_META_URB_RUR: {
    'Calvillito': 'Rural',
    'Cañada Honda': 'Rural',
    'Peñuelas': 'Rural',
    'Salto de los Salado': 'Rural',
    'Centro Oriente': 'Urbana',
    'Centro Poniente': 'Urbana',
    'Guadalupe Peralta': 'Urbana',
    'Insurgentes': 'Urbana',
    'Morelos': 'Urbana',
    'Mujeres Ilustres': 'Urbana',
    'Ojocaliente': 'Urbana',
    'Pocitos': 'Urbana',
    'Pozo Bravo': 'Urbana',
    'San Marcos': 'Urbana',
    'Santa Anita': 'Urbana',
    'Villas de Nuestra Señora de la Asunción': 'Urbana',
    'Coordinación General': 'Coordinación Central'
  },

  MESES_NOMBRES: ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],

  iniciar() {
    if (this.inicializado) return;
    this.inicializado = true;
    this.poblarSelectores();
    this.initMapa();
    this.aplicarFiltros();
    if (window.lucide) window.lucide.createIcons();
  },

  escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  poblarSelectores() {
    const selDel = document.getElementById('delFiltroDelegacion');
    if (selDel && window.DELEGACIONES_GEOJSON) {
      const names = window.DELEGACIONES_GEOJSON.features.map(f => f.properties.id).sort((a, b) => a.localeCompare(b, 'es'));
      let html = '<option value="todos">Todas (16 Del. + Coord.)</option>';
      names.forEach(n => {
        const tipo = this.DELEG_META_URB_RUR[n] || '';
        html += `<option value="${this.escHtml(n)}">${this.escHtml(n)} (${tipo})</option>`;
      });
      html += '<option value="Coordinación General">Coordinación General / Central</option>';
      selDel.innerHTML = html;
    }

    const selInd = document.getElementById('delFiltroIndicador');
    const acts = window.DELEGACIONES_COORD_ACTIVIDADES || [];
    if (selInd && acts.length > 0) {
      const indMap = {};
      acts.forEach(a => {
        if (a.ic && !indMap[a.ic]) indMap[a.ic] = a.in || a.ic;
      });
      let html = '<option value="todos">Todos los Indicadores (I-1 a I-8)</option>';
      Object.keys(indMap).sort().forEach(k => {
        const shortName = (indMap[k] || '').slice(0, 56);
        html += `<option value="${this.escHtml(k)}">${this.escHtml(k)} · ${this.escHtml(shortName)}</option>`;
      });
      selInd.innerHTML = html;
    }
  },

  initMapa() {
    if (this.mapa) return;
    const cont = document.getElementById('mapaDelegacionesCoord');
    if (!cont || typeof L === 'undefined') return;

    this.mapa = L.map('mapaDelegacionesCoord', {
      center: [21.865, -102.315],
      zoom: 11,
      zoomControl: true,
      maxZoom: 18
    });

    const streets = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      attribution: '&copy; Google Maps'
    });
    const sat = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      attribution: '&copy; Google Maps'
    });
    streets.addTo(this.mapa);
    L.control.layers({ 'Mapa Google Calles': streets, 'Satélite Google HD': sat }, null, { position: 'topright' }).addTo(this.mapa);

    this.capaDelegaciones = L.layerGroup().addTo(this.mapa);
    this.capaEtiquetas = L.layerGroup().addTo(this.mapa);
  },

  centrarMapa() {
    if (!this.mapa || !this.capaDelegaciones) return;
    try {
      const bounds = L.geoJSON(window.DELEGACIONES_GEOJSON).getBounds();
      if (bounds.isValid()) this.mapa.fitBounds(bounds, { padding: [20, 20] });
    } catch (e) {}
  },

  setFiltroAnio(val) {
    this.filtroAnio = val;
    this.paginaActual = 1;
    this.aplicarFiltros();
  },

  setFiltroMes(val) {
    this.filtroMes = val;
    this.paginaActual = 1;
    this.aplicarFiltros();
  },

  setFiltroDelegacion(val) {
    this.filtroDelegacion = val;
    const sel = document.getElementById('delFiltroDelegacion');
    if (sel) sel.value = val;
    this.paginaActual = 1;
    this.aplicarFiltros();
  },

  setFiltroIndicador(val) {
    this.filtroIndicador = val;
    this.paginaActual = 1;
    this.aplicarFiltros();
  },

  setBusqueda(val) {
    this.busquedaTexto = (val || '').trim().toLowerCase();
    this.paginaActual = 1;
    this.aplicarFiltros();
  },

  cambiarModoMapa(modo) {
    this.modoMapa = modo;
    document.querySelectorAll('.btn-modo-delmapa').forEach(btn => {
      const active = btn.dataset.modo === modo;
      btn.className = active
        ? 'btn-modo-delmapa px-3 py-1.5 rounded-xl text-xs font-bold bg-brand-navy text-white shadow-sm cursor-pointer transition'
        : 'btn-modo-delmapa px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer transition';
    });
    this.renderMapa();
  },

  cambiarTab(tab) {
    this.tabActual = tab;
    ['bitacora', 'servicios', 'comparativo'].forEach(t => {
      const pane = document.getElementById('delTabPane_' + t);
      const btn = document.getElementById('delTabBtn_' + t);
      if (pane) pane.classList.toggle('hidden', t !== tab);
      if (btn) {
        btn.className = t === tab
          ? 'px-4 py-2 rounded-xl text-xs font-extrabold bg-brand-navy text-white shadow-sm cursor-pointer transition'
          : 'px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer transition';
      }
    });
    this.renderTabActual();
  },

  getSpFiltrados(ignorarDelegacion = false) {
    const sp = window.DELEGACIONES_COORD_SP || [];
    return sp.filter(r => {
      if (this.filtroAnio !== 'todos' && String(r.a) !== this.filtroAnio) return false;
      if (this.filtroMes !== 'todos' && String(r.m) !== this.filtroMes) return false;
      if (!ignorarDelegacion && this.filtroDelegacion !== 'todos' && r.d !== this.filtroDelegacion) return false;
      return true;
    });
  },

  getActsSinDelegFilter() {
    const acts = window.DELEGACIONES_COORD_ACTIVIDADES || [];
    const q = this.busquedaTexto;
    return acts.filter(a => {
      if (this.filtroAnio !== 'todos' && String(a.y) !== this.filtroAnio) return false;
      if (this.filtroMes !== 'todos' && String(a.mo) !== this.filtroMes) return false;
      if (this.filtroIndicador !== 'todos' && a.ic !== this.filtroIndicador) return false;
      if (q) {
        const hay = `${a.dl} ${a.ac} ${a.tm} ${a.sd} ${a.og} ${a.cd} ${a.in} ${a.ds}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  },

  aplicarFiltros() {
    const actsBase = this.getActsSinDelegFilter();
    this.actsBaseParaMapa = actsBase;
    this.filtrados = this.filtroDelegacion === 'todos'
      ? actsBase
      : actsBase.filter(a => a.dl === this.filtroDelegacion);

    this.renderKPIs();
    this.renderMapa();
    this.renderDetallePanel();
    this.renderGraficas();
    this.renderTabActual();
  },

  renderKPIs() {
    const rows = this.filtrados;
    const c25 = rows.filter(r => r.y === 2025).length;
    const c26 = rows.filter(r => r.y === 2026).length;
    let asist = 0, hom = 0, muj = 0;
    const delSet = new Set();
    const indSet = new Set();
    let hasCoord = false;
    rows.forEach(r => {
      asist += (r.tt || 0);
      hom += (r.hm || 0);
      muj += (r.mj || 0);
      if (r.dl === 'Coordinación General') hasCoord = true;
      else if (r.dl) delSet.add(r.dl);
      if (r.ic && /^I-[1-8]$/.test(r.ic)) indSet.add(r.ic);
    });

    const spRows = this.getSpFiltrados(false);
    let m2Tot = 0, accUrban = 0;
    spRows.forEach(s => {
      m2Tot += (s.desm || 0) + (s.aran || 0) + (s.barr || 0) + (s.pap || 0);
      accUrban += (s.cont || 0) + (s.muebl || 0) + (s.poda || 0) + (s.ref || 0);
    });

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('del_kpi_actividades', rows.length.toLocaleString('es-MX'));
    setTxt('del_kpi_actividades_sub', `2025: ${c25.toLocaleString('es-MX')} · 2026: ${c26.toLocaleString('es-MX')}`);
    setTxt('del_kpi_asistentes', asist.toLocaleString('es-MX'));
    setTxt('del_kpi_asistentes_sub', `Mujeres: ${muj.toLocaleString('es-MX')} · Hombres: ${hom.toLocaleString('es-MX')}`);
    setTxt('del_kpi_cobertura', `${Math.min(16, delSet.size)} / 16`);
    setTxt('del_kpi_cobertura_sub', `${indSet.size} indicadores (I-1 a I-8)${hasCoord ? ' + Coord. Gral.' : ''}`);
    setTxt('del_kpi_sp', `${Math.round(m2Tot).toLocaleString('es-MX')} m²`);
    setTxt('del_kpi_sp_sub', `${accUrban.toLocaleString('es-MX')} acciones en contenedores, poda y retiros`);
  },

  getColorEscala(val, maxVal) {
    if (val <= 0 || maxVal <= 0) return '#CBD5E1';
    const r = val / maxVal;
    if (r > 0.75) return '#0A3B66';
    if (r > 0.50) return '#0284C7';
    if (r > 0.25) return '#009FB9';
    return '#38BDF8';
  },

  renderMapa() {
    if (!this.mapa || !this.capaDelegaciones || !window.DELEGACIONES_GEOJSON) return;
    this.capaDelegaciones.clearLayers();
    this.capaEtiquetas.clearLayers();

    const stats = {};
    (this.actsBaseParaMapa || []).forEach(a => {
      if (!stats[a.dl]) stats[a.dl] = { acts: 0, asist: 0, y25: 0, y26: 0, m2: 0 };
      stats[a.dl].acts++;
      stats[a.dl].asist += (a.tt || 0);
      if (a.y === 2025) stats[a.dl].y25++; else stats[a.dl].y26++;
    });
    this.getSpFiltrados(true).forEach(s => {
      if (!stats[s.d]) stats[s.d] = { acts: 0, asist: 0, y25: 0, y26: 0, m2: 0 };
      stats[s.d].m2 += (s.desm || 0) + (s.aran || 0) + (s.barr || 0) + (s.pap || 0);
    });

    const getVal = (id) => {
      const st = stats[id] || { acts: 0, asist: 0, m2: 0 };
      if (this.modoMapa === 'asistentes') return st.asist;
      if (this.modoMapa === 'sp') return Math.round(st.m2);
      return st.acts;
    };

    let maxVal = 0;
    window.DELEGACIONES_GEOJSON.features.forEach(f => {
      const v = getVal(f.properties.id);
      if (v > maxVal) maxVal = v;
    });

    const geoLayer = L.geoJSON(window.DELEGACIONES_GEOJSON, {
      style: (feat) => {
        const id = feat.properties.id;
        const val = getVal(id);
        const selected = this.filtroDelegacion === id;
        return {
          color: selected ? '#E11482' : '#ffffff',
          weight: selected ? 3.5 : 1.5,
          opacity: 1,
          fillColor: selected ? '#E11482' : this.getColorEscala(val, maxVal),
          fillOpacity: selected ? 0.65 : 0.58
        };
      },
      onEachFeature: (feat, layer) => {
        const id = feat.properties.id;
        const st = stats[id] || { acts: 0, asist: 0, y25: 0, y26: 0, m2: 0 };
        const tipo = this.DELEG_META_URB_RUR[id] || 'Delegación';
        const valTxt = this.modoMapa === 'sp'
          ? `${Math.round(st.m2).toLocaleString('es-MX')} m²`
          : (this.modoMapa === 'asistentes' ? `${st.asist.toLocaleString('es-MX')} asist.` : `${st.acts.toLocaleString('es-MX')} act.`);

        layer.bindTooltip(`
          <div class="text-xs font-sans">
            <div class="font-extrabold text-[#0A3B66]">${this.escHtml(id)} <span class="text-[10px] font-semibold text-slate-500">(${tipo})</span></div>
            <div>Actividades DS: <b>${st.acts.toLocaleString('es-MX')}</b> (2025: ${st.y25} · 2026: ${st.y26})</div>
            <div>Asistentes: <b>${st.asist.toLocaleString('es-MX')}</b></div>
            <div>Serv. Públicos: <b>${Math.round(st.m2).toLocaleString('es-MX')} m²</b></div>
          </div>
        `, { sticky: true });

        layer.on({
          click: () => {
            const next = (this.filtroDelegacion === id) ? 'todos' : id;
            this.setFiltroDelegacion(next);
          }
        });

        const lat = feat.properties.centroid_lat;
        const lng = feat.properties.centroid_lng;
        if (lat && lng) {
          const shortName = id
            .replace('Villas de Nuestra Señora de la Asunción', 'V.N.S.A.')
            .replace('Salto de los Salado', 'Salto Salado')
            .replace('Guadalupe Peralta', 'Gpe. Peralta')
            .replace('Mujeres Ilustres', 'M. Ilustres')
            .replace('Centro Oriente', 'C. Oriente')
            .replace('Centro Poniente', 'C. Poniente');
          const compactVal = this.modoMapa === 'sp'
            ? `${(st.m2 >= 1000000 ? (st.m2 / 1000000).toFixed(1) + 'M' : Math.round(st.m2 / 1000) + 'k')} m²`
            : (this.modoMapa === 'asistentes' ? st.asist.toLocaleString('es-MX') : st.acts.toLocaleString('es-MX'));
          const selected = this.filtroDelegacion === id;
          const badge = L.divIcon({
            className: 'deleg-map-label',
            html: `<div style="transform:translate(-50%,-50%);background:${selected ? '#E11482' : 'rgba(10,59,102,0.9)'};color:#fff;padding:1px 5px;border-radius:9999px;font-size:9px;line-height:1.15;font-weight:700;white-space:nowrap;border:1px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.35);pointer-events:none;">${this.escHtml(shortName)}: ${compactVal}</div>`,
            iconSize: [0, 0]
          });
          L.marker([lat, lng], { icon: badge, interactive: false }).addTo(this.capaEtiquetas);
        }
      }
    }).addTo(this.capaDelegaciones);

    if (!this._mapaCentradoUnaVez) {
      this._mapaCentradoUnaVez = true;
      try { this.mapa.fitBounds(geoLayer.getBounds(), { padding: [18, 18] }); } catch (e) {}
    }
  },

  renderDetallePanel() {
    const el = document.getElementById('delPanelDetalle');
    if (!el) return;
    const rows = this.filtrados;
    const titulo = this.filtroDelegacion === 'todos' ? 'Municipio de Aguascalientes (16 Delegaciones)' : `Delegación ${this.filtroDelegacion}`;
    const tipo = this.DELEG_META_URB_RUR[this.filtroDelegacion] || 'Cobertura Integral Urbana y Rural';

    const c25 = rows.filter(r => r.y === 2025).length;
    const c26 = rows.filter(r => r.y === 2026).length;
    let totA = 0, hom = 0, muj = 0;
    const sedes = {};
    const inds = {};
    rows.forEach(r => {
      totA += (r.tt || 0);
      hom += (r.hm || 0);
      muj += (r.mj || 0);
      if (r.sd && r.sd !== '-' && r.sd.length > 2) sedes[r.sd] = (sedes[r.sd] || 0) + 1;
      if (r.ic) inds[r.ic] = (inds[r.ic] || 0) + 1;
    });

    const topSedes = Object.entries(sedes).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const spRows = this.getSpFiltrados(false);
    let spSum = { desm: 0, aran: 0, barr: 0, mal: 0, cont: 0, muebl: 0, poda: 0, ref: 0, agua: 0 };
    spRows.forEach(s => {
      spSum.desm += s.desm || 0;
      spSum.aran += s.aran || 0;
      spSum.barr += s.barr || 0;
      spSum.mal += s.mal || 0;
      spSum.cont += s.cont || 0;
      spSum.muebl += s.muebl || 0;
      spSum.poda += s.poda || 0;
      spSum.ref += s.ref || 0;
      spSum.agua += s.agua || 0;
    });

    el.innerHTML = `
      <div class="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-cyan-100 text-[#0A3B66]">${this.escHtml(tipo)}</span>
          <h3 class="text-lg font-extrabold text-slate-900 font-display mt-1">${this.escHtml(titulo)}</h3>
        </div>
        ${this.filtroDelegacion !== 'todos' ? `<button type="button" onclick="DelegacionesCoordApp.setFiltroDelegacion('todos')" class="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded-lg cursor-pointer">Ver todas</button>` : ''}
      </div>

      <div class="grid grid-cols-3 gap-2 pt-3 text-center">
        <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <span class="text-[10px] font-bold text-slate-400 uppercase block">Total Act.</span>
          <span class="text-base font-black text-[#0A3B66]">${rows.length.toLocaleString('es-MX')}</span>
        </div>
        <div class="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
          <span class="text-[10px] font-bold text-sky-700 uppercase block">Año 2025</span>
          <span class="text-base font-black text-sky-900">${c25.toLocaleString('es-MX')}</span>
        </div>
        <div class="p-2.5 rounded-xl bg-cyan-50 border border-cyan-200">
          <span class="text-[10px] font-bold text-cyan-700 uppercase block">Año 2026</span>
          <span class="text-base font-black text-cyan-900">${c26.toLocaleString('es-MX')}</span>
        </div>
      </div>

      <div class="pt-3 space-y-1.5">
        <span class="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">Participación Ciudadana en Actividades</span>
        <div class="grid grid-cols-3 gap-2 text-xs">
          <div class="p-2 bg-pink-50/70 border border-pink-200/70 rounded-lg"><span class="text-[10px] text-pink-700 font-bold block">Mujeres</span><b class="text-pink-950">${muj.toLocaleString('es-MX')}</b></div>
          <div class="p-2 bg-blue-50/70 border border-blue-200/70 rounded-lg"><span class="text-[10px] text-blue-700 font-bold block">Hombres</span><b class="text-blue-950">${hom.toLocaleString('es-MX')}</b></div>
          <div class="p-2 bg-emerald-50/70 border border-emerald-200/70 rounded-lg"><span class="text-[10px] text-emerald-700 font-bold block">Total Asist.</span><b class="text-emerald-950">${totA.toLocaleString('es-MX')}</b></div>
        </div>
      </div>

      <div class="pt-3 space-y-1.5">
        <span class="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">Servicios Públicos Operativos (Acumulado Filtro)</span>
        <div class="grid grid-cols-2 gap-1.5 text-[11px]">
          <div class="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100"><span>Desmalezado:</span><b>${Math.round(spSum.desm).toLocaleString('es-MX')} m²</b></div>
          <div class="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100"><span>Barrido y Sopl.:</span><b>${Math.round(spSum.barr).toLocaleString('es-MX')} m²</b></div>
          <div class="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100"><span>Arañado:</span><b>${Math.round(spSum.aran).toLocaleString('es-MX')} m²</b></div>
          <div class="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100"><span>Disp. Maleza:</span><b>${Math.round(spSum.mal).toLocaleString('es-MX')} kg</b></div>
          <div class="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100"><span>Contenedores:</span><b>${spSum.cont.toLocaleString('es-MX')}</b></div>
          <div class="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100"><span>Muebles/Llantas:</span><b>${spSum.muebl.toLocaleString('es-MX')}</b></div>
          <div class="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100"><span>Poda árboles:</span><b>${spSum.poda.toLocaleString('es-MX')}</b></div>
          <div class="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100"><span>Reforestación:</span><b>${spSum.ref.toLocaleString('es-MX')}</b></div>
        </div>
      </div>

      <div class="pt-3 space-y-1.5">
        <span class="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">Principales Colonias / Sedes Atendidas</span>
        <div class="flex flex-wrap gap-1.5">
          ${topSedes.length > 0 ? topSedes.map(([s, c]) => `<span class="px-2 py-0.5 bg-slate-100 text-slate-700 text-[10px] font-bold rounded-md border border-slate-200">${this.escHtml(s)} (${c})</span>`).join('') : '<span class="text-xs text-slate-400">Sin sedes registradas en este filtro</span>'}
        </div>
      </div>
    `;
  },

  renderGraficas() {
    if (typeof Chart === 'undefined') return;
    const rows = this.filtrados;

    const m25 = new Array(12).fill(0);
    const m26 = new Array(12).fill(0);
    const indCounts = {};
    rows.forEach(r => {
      if (r.mo >= 1 && r.mo <= 12) {
        if (r.y === 2025) m25[r.mo - 1]++;
        else if (r.y === 2026) m26[r.mo - 1]++;
      }
      const key = r.ic || 'Sin clave';
      indCounts[key] = (indCounts[key] || 0) + 1;
    });

    const ctxM = document.getElementById('chartDelegMeses');
    if (ctxM) {
      if (this.chartMeses) this.chartMeses.destroy();
      this.chartMeses = new Chart(ctxM, {
        type: 'bar',
        data: {
          labels: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
          datasets: [
            { label: 'Actividades 2025', data: m25, backgroundColor: '#0A3B66', borderRadius: 4 },
            { label: 'Actividades 2026', data: m26, backgroundColor: '#009FB9', borderRadius: 4 }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', labels: { font: { size: 11 } } } }, scales: { y: { beginAtZero: true } } }
      });
    }

    const ctxI = document.getElementById('chartDelegIndicadores');
    if (ctxI) {
      if (this.chartIndicadores) this.chartIndicadores.destroy();
      const sortedInd = Object.entries(indCounts).sort((a, b) => b[1] - a[1]);
      this.chartIndicadores = new Chart(ctxI, {
        type: 'bar',
        data: {
          labels: sortedInd.map(x => x[0]),
          datasets: [{ label: 'Actividades', data: sortedInd.map(x => x[1]), backgroundColor: '#E11482', borderRadius: 4 }]
        },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true } } }
      });
    }
  },

  renderTabActual() {
    if (this.tabActual === 'bitacora') this.renderTablaBitacora();
    else if (this.tabActual === 'servicios') this.renderTablaServicios();
    else this.renderTablaComparativo();
  },

  renderTablaBitacora() {
    const tbody = document.getElementById('delTablaBitacoraBody');
    const lblConteo = document.getElementById('delPagConteo');
    const lblPagina = document.getElementById('delPagInfo');
    if (!tbody) return;

    const total = this.filtrados.length;
    const totalPag = Math.max(1, Math.ceil(total / this.porPagina));
    if (this.paginaActual > totalPag) this.paginaActual = totalPag;
    const ini = (this.paginaActual - 1) * this.porPagina;
    const slice = this.filtrados.slice(ini, ini + this.porPagina);

    if (lblConteo) lblConteo.textContent = `Mostrando ${slice.length} de ${total.toLocaleString('es-MX')} actividades`;
    if (lblPagina) lblPagina.textContent = `Página ${this.paginaActual} de ${totalPag}`;

    if (slice.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400">No hay actividades que coincidan con los filtros seleccionados.</td></tr>';
      return;
    }

    tbody.innerHTML = slice.map(r => `
      <tr onclick="DelegacionesCoordApp.abrirDetalleActividad(${r.id})" class="hover:bg-cyan-50/50 transition border-b border-slate-100 cursor-pointer">
        <td class="px-3 py-2.5 whitespace-nowrap">
          <div class="font-bold text-slate-800">${this.escHtml(r.f || (r.mn + ' ' + r.y))}</div>
          <div class="text-[10px] text-slate-400 capitalize">${this.escHtml(r.mn || '')} ${r.y}</div>
        </td>
        <td class="px-3 py-2.5">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-[#0A3B66] whitespace-nowrap">${this.escHtml(r.dl)}</span>
        </td>
        <td class="px-3 py-2.5 whitespace-nowrap">
          <span class="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px] font-bold text-slate-700">${this.escHtml(r.ic || 'IND')}</span>
          <div class="text-[10px] text-slate-500 truncate max-w-[130px]">${this.escHtml(r.ar || 'Desarrollo Social')}</div>
        </td>
        <td class="px-3 py-2.5 max-w-[260px]">
          <div class="font-bold text-slate-800 truncate">${this.escHtml(r.tm || r.ac || r.in || 'Actividad Territorial')}</div>
          <div class="text-[10px] text-slate-500 truncate">${this.escHtml(r.ac || r.in || '')}</div>
        </td>
        <td class="px-3 py-2.5 max-w-[180px] truncate text-slate-700 font-medium">${this.escHtml(r.sd || 'Demarcación Delegacional')}</td>
        <td class="px-3 py-2.5 whitespace-nowrap text-right font-bold text-emerald-700">${(r.tt || 0).toLocaleString('es-MX')}</td>
        <td class="px-3 py-2.5 whitespace-nowrap font-mono text-[10px] text-cyan-700">${this.escHtml(r.cd || 'Registro Excel')}</td>
      </tr>
    `).join('');
  },

  cambiarPagina(delta) {
    const totalPag = Math.max(1, Math.ceil(this.filtrados.length / this.porPagina));
    this.paginaActual = Math.max(1, Math.min(totalPag, this.paginaActual + delta));
    this.renderTablaBitacora();
  },

  renderTablaServicios() {
    const tbody = document.getElementById('delTablaServiciosBody');
    if (!tbody) return;
    const spRows = this.getSpFiltrados(false);
    const byDel = {};
    spRows.forEach(s => {
      if (!byDel[s.d]) {
        byDel[s.d] = { d: s.d, desm: 0, aran: 0, barr: 0, mal: 0, tier: 0, cont: 0, pap: 0, muebl: 0, poda: 0, rieg: 0, ref: 0, agua: 0 };
      }
      const t = byDel[s.d];
      t.desm += s.desm || 0; t.aran += s.aran || 0; t.barr += s.barr || 0;
      t.mal += s.mal || 0; t.tier += s.tier || 0; t.cont += s.cont || 0;
      t.pap += s.pap || 0; t.muebl += s.muebl || 0; t.poda += s.poda || 0;
      t.rieg += s.rieg || 0; t.ref += s.ref || 0; t.agua += s.agua || 0;
    });
    const list = Object.values(byDel).sort((a, b) => (b.desm + b.barr) - (a.desm + a.barr));
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="p-6 text-center text-slate-400">Sin registros operativos de Servicios Públicos para este filtro.</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(r => `
      <tr onclick="DelegacionesCoordApp.setFiltroDelegacion('${this.escHtml(r.d)}')" class="hover:bg-cyan-50/50 transition border-b border-slate-100 cursor-pointer">
        <td class="px-3 py-2 font-bold text-[#0A3B66] whitespace-nowrap">${this.escHtml(r.d)}</td>
        <td class="px-3 py-2 text-right">${Math.round(r.desm).toLocaleString('es-MX')}</td>
        <td class="px-3 py-2 text-right">${Math.round(r.aran).toLocaleString('es-MX')}</td>
        <td class="px-3 py-2 text-right">${Math.round(r.barr).toLocaleString('es-MX')}</td>
        <td class="px-3 py-2 text-right">${Math.round(r.mal).toLocaleString('es-MX')}</td>
        <td class="px-3 py-2 text-right">${r.cont.toLocaleString('es-MX')}</td>
        <td class="px-3 py-2 text-right">${r.muebl.toLocaleString('es-MX')}</td>
        <td class="px-3 py-2 text-right">${r.poda.toLocaleString('es-MX')}</td>
        <td class="px-3 py-2 text-right">${r.ref.toLocaleString('es-MX')}</td>
        <td class="px-3 py-2 text-right">${Math.round(r.agua).toLocaleString('es-MX')}</td>
      </tr>
    `).join('');
  },

  renderTablaComparativo() {
    const tbody = document.getElementById('delTablaComparativoBody');
    if (!tbody) return;
    const agg = {};
    (this.actsBaseParaMapa || []).forEach(a => {
      if (!agg[a.dl]) agg[a.dl] = { dl: a.dl, y25: 0, y26: 0, tot: 0, asist: 0, m2: 0 };
      agg[a.dl].tot++;
      agg[a.dl].asist += (a.tt || 0);
      if (a.y === 2025) agg[a.dl].y25++; else agg[a.dl].y26++;
    });
    this.getSpFiltrados(true).forEach(s => {
      if (!agg[s.d]) agg[s.d] = { dl: s.d, y25: 0, y26: 0, tot: 0, asist: 0, m2: 0 };
      agg[s.d].m2 += (s.desm || 0) + (s.aran || 0) + (s.barr || 0) + (s.pap || 0);
    });
    const list = Object.values(agg).sort((a, b) => b.tot - a.tot);
    tbody.innerHTML = list.map(r => `
      <tr onclick="DelegacionesCoordApp.setFiltroDelegacion('${this.escHtml(r.dl)}'); DelegacionesCoordApp.centrarMapa();" class="hover:bg-cyan-50/50 transition border-b border-slate-100 cursor-pointer">
        <td class="px-3 py-2.5 font-bold text-[#0A3B66]">${this.escHtml(r.dl)} <span class="text-[10px] font-normal text-slate-400">(${this.escHtml(this.DELEG_META_URB_RUR[r.dl] || 'Coord.')})</span></td>
        <td class="px-3 py-2.5 text-right font-semibold">${r.y25.toLocaleString('es-MX')}</td>
        <td class="px-3 py-2.5 text-right font-semibold">${r.y26.toLocaleString('es-MX')}</td>
        <td class="px-3 py-2.5 text-right font-black text-slate-900">${r.tot.toLocaleString('es-MX')}</td>
        <td class="px-3 py-2.5 text-right font-bold text-emerald-700">${r.asist.toLocaleString('es-MX')}</td>
        <td class="px-3 py-2.5 text-right font-semibold text-cyan-800">${Math.round(r.m2).toLocaleString('es-MX')} m²</td>
      </tr>
    `).join('');
  },

  abrirDetalleActividad(id) {
    const r = (window.DELEGACIONES_COORD_ACTIVIDADES || []).find(x => x.id === id);
    if (!r) return;
    const modal = document.getElementById('modalDetalleDelegAct');
    const body = document.getElementById('modalDetalleDelegActBody');
    if (!modal || !body) return;
    body.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#0A3B66] text-white">${this.escHtml(r.dl)}</span>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-cyan-100 text-cyan-900">${this.escHtml(r.f || (r.mn + ' ' + r.y))}</span>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-700">${this.escHtml(r.ic || 'IND')}</span>
        </div>
        <div>
          <h4 class="text-lg font-extrabold text-slate-900">${this.escHtml(r.tm || r.ac || r.in || 'Actividad Institucional')}</h4>
          <p class="text-xs text-slate-500 mt-0.5">${this.escHtml(r.in || '')}</p>
        </div>
        ${r.ds ? `<div class="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 leading-relaxed">${this.escHtml(r.ds)}</div>` : ''}
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200"><span class="text-[10px] font-bold text-slate-400 uppercase block">Sede / Colonia / Comunidad</span><b class="text-slate-800">${this.escHtml(r.sd || 'No especificada')}</b></div>
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200"><span class="text-[10px] font-bold text-slate-400 uppercase block">Organismo / Área</span><b class="text-slate-800">${this.escHtml(r.og || r.ar || 'Desarrollo Social')}</b></div>
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200"><span class="text-[10px] font-bold text-slate-400 uppercase block">Asistentes</span><b class="text-emerald-700">${(r.tt || 0).toLocaleString('es-MX')} personas</b> <span class="text-slate-500">(H: ${r.hm || 0} · M: ${r.mj || 0})</span></div>
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200"><span class="text-[10px] font-bold text-slate-400 uppercase block">Archivo PDF / Registro</span><span class="font-mono font-bold text-cyan-800">${this.escHtml(r.cd || 'Consolidado Excel')}</span></div>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  },

  cerrarDetalleActividad() {
    const modal = document.getElementById('modalDetalleDelegAct');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }
  },

  exportarCSV() {
    const rows = this.filtrados || [];
    if (rows.length === 0) return;
    const hdr = ['ID', 'Anio', 'Mes', 'Fecha', 'Delegacion', 'Indicador', 'Area', 'Actividad', 'Tema', 'Sede', 'Organismo', 'Hombres', 'Mujeres', 'TotalAsistentes', 'CodigoPDF'];
    const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    let csv = '\uFEFF' + hdr.map(esc).join(',') + '\r\n';
    rows.forEach(r => {
      csv += [r.id, r.y, r.mn, r.f, r.dl, r.ic, r.ar, r.ac, r.tm, r.sd, r.og, r.hm, r.mj, r.tt, r.cd].map(esc).join(',') + '\r\n';
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PIMAgs_Delegaciones_Desarrollo_Social_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
};
