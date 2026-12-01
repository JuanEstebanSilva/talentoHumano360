/* ═══════════════════════════════════════════════════════════════════════════
   viaticos.js — Módulo de Viáticos (Talento 360)
   ═══════════════════════════════════════════════════════════════════════════ */

const ViaticosModule = (() => {
  const ESTADOS = ['Todos', 'Radicado', 'Aprobado', 'En Ejecución', 'Legalizado', 'Sin Viático', 'Rechazado', 'Anulado'];
  const DEPENDENCIAS_LIST = [
    'Todas',
    'DESPACHO DEL GOBERNADOR',
    'SECRETARÍA DE HACIENDA',
    'SECRETARÍA DE PLANEACIÓN',
    'SECRETARÍA GENERAL',
    'SECRETARÍA DE INFRAESTRUCTURA',
    'SECRETARÍA DE EDUCACIÓN',
    'SECRETARÍA DE AGRICULTURA',
    'SECRETARÍA DE INTEGRACIÓN SOCIAL',
    'SECRETARÍA DE CULTURA Y PATRIMONIO',
    'SECRETARÍA DE MINAS Y ENERGÍA',
    'SECRETARÍA DE GOBIERNO Y ACCIÓN COMUNAL',
    'SECRETARÍA DE DESARROLLO EMPRESARIAL',
    'SECRETARÍA DE CONTRATACIÓN',
    'SECRETARÍA DE AMBIENTE Y DESARROLLO SOSTENIBLE',
    'SECRETARÍA DE TURISMO',
    'SECRETARÍA TIC Y GOBIERNO ABIERTO',
    'SECRETARÍA DE SALUD'
  ];

  let state = {
    activeView: 'years',
    selectedYear: null,
    activePackage: null,
    packages: [],
    data: [],
    total: 0,
    page: 1,
    totalPages: 1,
    filters: {},
    advancedFilters: {},
    years: []
  };
  let mainContainer = null;
  let currentUploadedFile = null;
  let employeeSearchTimeout = null;
  let aprobadoSearchTimeout = null;

  function getInitials(name) {
    if (!name) return 'VT';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function formatCedulaDots(val) {
    if (!val) return '—';
    const clean = String(val).replace(/\D/g, '');
    if (!clean) return String(val);
    return clean.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function sanitizeText(str) {
    if (!str) return '';
    return String(str).trim();
  }

  async function loadFichaHistorial(id) {
    const el = document.getElementById('ficha-historial-content');
    if (!el) return;
    try {
      const items = await API.getViaticoHistorial(id);
      if (!items || items.length === 0) {
        el.innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-muted);">No hay eventos registrados en el historial de este viático.</div>';
        return;
      }
      el.innerHTML = `
        <div class="viaticos-timeline" style="display:flex; flex-direction:column; gap:12px; padding:6px 0;">
          ${items.map(it => {
            const fecha = it.fecha_actualizacion ? new Date(it.fecha_actualizacion).toLocaleString('es-CO') : '—';
            const badgePrev = it.estado_anterior ? `<span class="badge ${badgeClass(it.estado_anterior)}" style="margin-right:6px;">${escHtml(it.estado_anterior)}</span> → ` : '';
            const badgeNext = `<span class="badge ${badgeClass(it.estado_nuevo)}">${escHtml(it.estado_nuevo)}</span>`;
            return `
              <div style="background:var(--bg-card, #fff); border:1px solid var(--color-border, #e2e8f0); border-radius:8px; padding:12px 14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; flex-wrap:wrap; gap:6px;">
                  <div>${badgePrev}${badgeNext}</div>
                  <div style="font-size:0.8rem; color:var(--text-muted);">🕒 ${escHtml(fecha)}</div>
                </div>
                <div style="font-size:0.9rem; margin-bottom:4px; color:var(--text-primary); font-weight:500;">
                  ${escHtml(it.nota || 'Sin observaciones registradas.')}
                </div>
                <div style="font-size:0.8rem; color:var(--text-muted);">
                  Registrado por: <strong>${escHtml(it.actualizado_por || 'SISTEMA')}</strong>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div style="padding:14px; color:var(--color-danger, #ef4444);">Error al cargar historial: ${escHtml(err.message)}</div>`;
    }
  }

  function switchFichaTab(tabId, viaticoId) {
    const container = document.querySelector('.ficha-wrapper');
    if (!container) return;
    container.querySelectorAll('.ficha-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });
    container.querySelectorAll('.ficha-tab-pane').forEach(pane => {
      pane.classList.toggle('active', pane.id === tabId);
    });
    if (tabId === 'ficha-historial' && viaticoId) {
      loadFichaHistorial(viaticoId);
    }
    const modalBody = document.getElementById('modal-body');
    if (modalBody && modalBody.scrollTop > 100) {
      modalBody.scrollTo({ top: 90, behavior: 'smooth' });
    }
  }

  function copyFichaText(text, btnId) {
    const btn = document.getElementById(btnId);
    if (!navigator.clipboard) {
      App.showToast('Copiado: ' + text, 'info');
      return;
    }
    navigator.clipboard.writeText(text).then(() => {
      if (btn) {
        const orig = btn.innerHTML;
        btn.innerHTML = '✓ ¡Copiado!';
        btn.style.background = 'rgba(34, 197, 94, 0.45)';
        setTimeout(() => {
          btn.innerHTML = orig;
          btn.style.background = '';
        }, 1800);
      }
      App.showToast(`Copiado al portapapeles: ${text}`, 'success');
    }).catch(() => {
      App.showToast('Copiado: ' + text, 'info');
    });
  }

  // ─── Parser Ultra-Robusto de Monedas y Saldos Institucionales ────────────────
  function cleanMoneyNum(val) {
    if (val === null || val === undefined) return null;
    if (typeof val === 'number') return isNaN(val) ? null : val;
    let s = String(val).trim();
    if (!s) return null;
    const isNegative = s.includes('-') || (s.startsWith('(') && s.endsWith(')'));
    s = s.replace(/[\$\sCOPcop\(\)\-]/g, '');
    if (!s) return null;
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
      s = s.replace(/,/g, '');
    } else if (/^\d+,\d+$/.test(s)) {
      s = s.replace(',', '.');
    }
    const num = parseFloat(s);
    if (isNaN(num)) return null;
    return isNegative ? -num : num;
  }

  // ─── Diccionario Geográfico de Colombia (123 Municipios Oficiales DANE Boyacá) ─
  const COLOMBIA_GEO = {
    'Boyacá': [
      'Tunja',
      'Almeida', 'Aquitania', 'Arcabuco', 'Belén', 'Berbeo', 'Betéitiva', 'Boavita', 'Boyacá',
      'Briceño', 'Buenavista', 'Busbanzá', 'Caldas', 'Campohermoso', 'Cerinza', 'Chinavita',
      'Chiquinquirá', 'Chiscas', 'Chita', 'Chitaraque', 'Chivatá', 'Chivor', 'Chíquiza',
      'Ciénega', 'Coper', 'Corrales', 'Covarachía', 'Cubará', 'Cucaita', 'Cuítiva', 'Cómbita',
      'Duitama', 'El Cocuy', 'El Espino', 'Firavitoba', 'Floresta', 'Gachantivá', 'Garagoa',
      'Guacamayas', 'Guateque', 'Guayatá', 'Guicán de la Sierra', 'Gámeza', 'Iza', 'Jenesano',
      'Jericó', 'La Capilla', 'La Uvita', 'La Victoria', 'Labranzagrande', 'Macanal', 'Maripí',
      'Miraflores', 'Mongua', 'Monguí', 'Moniquirá', 'Motavita', 'Muzo', 'Nobsa', 'Nuevo Colón',
      'Oicatá', 'Otanche', 'Pachavita', 'Paipa', 'Pajarito', 'Panqueba', 'Pauna', 'Paya',
      'Paz de Río', 'Pesca', 'Pisba', 'Puerto Boyacá', 'Páez', 'Quípama', 'Ramiriquí', 'Rondón',
      'Ráquira', 'Saboyá', 'Samacá', 'San Eduardo', 'San José de Pare', 'San Luis de Gaceno',
      'San Mateo', 'San Miguel de Sema', 'San Pablo de Borbur', 'Santa María',
      'Santa Rosa de Viterbo', 'Santa Sofía', 'Santana', 'Siachoque', 'Soatá', 'Socha', 'Socotá',
      'Sogamoso', 'Somondoco', 'Sora', 'Soracá', 'Sotaquirá', 'Susacón', 'Sutamarchán',
      'Sutatenza', 'Sáchica', 'Sátivanorte', 'Sátivasur', 'Tasco', 'Tenza', 'Tibaná', 'Tibasosa',
      'Tinjacá', 'Tipacoque', 'Toca', 'Togüí', 'Tota', 'Tununguá', 'Turmequé', 'Tuta',
      'Tutazá', 'Tópaga', 'Ventaquemada', 'Villa de Leyva', 'Viracachá', 'Zetaquira', 'Úmbita',
      'Otro municipio'
    ],
    'Bogotá D.C.': ['Bogotá D.C.'],
    'Cundinamarca': [
      'Bogotá D.C.', 'Soacha', 'Girardot', 'Zipaquirá', 'Facatativá', 'Chía',
      'Fusagasugá', 'Mosquera', 'Madrid', 'Funza', 'Cajicá', 'Ubaté', 'Tocancipá',
      'Sopó', 'Tabio', 'Tenjo', 'Cota', 'Villeta', 'La Mesa', 'Gachancipá', 'Otro municipio'
    ],
    'Antioquia': [
      'Medellín', 'Bello', 'Itagüí', 'Envigado', 'Rionegro', 'Apartadó', 'Turbo',
      'Caucasia', 'Sabaneta', 'La Estrella', 'Caldas', 'Guarne', 'Marinilla', 'Santa Fe de Antioquia', 'Otro municipio'
    ],
    'Santander': [
      'Bucaramanga', 'Floridablanca', 'Girón', 'Piedecuesta', 'Barrancabermeja',
      'San Gil', 'Socorro', 'Barbosa', 'Vélez', 'Málaga', 'Zapatoca', 'Barichara', 'Otro municipio'
    ],
    'Norte de Santander': [
      'Cúcuta', 'Ocaña', 'Pamplona', 'Villa del Rosario', 'Los Patios', 'Tibú', 'Chinácota', 'Otro municipio'
    ],
    'Valle del Cauca': [
      'Cali', 'Buenaventura', 'Palmira', 'Tuluá', 'Cartago', 'Buga', 'Jamundí', 'Yumbo', 'Sevilla', 'Otro municipio'
    ],
    'Atlántico': ['Barranquilla', 'Soledad', 'Malambo', 'Sabanalarga', 'Baranoa', 'Puerto Colombia', 'Otro municipio'],
    'Bolívar': ['Cartagena', 'Magangué', 'El Carmen de Bolívar', 'Turbaco', 'Arjona', 'Mompox', 'Otro municipio'],
    'Caldas': ['Manizales', 'La Dorada', 'Chinchiná', 'Villamaría', 'Riosucio', 'Anserma', 'Salamina', 'Otro municipio'],
    'Risaralda': ['Pereira', 'Dosquebradas', 'Santa Rosa de Cabal', 'La Virginia', 'Belén de Umbría', 'Otro municipio'],
    'Quindío': ['Armenia', 'Calarcá', 'La Tebaida', 'Montenegro', 'Quimbaya', 'Salento', 'Circasia', 'Filandia', 'Otro municipio'],
    'Tolima': ['Ibagué', 'Espinal', 'Melgar', 'Chaparral', 'Líbano', 'Mariquita', 'Honda', 'Flandes', 'Otro municipio'],
    'Huila': ['Neiva', 'Pitalito', 'Garzón', 'La Plata', 'Campoalegre', 'San Agustín', 'Otro municipio'],
    'Meta': ['Villavicencio', 'Acacías', 'Granada', 'Puerto López', 'San Martín', 'Puerto Gaitán', 'Otro municipio'],
    'Casanare': ['Yopal', 'Aguazul', 'Villanueva', 'Tauramena', 'Paz de Ariporo', 'Maní', 'Monterrey', 'Otro municipio'],
    'Arauca': ['Arauca', 'Tame', 'Saravena', 'Arauquita', 'Fortul', 'Otro municipio'],
    'Nariño': ['Pasto', 'Tumaco', 'Ipiales', 'Túquerres', 'La Unión', 'Sandoná', 'Otro municipio'],
    'Cauca': ['Popayán', 'Santander de Quilichao', 'Puerto Tejada', 'Patía', 'Piendamó', 'Guapi', 'Otro municipio'],
    'Cesar': ['Valledupar', 'Aguachica', 'Agustín Codazzi', 'Bosconia', 'Curumaní', 'Otro municipio'],
    'Córdoba': ['Montería', 'Lorica', 'Cereté', 'Sahagún', 'Montelíbano', 'Tierralta', 'Otro municipio'],
    'Magdalena': ['Santa Marta', 'Ciénaga', 'Fundación', 'Plato', 'El Banco', 'Aracataca', 'Otro municipio'],
    'La Guajira': ['Riohacha', 'Maicao', 'Uribia', 'Manaure', 'San Juan del Cesar', 'Fonseca', 'Otro municipio'],
    'Sucre': ['Sincelejo', 'Corozal', 'San Marcos', 'Tolú', 'Sampués', 'Coveñas', 'Otro municipio'],
    'Chocó': ['Quibdó', 'Istmina', 'Tadó', 'Condoto', 'Bahía Solano', 'Acandí', 'Otro municipio'],
    'Caquetá': ['Florencia', 'San Vicente del Caguán', 'Cartagena del Chairá', 'Puerto Rico', 'Belén de los Andaquíes', 'Otro municipio'],
    'Putumayo': ['Mocoa', 'Puerto Asís', 'Orito', 'Valle del Guamuez', 'Villagarzón', 'Sibundoy', 'Otro municipio'],
    'Amazonas': ['Leticia', 'Puerto Nariño', 'Otro municipio'],
    'Guainía': ['Inírida', 'Otro municipio'],
    'Guaviare': ['San José del Guaviare', 'Calamar', 'El Retorno', 'Miraflores', 'Otro municipio'],
    'Vaupés': ['Mitú', 'Carurú', 'Taraira', 'Otro municipio'],
    'Vichada': ['Puerto Carreño', 'La Primavera', 'Santa Rosalía', 'Cumaribo', 'Otro municipio'],
    'San Andrés y Providencia': ['San Andrés', 'Providencia']
  };

  const PAISES_INTERNACIONAL = [
    'Afganistán', 'Albania', 'Alemania', 'Andorra', 'Angola', 'Antigua y Barbuda',
    'Arabia Saudita', 'Argelia', 'Argentina', 'Armenia', 'Australia', 'Austria', 'Azerbaiyán',
    'Bahamas', 'Bangladés', 'Barbados', 'Baréin', 'Bélgica', 'Belice', 'Benín',
    'Bielorrusia', 'Birmania (Myanmar)', 'Bolivia', 'Bosnia y Herzegovina', 'Botsuana',
    'Brasil', 'Brunéi', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Bután',
    'Cabo Verde', 'Camboya', 'Camerún', 'Canadá', 'Catar', 'Chad', 'Chile', 'China',
    'Chipre', 'Ciudad del Vaticano', 'Comoras', 'Corea del Norte', 'Corea del Sur',
    'Costa de Marfil', 'Costa Rica', 'Croacia', 'Cuba',
    'Dinamarca', 'Dominica', 'Ecuador', 'Egipto', 'El Salvador', 'Emiratos Árabes Unidos',
    'Eritrea', 'Eslovaquia', 'Eslovenia', 'España', 'Estados Unidos', 'Estonia', 'Esuatini', 'Etiopía',
    'Filipinas', 'Finlandia', 'Fiyi', 'Francia',
    'Gabón', 'Gambia', 'Georgia', 'Ghana', 'Granada', 'Grecia', 'Guatemala', 'Guinea',
    'Guinea Ecuatorial', 'Guinea-Bisáu', 'Guyana',
    'Haití', 'Honduras', 'Hungría',
    'India', 'Indonesia', 'Irak', 'Irán', 'Irlanda', 'Islandia', 'Islas Marshall',
    'Islas Salomón', 'Israel', 'Italia',
    'Jamaica', 'Japón', 'Jordania',
    'Kazajistán', 'Kenia', 'Kirguistán', 'Kiribati', 'Kuwait',
    'Laos', 'Lesoto', 'Letonia', 'Líbano', 'Liberia', 'Libia', 'Liechtenstein', 'Lituania', 'Luxemburgo',
    'Macedonia del Norte', 'Madagascar', 'Malasia', 'Malaui', 'Maldivas', 'Malí', 'Malta',
    'Marruecos', 'Mauricio', 'Mauritania', 'México', 'Micronesia', 'Moldavia', 'Mónaco',
    'Mongolia', 'Montenegro', 'Mozambique',
    'Namibia', 'Nauru', 'Nepal', 'Nicaragua', 'Níger', 'Nigeria', 'Noruega', 'Nueva Zelanda',
    'Omán',
    'Países Bajos', 'Pakistán', 'Palaos', 'Palestina', 'Panamá', 'Papúa Nueva Guinea',
    'Paraguay', 'Perú', 'Polonia', 'Portugal',
    'Reino Unido', 'República Centroafricana', 'República Checa', 'República del Congo',
    'República Democrática del Congo', 'República Dominicana', 'Ruanda', 'Rumanía', 'Rusia',
    'Samoa', 'San Cristóbal y Nieves', 'San Marino', 'San Vicente y las Granadinas',
    'Santa Lucía', 'Santo Tomé y Príncipe', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leona',
    'Singapur', 'Siria', 'Somalia', 'Sri Lanka', 'Sudáfrica', 'Sudán', 'Sudán del Sur',
    'Suecia', 'Suiza', 'Surinam',
    'Tailandia', 'Taiwán', 'Tanzania', 'Tayikistán', 'Timor Oriental', 'Togo', 'Tonga',
    'Trinidad y Tobago', 'Túnez', 'Turkmenistán', 'Turquía', 'Tuvalu',
    'Ucrania', 'Uganda', 'Uruguay', 'Uzbekistán',
    'Vanuatu', 'Venezuela', 'Vietnam',
    'Yemen', 'Yibuti',
    'Zambia', 'Zimbabue',
    'Otro País'
  ];

  const COLOMBIA_FLAG_SVG = `
    <span class="dest-flag-co" aria-hidden="true">
      <svg viewBox="0 0 24 16" width="24" height="16" xmlns="http://www.w3.org/2000/svg">
        <rect width="24" height="8" y="0" fill="#FCD116"/>
        <rect width="24" height="4" y="8" fill="#003893"/>
        <rect width="24" height="4" y="12" fill="#CE1126"/>
      </svg>
    </span>`;

  /** Formatea un monto numérico como "$8.000" para campos de entrada editables. */
  function formatCOPInput(val, allowNegative = false) {
    if (val === null || val === undefined || val === '') return '';
    const num = typeof val === 'number' ? val : cleanMoneyNum(val);
    if (num === null || isNaN(num)) return '';
    const rounded = Math.round(num);
    if (rounded < 0 && allowNegative) {
      return '-$' + Math.abs(rounded).toLocaleString('es-CO');
    }
    return '$' + Math.abs(rounded).toLocaleString('es-CO');
  }

  /** Formatea en vivo un input monetario manteniendo el signo "$" y puntos de miles. */
  function onCurrencyInput(el, options = {}) {
    if (!el) return;
    const allowNegative = Boolean(options.allowNegative);
    const raw = String(el.value || '');
    const selStart = el.selectionStart != null ? el.selectionStart : raw.length;
    const digitsBeforeCursor = raw.slice(0, selStart).replace(/\D/g, '').length;

    const isNeg = allowNegative && raw.trim().startsWith('-');
    const digitsOnly = raw.replace(/\D/g, '');

    if (!digitsOnly) {
      el.value = isNeg ? '-$' : '';
      if (typeof options.onChange === 'function') options.onChange(el);
      return;
    }

    const num = parseInt(digitsOnly, 10);
    const formattedDigits = Number.isFinite(num) ? num.toLocaleString('es-CO') : digitsOnly;
    const nextVal = (isNeg ? '-$' : '$') + formattedDigits;

    if (el.value !== nextVal) {
      el.value = nextVal;
      let newPos = nextVal.length;
      if (digitsBeforeCursor === 0) {
        newPos = isNeg ? 2 : 1;
      } else {
        let seen = 0;
        for (let i = 0; i < nextVal.length; i++) {
          if (/\d/.test(nextVal[i])) {
            seen++;
            if (seen === digitsBeforeCursor) {
              newPos = i + 1;
              break;
            }
          }
        }
      }
      try { el.setSelectionRange(newPos, newPos); } catch (_) {}
    }

    if (typeof options.onChange === 'function') options.onChange(el);
  }

  /** Renderiza la tarjeta estética de hojas/dependencias detectadas en un Excel. */
  function renderExcelSheetsPreviewHtml(sheetsInfo = []) {
    if (!sheetsInfo || !sheetsInfo.length) return '';
    const totalRows = sheetsInfo.reduce((acc, s) => acc + (s.rows || 0), 0);
    return `
      <div class="vit-sheets-summary-card">
        <div class="vit-sheets-summary-head">
          <span class="vit-sheets-summary-title">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
            <span>${sheetsInfo.length} Dependencias / Hojas detectadas</span>
          </span>
          <span class="vit-sheets-summary-badge">${totalRows.toLocaleString('es-CO')} filas aprox.</span>
        </div>
        <div class="vit-sheets-pills-grid">
          ${sheetsInfo.map(s => `
            <span class="vit-sheet-pill" title="${escHtml(s.name)}: ${(s.rows || 0).toLocaleString('es-CO')} filas">
              <span>${escHtml(s.name)}</span>
              <span class="vit-sheet-pill-count">${(s.rows || 0).toLocaleString('es-CO')}</span>
            </span>
          `).join('')}
        </div>
      </div>
    `;
  }

  /** Construye el resumen detallado de carga masiva (estilo unificado con Horarios / Servidores Públicos). */
  function buildBulkImportSummaryHtml({ fileName, resumen = {}, hojasProcesadas = [], errores = [], advertencias = [], pkgName = '', pkgYear = '' }) {
    const totalFilas = resumen.totalFilas ?? resumen.insertados ?? 0;
    const insertados = resumen.insertados ?? 0;
    const actualizados = resumen.actualizados ?? 0;
    const duplicados = resumen.duplicadosOmitidos ?? 0;
    const omitidos = resumen.omitidos ?? 0;
    const totalValor = resumen.totalValor ?? 0;
    const numHojas = resumen.hojasProcesadas || (Array.isArray(hojasProcesadas) ? hojasProcesadas.length : 0);

    return `
      <div class="excel-success-banner">
        <div class="excel-success-icon-badge">✅</div>
        <h3 class="excel-success-title">¡Carga Masiva Aceptada y Procesada con Éxito!</h3>
        <p class="excel-success-desc">
          El archivo <strong>${escHtml(fileName || 'Excel institucional')}</strong> fue procesado e integrado correctamente
          ${pkgName ? `en la carpeta <strong>${escHtml(pkgName)}</strong>${pkgYear ? ` (${escHtml(String(pkgYear))})` : ''}` : 'en el sistema'}.
        </p>
      </div>

      <div class="excel-summary-box">
        <div class="excel-summary-topbar">
          <span class="excel-summary-heading">
            <span>📊</span> Resumen de Operaciones Realizadas
          </span>
          <span class="badge badge--info excel-sheets-badge">
            ${numHojas} Hoja(s) / Dependencia(s)
          </span>
        </div>

        <div class="excel-kpi-grid">
          <div class="excel-kpi-tile excel-kpi-tile--total">
            <span class="excel-kpi-label">Filas Leídas</span>
            <span class="excel-kpi-value">${Number(totalFilas).toLocaleString('es-CO')}</span>
          </div>
          <div class="excel-kpi-tile excel-kpi-tile--inserted">
            <span class="excel-kpi-label">Nuevos Viáticos</span>
            <span class="excel-kpi-value">${Number(insertados).toLocaleString('es-CO')}</span>
          </div>
          <div class="excel-kpi-tile excel-kpi-tile--updated">
            <span class="excel-kpi-label">Actualizados</span>
            <span class="excel-kpi-value">${Number(actualizados).toLocaleString('es-CO')}</span>
          </div>
          <div class="excel-kpi-tile excel-kpi-tile--provisional">
            <span class="excel-kpi-label">Duplicados Omitidos</span>
            <span class="excel-kpi-value">${Number(duplicados + omitidos).toLocaleString('es-CO')}</span>
          </div>
          <div class="excel-kpi-tile excel-kpi-tile--vacant">
            <span class="excel-kpi-label">Valor Total COP</span>
            <span class="excel-kpi-value" style="font-size: 13px;">${formatCOP(totalValor)}</span>
          </div>
        </div>

        <div style="margin-top: 14px; padding: 10px 14px; background: rgba(16,185,129,0.08); border-left: 4px solid var(--color-green-accent); border-radius: 6px; font-size: 12.5px; color: var(--color-text-primary); line-height: 1.5;">
          <strong style="color: var(--color-green-dark);">✓ Detalle de la operación:</strong>
          Se incorporaron <strong>${Number(insertados).toLocaleString('es-CO')}</strong> comisiones nuevas, se actualizaron <strong>${Number(actualizados).toLocaleString('es-CO')}</strong> registros existentes${duplicados > 0 ? ` y se omitieron <strong>${Number(duplicados).toLocaleString('es-CO')}</strong> duplicados para conservar la integridad contable` : ''}.
        </div>

        ${(errores.length > 0 || advertencias.length > 0) ? `
          <div class="excel-error-log-card" style="margin-top:14px;">
            <strong class="excel-error-log-title">Observaciones / Novedades (${errores.length + advertencias.length}):</strong>
            <ul class="excel-error-log-list">
              ${[...advertencias, ...errores].slice(0, 25).map(e => `<li>${escHtml(typeof e === 'string' ? e : e.error || JSON.stringify(e))}</li>`).join('')}
            </ul>
          </div>
        ` : ''}
      </div>
    `;
  }

  function isSinViaticoText(str) {
    if (!str) return false;
    const s = String(str).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return /sin\s*viatico/i.test(s);
  }

  function badgeClass(estado) {
    const e = (estado || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (e.includes('sin viatic')) return 'badge--sin-viatico';
    if (e.includes('aprobad'))   return 'badge--aprobada';
    if (e.includes('legaliz') || e.includes('finaliz')) return 'badge--finalizada';
    if (e.includes('ejecuci') || e.includes('revis'))   return 'badge--revision';
    if (e.includes('rechazad') || e.includes('anulad')) return 'badge--rechazada';
    if (e.includes('radicad'))   return 'badge--pendiente';
    return 'badge--pendiente';
  }

  function formatCOP(n) {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(n || 0);
  }

  function getProgressColor(pct) {
    if (pct < 35) return '#dc2626';
    if (pct < 75) return '#A5451B';
    if (pct < 95) return '#628001';
    return '#28871B';
  }

  function toIsoDate(dStr) {
    if (!dStr) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return dStr;
    const parts = dStr.split('/');
    if (parts.length === 3) {
      const [d, m, y] = parts;
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    return dStr;
  }

  function renderSkeletonRows(count) {
    const numRows = count || ((typeof Settings !== 'undefined' && Settings.getTablePageSize) 
      ? Settings.getTablePageSize(10) 
      : (state.limit || 10));
    return Array.from({ length: numRows }).map((_, i) => `
      <tr class="skeleton-row" aria-hidden="true" style="animation-delay: ${i * 0.05}s">
        <td class="td-radicado"><div class="skeleton skeleton-line" style="width: 85px; height: 16px; border-radius: 4px;"></div></td>
        <td>
          <div class="skeleton-user-cell">
            <div class="skeleton skeleton-avatar" aria-hidden="true"></div>
            <div class="skeleton-text-group">
              <div class="skeleton skeleton-line skeleton-line--title" style="width: ${i % 2 === 0 ? '80%' : '65%'}; height: 14px;"></div>
              <div class="skeleton skeleton-line" style="width: 45%; height: 11px;"></div>
            </div>
          </div>
        </td>
        <td><div class="skeleton skeleton-line" style="width: ${i % 3 === 0 ? '85%' : '70%'}; height: 13px;"></div></td>
        <td><div class="skeleton skeleton-line" style="width: 90px; height: 13px;"></div></td>
        <td><div class="skeleton skeleton-line" style="width: 75px; height: 13px;"></div></td>
        <td style="text-align:center;"><div class="skeleton skeleton-line" style="width: 35px; height: 13px; margin: 0 auto;"></div></td>
        <td class="td-currency" style="text-align:right;"><div class="skeleton skeleton-line" style="width: 80px; height: 14px; margin-left:auto;"></div></td>
        <td style="text-align:center;"><div class="skeleton skeleton-badge" style="width: 88px; height: 24px; margin: 0 auto;"></div></td>
        <td class="td-actions" style="text-align:center;">
          <div class="skeleton-actions-wrap" style="justify-content:center; gap:6px;">
            <div class="skeleton skeleton-btn" style="border-radius:8px;"></div>
            <div class="skeleton skeleton-btn" style="border-radius:8px;"></div>
            ${Auth.canEdit('viaticos') ? '<div class="skeleton skeleton-btn" style="border-radius:8px;"></div>' : ''}
          </div>
        </td>
      </tr>
    `).join('');
  }

  function renderStatsSkeletons(count = 5) {
    return Array.from({ length: count }).map(() => `
      <div class="stat-card db-glass-card" role="progressbar" aria-busy="true" aria-label="Cargando estadísticas...">
        <div class="stat-icon skeleton" style="width: 36px; height: 36px; border-radius: 8px;" aria-hidden="true"></div>
        <div class="stat-info" style="display: flex; flex-direction: column; gap: 6px;">
          <span class="skeleton" style="width: 70px; height: 24px; border-radius: 4px; display: block;" aria-hidden="true"></span>
          <span class="skeleton" style="width: 95px; height: 12px; border-radius: 4px; display: block;" aria-hidden="true"></span>
        </div>
      </div>
    `).join('');
  }

  function renderSkeletonTable() {
    const tbody = document.getElementById('vit-tbody');
    if (!tbody) return;
    tbody.setAttribute('aria-busy', 'true');
    tbody.setAttribute('role', 'progressbar');
    tbody.setAttribute('aria-label', 'Cargando listado de viáticos...');
    tbody.setAttribute('aria-valuemin', '0');
    tbody.setAttribute('aria-valuemax', '100');
    tbody.setAttribute('aria-valuetext', 'Cargando datos del servidor...');
    const countEl = document.getElementById('vit-count');
    if (countEl) {
      countEl.innerHTML = `<span class="skeleton" style="width:110px;height:14px;border-radius:4px;display:inline-block;" aria-hidden="true"></span>`;
    }
    tbody.innerHTML = renderSkeletonRows();
  }

  function renderDetailModalSkeleton() {
    return `
      <div class="skeleton-detail-wrapper" role="progressbar" aria-busy="true" aria-label="Cargando detalles de viático...">
        <div class="skeleton-detail-header">
          <div class="skeleton skeleton-avatar--lg" aria-hidden="true"></div>
          <div style="flex:1; display:flex; flex-direction:column; gap:6px;">
            <div class="skeleton skeleton-line skeleton-line--title" style="width:55%; height:18px;"></div>
            <div class="skeleton skeleton-line" style="width:35%; height:12px;"></div>
          </div>
          <div class="skeleton skeleton-badge" style="width:90px; height:26px;"></div>
        </div>
        <div class="skeleton-detail-section">
          <div class="skeleton skeleton-line skeleton-line--title" style="width:30%; height:15px; margin-bottom:10px;"></div>
          <div class="skeleton-detail-grid">
            <div class="skeleton-detail-item"><div class="skeleton skeleton-line" style="width:40%;height:10px;"></div><div class="skeleton skeleton-line" style="width:80%;height:14px;"></div></div>
            <div class="skeleton-detail-item"><div class="skeleton skeleton-line" style="width:45%;height:10px;"></div><div class="skeleton skeleton-line" style="width:75%;height:14px;"></div></div>
            <div class="skeleton-detail-item"><div class="skeleton skeleton-line" style="width:35%;height:10px;"></div><div class="skeleton skeleton-line" style="width:65%;height:14px;"></div></div>
            <div class="skeleton-detail-item"><div class="skeleton skeleton-line" style="width:50%;height:10px;"></div><div class="skeleton skeleton-line" style="width:70%;height:14px;"></div></div>
          </div>
        </div>
      </div>`;
  }

  
  function getActiveFiltersCount() {
    return Object.values(state.advancedFilters || {}).filter(v => v !== null && v !== undefined && String(v).trim() !== '').length;
  }

  function updateAdvFilterBadge() {
    const badge = document.getElementById('vit-adv-filter-count');
    const btn = document.getElementById('vit-btn-adv-filter');
    const count = getActiveFiltersCount();
    if (badge) {
      if (count > 0) {
        badge.textContent = count;
        badge.style.display = 'inline-flex';
      } else {
        badge.style.display = 'none';
      }
    }
    if (btn) {
      btn.classList.toggle('btn-filter-active', count > 0);
    }
  }

  function getDestinationOptionsHtml(tipoDestino, selectedValue) {
    const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const selNorm = norm(selectedValue);

    const frequentBoyaca = [
      'TUNJA', 'SOGAMOSO', 'PAIPA', 'DUITAMA', 'AQUITANIA', 'PUERTO BOYACÁ', 
      'SOCHA', 'MIRAFLORES', 'SOATÁ', 'VILLA DE LEYVA', 'PESCA', 'MONIQUIRÁ', 
      'MARIPÍ', 'FIRAVITOBA', 'SOCOTÁ', 'CUBARÁ', 'OTANCHE', 'PAJARITO', 
      'GARAGOA', 'TOGÜÍ', 'SABOYÁ', 'SANTA ROSA DE VITERBO', 'CHIQUINQUIRÁ'
    ];

    const frequentNacional = [
      'BOGOTÁ', 'MEDELLÍN', 'CALI', 'BARRANQUILLA', 'CARTAGENA', 'BUCARAMANGA', 
      'CÚCUTA', 'PEREIRA', 'MANIZALES', 'IBAGUÉ', 'NEIVA', 'VILLAVICENCIO', 
      'SANTA MARTA', 'VALLEDUPAR', 'MONTERÍA', 'PASTO', 'POPAYÁN', 'ARMENIA', 
      'SINCELEJO', 'RIOHACHA', 'YOPAL', 'FLORENCIA'
    ];

    const boyacaMunis = (COLOMBIA_GEO['Boyacá'] || []).filter(m => m !== 'Otro municipio').sort((a,b) => a.localeCompare(b, 'es'));
    
    const nationalCities = [];
    Object.keys(COLOMBIA_GEO).forEach(dep => {
      if (dep === 'Boyacá') return;
      (COLOMBIA_GEO[dep] || []).forEach(city => {
        if (city !== 'Otro municipio' && !nationalCities.includes(city)) {
          nationalCities.push(city);
        }
      });
    });
    nationalCities.sort((a,b) => a.localeCompare(b, 'es'));

    let html = `<option value="">TODOS LOS DESTINOS</option>`;

    const isBoyaca = tipoDestino === 'Departamental';
    const isNac = tipoDestino === 'Nacional';
    const isInter = tipoDestino === 'Internacional';

    let hasMatched = false;

    if (!isInter) {
      if (!isBoyaca) {
        html += `<optgroup label="★ Destinos Más Frecuentes (Nacionales y Capitales)">`;
        frequentNacional.forEach(d => {
          const isSel = selNorm === norm(d) || (selNorm === 'bogota' && norm(d) === 'bogota');
          if (isSel) hasMatched = true;
          html += `<option value="${escHtml(d)}" ${isSel ? 'selected' : ''}>${escHtml(d)}</option>`;
        });
        html += `</optgroup>`;
      }

      if (!isNac) {
        html += `<optgroup label="★ Destinos Más Frecuentes de Boyacá">`;
        frequentBoyaca.forEach(d => {
          const isSel = selNorm === norm(d);
          if (isSel) hasMatched = true;
          html += `<option value="${escHtml(d)}" ${isSel ? 'selected' : ''}>${escHtml(d)}</option>`;
        });
        html += `</optgroup>`;
      }

      if (!isNac) {
        html += `<optgroup label="Municipios de Boyacá (DIVIPOLA)">`;
        boyacaMunis.forEach(m => {
          const isSel = selNorm === norm(m);
          if (isSel) hasMatched = true;
          html += `<option value="${escHtml(m)}" ${isSel ? 'selected' : ''}>${escHtml(m)}</option>`;
        });
        html += `</optgroup>`;
      }

      if (!isBoyaca) {
        html += `<optgroup label="Ciudades y Capitales de Colombia (DIVIPOLA)">`;
        nationalCities.forEach(c => {
          const isSel = selNorm === norm(c);
          if (isSel) hasMatched = true;
          html += `<option value="${escHtml(c)}" ${isSel ? 'selected' : ''}>${escHtml(c)}</option>`;
        });
        html += `</optgroup>`;
      }
    }

    if (!isBoyaca && !isNac) {
      html += `<optgroup label="Destinos Internacionales">`;
      (PAISES_INTERNACIONAL || []).filter(p => p !== 'Otro País').forEach(p => {
        const isSel = selNorm === norm(p);
        if (isSel) hasMatched = true;
        html += `<option value="${escHtml(p)}" ${isSel ? 'selected' : ''}>${escHtml(p)}</option>`;
      });
      html += `</optgroup>`;
    }

    const isCustomSelected = !!selectedValue && !hasMatched;
    html += `<option value="__custom__" ${isCustomSelected ? 'selected' : ''}>-- Escribir otro destino manualmente... --</option>`;

    return html;
  }

  function openAdvancedFiltersModal() {
    const current = state.advancedFilters || {};
    const html = `
      <div class="adv-filter-modal-body">
        <!-- Tarjeta 1: Criterio de Ordenamiento (Primero por solicitud de usuario) -->
        <div class="adv-filter-card">
          <div class="adv-filter-card-header">
            <span class="adv-filter-emoji">📊</span>
            <span>Criterio de Ordenamiento</span>
          </div>
          <div class="adv-filter-grid">
            <div class="adv-filter-field" style="grid-column: 1 / -1;">
              <label>Ordenar resultados por</label>
              <select id="vit-filter-sort-by" class="filter-select">
                <option value="" ${!current.sortBy ? 'selected' : ''}>Predeterminado (Últimos registrados)</option>
                <option value="fecha_desc" ${current.sortBy === 'fecha_desc' ? 'selected' : ''}>Fecha de Salida (Más recientes primero)</option>
                <option value="fecha_asc" ${current.sortBy === 'fecha_asc' ? 'selected' : ''}>Fecha de Salida (Más antiguas primero)</option>
                <option value="valor_desc" ${current.sortBy === 'valor_desc' ? 'selected' : ''}>Valor Liquidado (Mayor a menor)</option>
                <option value="valor_asc" ${current.sortBy === 'valor_asc' ? 'selected' : ''}>Valor Liquidado (Menor a mayor)</option>
                <option value="radicado_desc" ${current.sortBy === 'radicado_desc' ? 'selected' : ''}>Radicado (Descendente)</option>
                <option value="radicado_asc" ${current.sortBy === 'radicado_asc' ? 'selected' : ''}>Radicado (Ascendente)</option>
                <option value="persona_asc" ${current.sortBy === 'persona_asc' ? 'selected' : ''}>Servidor Público (A - Z)</option>
                <option value="persona_desc" ${current.sortBy === 'persona_desc' ? 'selected' : ''}>Servidor Público (Z - A)</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Tarjeta 2: Fechas de Comisión y Desplazamiento -->
        <div class="adv-filter-card">
          <div class="adv-filter-card-header">
            <span class="adv-filter-emoji">📅</span>
            <span>Fechas de Comisión y Desplazamiento</span>
          </div>
          <div class="adv-filter-grid">
            <div class="adv-filter-field">
              <label>Fecha Salida Desde</label>
              <input type="text" id="vit-filter-salida-desde" class="filter-datepicker" placeholder="AAAA-MM-DD" value="${escHtml(current.fechaSalidaDesde || '')}">
            </div>
            <div class="adv-filter-field">
              <label>Fecha Salida Hasta</label>
              <input type="text" id="vit-filter-salida-hasta" class="filter-datepicker" placeholder="AAAA-MM-DD" value="${escHtml(current.fechaSalidaHasta || '')}">
            </div>
            <div class="adv-filter-field">
              <label>Fecha Regreso Desde</label>
              <input type="text" id="vit-filter-regreso-desde" class="filter-datepicker" placeholder="AAAA-MM-DD" value="${escHtml(current.fechaRegresoDesde || '')}">
            </div>
            <div class="adv-filter-field">
              <label>Fecha Regreso Hasta</label>
              <input type="text" id="vit-filter-regreso-hasta" class="filter-datepicker" placeholder="AAAA-MM-DD" value="${escHtml(current.fechaRegresoHasta || '')}">
            </div>
          </div>
        </div>

        <!-- Tarjeta 3: Destino y Parámetros de Comisión (Imagen 12) -->
        <div class="adv-filter-card">
          <div class="adv-filter-card-header">
            <span class="adv-filter-emoji">📍</span>
            <span>Destino y Acto Administrativo</span>
          </div>
          <div class="adv-filter-grid">
            <div class="adv-filter-field">
              <label>Tipo de Destino</label>
              <select id="vit-filter-tipo-destino" class="filter-select">
                <option value="">TODOS</option>
                <option value="Nacional" ${current.tipoDestino === 'Nacional' ? 'selected' : ''}>Nacional</option>
                <option value="Departamental" ${current.tipoDestino === 'Departamental' ? 'selected' : ''}>Departamental (Boyacá)</option>
                <option value="Internacional" ${current.tipoDestino === 'Internacional' ? 'selected' : ''}>Internacional</option>
              </select>
            </div>

            <!-- Solo Nacional / Departamental: Departamentos y luego Ciudades -->
            <div class="adv-filter-field" id="vit-filter-depto-wrap" style="display:${['Nacional', 'Departamental'].includes(current.tipoDestino) ? 'block' : 'none'};">
              <label>Departamento</label>
              <select id="vit-filter-depto-dest" class="filter-select">
                <option value="">TODOS LOS DEPARTAMENTOS</option>
                ${Object.keys(COLOMBIA_GEO).sort((a, b) => {
                  const aB = /boyac[aá]/i.test(a);
                  const bB = /boyac[aá]/i.test(b);
                  if (aB && !bB) return -1;
                  if (!aB && bB) return 1;
                  return a.localeCompare(b, 'es');
                }).map(d => `<option value="${escHtml(d)}" ${current.deptoDestino === d ? 'selected' : ''}>${escHtml(d)}</option>`).join('')}
              </select>
            </div>

            <div class="adv-filter-field" id="vit-filter-ciudad-wrap" style="display:${['Nacional', 'Departamental'].includes(current.tipoDestino) ? 'block' : 'none'};">
              <label>Ciudad / Municipio</label>
              <select id="vit-filter-ciudad-dest" class="filter-select">
                <!-- Poblado dinámicamente según el departamento -->
              </select>
            </div>

            <!-- Solo Internacional: únicamente desplegable con País -->
            <div class="adv-filter-field" id="vit-filter-pais-wrap" style="display:${current.tipoDestino === 'Internacional' ? 'block' : 'none'};">
              <label>País de Destino</label>
              <select id="vit-filter-pais-dest" class="filter-select">
                <option value="">TODOS LOS PAÍSES</option>
                ${PAISES_INTERNACIONAL.filter(p => p !== 'Otro País').map(p => `<option value="${escHtml(p)}" ${current.destino === p ? 'selected' : ''}>${escHtml(p)}</option>`).join('')}
              </select>
            </div>

            <!-- Modo TODOS: selector general -->
            <div class="adv-filter-field" id="vit-filter-general-dest-wrap" style="display:${!current.tipoDestino ? 'block' : 'none'};">
              <label>Municipio / Destino</label>
              <select id="vit-filter-destino" class="filter-select">
                ${getDestinationOptionsHtml('', current.destino || '')}
              </select>
              <div id="vit-filter-destino-custom-wrap" style="display:none; margin-top:8px;">
                <input type="text" id="vit-filter-destino-custom" placeholder="Escriba el nombre del municipio o destino..." value="${escHtml(current.destino || '')}">
              </div>
            </div>

            <div class="adv-filter-field">
              <label>Número de Resolución</label>
              <input type="text" id="vit-filter-resolucion" placeholder="Ej: 0045, Res-2026..." value="${escHtml(current.numeroResolucion || '')}">
            </div>
          </div>
        </div>

        <!-- Tarjeta 4: Valores Liquidados y Duración -->
        <div class="adv-filter-card">
          <div class="adv-filter-card-header">
            <span class="adv-filter-emoji">💰</span>
            <span>Montos Liquidados y Duración</span>
          </div>
          <div class="adv-filter-grid">
            <div class="adv-filter-field">
              <label>Valor Total Mínimo ($ COP)</label>
              <input type="text" inputmode="numeric" id="vit-filter-valor-min" placeholder="Ej: $100.000" value="${escHtml(current.valorMin ? formatCOPInput(current.valorMin) : '')}" oninput="ViaticosModule.onCurrencyInput(this)">
            </div>
            <div class="adv-filter-field">
              <label>Valor Total Máximo ($ COP)</label>
              <input type="text" inputmode="numeric" id="vit-filter-valor-max" placeholder="Ej: $2.000.000" value="${escHtml(current.valorMax ? formatCOPInput(current.valorMax) : '')}" oninput="ViaticosModule.onCurrencyInput(this)">
            </div>
            <div class="adv-filter-field">
              <label>Días Mínimos</label>
              <input type="number" id="vit-filter-dias-min" placeholder="Ej: 1" value="${escHtml(current.diasMin || '')}">
            </div>
            <div class="adv-filter-field">
              <label>Días Máximos</label>
              <input type="number" id="vit-filter-dias-max" placeholder="Ej: 15" value="${escHtml(current.diasMax || '')}">
            </div>
          </div>
        </div>
      </div>
    `;

    App.openModal('Filtros Avanzados para Viáticos', html, [
      {
        text: 'Limpiar Filtros',
        cls: 'btn-secondary',
        id: 'btn-clear-adv-filters',
        action: () => {
          state.advancedFilters = {};
          updateAdvFilterBadge();
          App.closeModal();
          state.page = 1;
          load();
          App.showToast('Filtros avanzados restablecidos', 'info');
        }
      },
      {
        text: 'Aplicar Filtros',
        cls: 'btn-purple',
        id: 'btn-apply-adv-filters',
        action: () => {
          const newFilters = {};
          const fSalidaDesde = document.getElementById('vit-filter-salida-desde')?.value.trim();
          const fSalidaHasta = document.getElementById('vit-filter-salida-hasta')?.value.trim();
          const fRegresoDesde = document.getElementById('vit-filter-regreso-desde')?.value.trim();
          const fRegresoHasta = document.getElementById('vit-filter-regreso-hasta')?.value.trim();
          const tipoDestino = document.getElementById('vit-filter-tipo-destino')?.value || '';

          let deptoDestino = '';
          let destino = '';
          if (tipoDestino === 'Internacional') {
            destino = document.getElementById('vit-filter-pais-dest')?.value.trim() || '';
          } else if (tipoDestino === 'Nacional' || tipoDestino === 'Departamental') {
            deptoDestino = document.getElementById('vit-filter-depto-dest')?.value.trim() || '';
            destino = document.getElementById('vit-filter-ciudad-dest')?.value.trim() || '';
          } else {
            const destSelect = document.getElementById('vit-filter-destino');
            destino = destSelect ? destSelect.value.trim() : '';
            if (destino === '__custom__') {
              destino = document.getElementById('vit-filter-destino-custom')?.value.trim() || '';
            }
          }

          const numeroResolucion = document.getElementById('vit-filter-resolucion')?.value.trim();
          const valorMinRaw = cleanMoneyNum(document.getElementById('vit-filter-valor-min')?.value);
          const valorMaxRaw = cleanMoneyNum(document.getElementById('vit-filter-valor-max')?.value);
          const diasMin = document.getElementById('vit-filter-dias-min')?.value.trim();
          const diasMax = document.getElementById('vit-filter-dias-max')?.value.trim();
          const sortBy = document.getElementById('vit-filter-sort-by')?.value;

          if (fSalidaDesde) newFilters.fechaSalidaDesde = fSalidaDesde;
          if (fSalidaHasta) newFilters.fechaSalidaHasta = fSalidaHasta;
          if (fRegresoDesde) newFilters.fechaRegresoDesde = fRegresoDesde;
          if (fRegresoHasta) newFilters.fechaRegresoHasta = fRegresoHasta;
          if (tipoDestino) newFilters.tipoDestino = tipoDestino;
          if (deptoDestino) newFilters.deptoDestino = deptoDestino;
          if (destino) newFilters.destino = destino;
          if (numeroResolucion) newFilters.numeroResolucion = numeroResolucion;
          if (valorMinRaw !== null && !isNaN(valorMinRaw)) newFilters.valorMin = String(Math.round(valorMinRaw));
          if (valorMaxRaw !== null && !isNaN(valorMaxRaw)) newFilters.valorMax = String(Math.round(valorMaxRaw));
          if (diasMin) newFilters.diasMin = diasMin;
          if (diasMax) newFilters.diasMax = diasMax;
          if (sortBy) newFilters.sortBy = sortBy;

          state.advancedFilters = newFilters;
          updateAdvFilterBadge();
          App.closeModal();
          state.page = 1;
          load();
          const count = getActiveFiltersCount();
          App.showToast(count > 0 ? `Se aplicaron ${count} filtros avanzados a viáticos` : 'Filtros aplicados', 'success');
        }
      }
    ], 'modal-lg modal-adv-filters');

    setTimeout(() => {
      const modalBox = document.querySelector('.modal-box');
      if (modalBox) {
        modalBox.classList.add('modal-adv-filters');
        modalBox.style.maxWidth = '1220px';
        modalBox.style.width = '96vw';
      }
      const modalEl = document.getElementById('modal-body') || document;
      if (typeof App !== 'undefined') {
        if (App.initDatePickers) App.initDatePickers(modalEl);
        if (App.initFormUX) App.initFormUX(modalEl);
        if (App.refreshFloatingLabels) App.refreshFloatingLabels(modalEl);
      }

      const tipoDestinoSelect = modalEl.querySelector('#vit-filter-tipo-destino');
      const deptoWrap = modalEl.querySelector('#vit-filter-depto-wrap');
      const ciudadWrap = modalEl.querySelector('#vit-filter-ciudad-wrap');
      const paisWrap = modalEl.querySelector('#vit-filter-pais-wrap');
      const generalWrap = modalEl.querySelector('#vit-filter-general-dest-wrap');
      const deptoSelect = modalEl.querySelector('#vit-filter-depto-dest');
      const ciudadSelect = modalEl.querySelector('#vit-filter-ciudad-dest');
      const destSelect = modalEl.querySelector('#vit-filter-destino');
      const customWrap = modalEl.querySelector('#vit-filter-destino-custom-wrap');
      const customInput = modalEl.querySelector('#vit-filter-destino-custom');

      const populateCiudadesDepto = (deptoVal, selectedCiudad = '') => {
        if (!ciudadSelect) return;
        let cities = [];
        if (deptoVal && COLOMBIA_GEO[deptoVal]) {
          cities = COLOMBIA_GEO[deptoVal].filter(c => c !== 'Otro municipio');
        } else {
          const allSet = new Set();
          Object.values(COLOMBIA_GEO).forEach(arr => {
            arr.forEach(c => { if (c !== 'Otro municipio') allSet.add(c); });
          });
          cities = Array.from(allSet).sort((a, b) => a.localeCompare(b, 'es'));
        }
        ciudadSelect.innerHTML = '<option value="">TODAS LAS CIUDADES / MUNICIPIOS</option>' +
          cities.map(c => `<option value="${escHtml(c)}" ${c === selectedCiudad ? 'selected' : ''}>${escHtml(c)}</option>`).join('');
      };

      const syncTipoDestinoFilterUI = (isInitial = false) => {
        const tipo = tipoDestinoSelect ? tipoDestinoSelect.value : '';
        if (tipo === 'Internacional') {
          if (deptoWrap) deptoWrap.style.display = 'none';
          if (ciudadWrap) ciudadWrap.style.display = 'none';
          if (generalWrap) generalWrap.style.display = 'none';
          if (paisWrap) paisWrap.style.display = 'block';
        } else if (tipo === 'Nacional' || tipo === 'Departamental') {
          if (deptoWrap) deptoWrap.style.display = 'block';
          if (ciudadWrap) ciudadWrap.style.display = 'block';
          if (generalWrap) generalWrap.style.display = 'none';
          if (paisWrap) paisWrap.style.display = 'none';
          if (tipo === 'Departamental' && deptoSelect && !deptoSelect.value) {
            deptoSelect.value = 'Boyacá';
          }
          populateCiudadesDepto(deptoSelect?.value || '', isInitial ? (current.destino || '') : '');
        } else {
          if (deptoWrap) deptoWrap.style.display = 'none';
          if (ciudadWrap) ciudadWrap.style.display = 'none';
          if (paisWrap) paisWrap.style.display = 'none';
          if (generalWrap) generalWrap.style.display = 'block';
        }
      };

      const checkCustom = () => {
        if (!destSelect || !customWrap) return;
        if (destSelect.value === '__custom__') {
          customWrap.style.display = 'block';
          if (customInput) customInput.focus();
        } else {
          customWrap.style.display = 'none';
        }
      };

      if (destSelect) {
        checkCustom();
        destSelect.addEventListener('change', checkCustom);
      }

      if (deptoSelect) {
        deptoSelect.addEventListener('change', () => {
          populateCiudadesDepto(deptoSelect.value, '');
        });
      }

      if (tipoDestinoSelect) {
        syncTipoDestinoFilterUI(true);
        tipoDestinoSelect.addEventListener('change', () => {
          syncTipoDestinoFilterUI(false);
          checkCustom();
        });
      }
    }, 50);
  }

  async function load() {
    renderSkeletonTable();
    try {
      const pageSize = (typeof Settings !== 'undefined' && Settings.getTablePageSize) 
        ? Settings.getTablePageSize(10) 
        : (state.limit || 10);
      state.limit = pageSize;
      const params = { page: state.page, limit: pageSize, ...state.filters, ...state.advancedFilters };
      if (state.activePackage && state.activePackage.id_paquete) {
        params.id_paquete = state.activePackage.id_paquete;
      }
      const res = await API.getViaticos(params);
      state.data = res.data || [];
      state.total = res.total || 0;
      state.totalPages = res.totalPages || 1;
      renderTable();
      renderPagination();
      updateAdvFilterBadge();
      const countEl = document.getElementById('vit-count');
      if (countEl) countEl.textContent = `${state.total.toLocaleString('es-CO')} registros`;
    } catch (err) { App.showToast('Error al cargar viáticos: ' + err.message, 'error'); }
  }

  function renderTable() {
    const tbody = document.getElementById('vit-tbody');
    if (!tbody) return;
    tbody.removeAttribute('role');
    tbody.setAttribute('aria-busy', 'false');
    if (!state.data.length) {
      tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        <span class="empty-state-title">No hay viáticos registrados</span>
        <span class="empty-state-desc">No se encontraron viáticos con los filtros aplicados.</span>
        </div></td></tr>`;
      return;
    }
    tbody.innerHTML = state.data.map(r => `
      <tr>
        <td class="td-radicado">
          <span style="font-weight:700;">${escHtml(r.radicado)}</span>
          ${r.numeroResolucion ? `<span class="user-table-cc font-mono" style="font-size:11px;color:var(--text-muted);display:block;margin-top:2px;">Res. ${escHtml(r.numeroResolucion)}</span>` : ''}
        </td>
        <td>
          <div class="user-table-cell">
            <span class="td-primary" title="${escHtml(r.persona)}">${escHtml(truncate(r.persona, 26)) || '—'}</span>
            <span class="user-table-cc font-mono">${r.documento ? `C.C. ${escHtml(r.documento)}` : '—'}</span>
          </div>
        </td>
        <td title="${escHtml(r.dependencia)}">${escHtml(truncate(r.dependencia, 24)) || '—'}</td>
        <td title="${escHtml(r.destino)}">${escHtml(truncate(r.destino, 20)) || '—'}</td>
        <td>${escHtml(r.fechaInicio || '—')}</td>
        <td>${r.dias != null ? `${escHtml(String(r.dias))} días` : '<span class="text-muted" title="Sin duración registrada">—</span>'}</td>
        <td class="td-currency">${formatCOP(r.valorTotal)}</td>
        <td>
          ${Auth.canEdit('viaticos') ? `
          <button type="button" class="badge badge--interactive ${badgeClass(r.estado)}" onclick="ViaticosModule.openStatusPicker(${r.id})" title="Clic para cambiar estado de este viático" aria-label="Cambiar estado: ${escHtml(r.estado)}">
            <span>${escHtml(r.estado)}</span>
            <svg class="badge-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
          </button>` : `
          <span class="badge ${badgeClass(r.estado)}">
            <span>${escHtml(r.estado)}</span>
          </span>`}
        </td>
        <td class="td-actions">
          <div class="td-actions-wrap">
            <button class="btn-action-view" onclick="ViaticosModule.openView(${r.id})" title="Ver Detalles del Viático">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
            ${(r.soporte || r.tieneSoporte) ? `
            <button class="btn-action-soporte btn-action-soporte--has-file" onclick="ViaticosModule.viewSoporte(${r.id})" title="Ver Soporte Documental Adjunto">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
            </button>` : (Auth.canEdit('viaticos') ? `
            <button class="btn-action-soporte" onclick="ViaticosModule.openUploadSoporteModal(${r.id})" title="Adjuntar Soporte Documental">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
            </button>` : '')}
            ${Auth.canEdit('viaticos') ? `
            <button class="btn-action-edit" onclick="ViaticosModule.openEdit(${r.id})" title="Editar Viático">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>` : ''}
            ${Auth.canEdit('viaticos') ? `<button class="btn-action-delete" onclick="ViaticosModule.confirmDelete(${r.id},'${escHtml(r.persona)}')" title="Eliminar Viático">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
            </button>` : ''}
          </div>
        </td>
      </tr>`).join('');
  }

  function renderPagination() {
    const el = document.getElementById('vit-pagination');
    if (!el) return;
    el.innerHTML = `
      <span class="pagination-info">Mostrando ${state.data.length} de ${state.total.toLocaleString('es-CO')}</span>
      <div class="pagination-btns">
        <button class="page-btn" onclick="ViaticosModule.goPage(${state.page-1})" ${state.page<=1?'disabled':''}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg></button>
        <span class="page-btn active">${state.page}</span>
        <span style="color:var(--text-muted);font-size:var(--text-sm)">/ ${state.totalPages}</span>
        <button class="page-btn" onclick="ViaticosModule.goPage(${state.page+1})" ${state.page>=state.totalPages?'disabled':''}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg></button>
      </div>`;
  }

  // ─── Construcción de Formulario Inteligente ──────────────────────────────────
  let currentFormIsEdit = false;
  let currentFormEditId = null;
  const VIATICOS_TABS = ['tab-vit-servidor', 'tab-vit-comision', 'tab-vit-liquidacion', 'tab-vit-soporte'];

  function checkRequiredViaticoFields() {
    const doc = (document.getElementById('vf-doc')?.value || '').trim();
    const nom = (document.getElementById('vf-nombre')?.value || '').trim();
    const dest = (document.getElementById('vf-destino')?.value || '').trim();
    const fi = (document.getElementById('vf-fi')?.value || '').trim();
    const motivo = (document.getElementById('vf-motivo')?.value || '').trim();
    return Boolean(doc && nom && dest && fi && motivo);
  }

  function updateViaticosSaveBtnState() {
    if (currentFormIsEdit) return;
    const saveBtn = document.getElementById('vit-save-btn');
    if (!saveBtn) return;
    const curActiveTab = document.querySelector('.form-tab-btn.active')?.getAttribute('data-tab');
    const isLast = (curActiveTab === VIATICOS_TABS[VIATICOS_TABS.length - 1]);
    const isComplete = isLast || checkRequiredViaticoFields();
    saveBtn.disabled = !isComplete;
    if (isComplete) {
      saveBtn.classList.remove('btn-wizard-submit', 'is-disabled');
      saveBtn.classList.add('btn-primary', 'btn-wizard-submit-ready');
      saveBtn.removeAttribute('title');
      saveBtn.onclick = () => ViaticosModule.saveCreate();
    } else {
      saveBtn.classList.remove('btn-primary', 'btn-wizard-submit-ready');
      saveBtn.classList.add('btn-wizard-submit', 'is-disabled');
      saveBtn.setAttribute('disabled', 'disabled');
      saveBtn.setAttribute('title', 'Complete servidor, destino, fecha de inicio y motivo o avance a la última pestaña para crear el viático');
      saveBtn.onclick = null;
    }
  }

  function updateViaticosWizardFooter(tabId) {
    const footer = document.getElementById('modal-footer');
    if (!footer) return;

    const curIdx = VIATICOS_TABS.indexOf(tabId);
    const prevTab = curIdx > 0 ? VIATICOS_TABS[curIdx - 1] : null;
    const nextTab = curIdx < VIATICOS_TABS.length - 1 ? VIATICOS_TABS[curIdx + 1] : null;
    const isLast = (curIdx === VIATICOS_TABS.length - 1);

    const arrowNextSvg = `<svg class="wizard-arrow-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>`;
    const arrowPrevSvg = `<svg class="wizard-prev-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>`;
    const saveCheckSvg = `<svg class="wizard-save-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

    let buttonsHtml = '';

    if (prevTab) {
      buttonsHtml += `<button type="button" class="btn btn-wizard-prev" id="btn-wizard-prev" onclick="ViaticosModule.switchFormTab('${prevTab}')">${arrowPrevSvg}<span>Anterior</span></button>`;
    }

    const isComplete = checkRequiredViaticoFields();
    const canSubmit = isLast || isComplete;

    if (currentFormIsEdit) {
      buttonsHtml += `<button type="button" class="btn btn-gold" id="vit-save-btn" onclick="ViaticosModule.saveEdit(${currentFormEditId})">${saveCheckSvg}<span>Guardar Cambios</span></button>`;
    } else {
      buttonsHtml += `<button type="button" class="btn ${canSubmit ? 'btn-primary btn-wizard-submit-ready' : 'btn-wizard-submit is-disabled'}" id="vit-save-btn" ${canSubmit ? 'onclick="ViaticosModule.saveCreate()"' : 'disabled title="Complete servidor, destino, fecha de inicio y motivo o avance a la última pestaña para crear el viático"'}>${saveCheckSvg}<span>Crear Viático</span></button>`;
    }

    if (nextTab) {
      buttonsHtml += `<button type="button" class="btn btn-wizard-next" onclick="ViaticosModule.switchFormTab('${nextTab}')"><span>Continuar</span>${arrowNextSvg}</button>`;
    }

    footer.innerHTML = buttonsHtml;
  }

  function switchFormTab(tabId) {
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.click();
    const modalBody = document.getElementById('modal-body');
    if (!modalBody) return;
    modalBody.querySelectorAll('.form-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });
    modalBody.querySelectorAll('.form-tab-pane').forEach(pane => {
      pane.classList.toggle('active', pane.id === tabId);
    });
    updateViaticosWizardFooter(tabId);
    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(modalBody);
    }
  }

  function buildForm(r = {}) {
    const dis = Auth.canEdit('viaticos') ? '' : 'disabled';
    currentUploadedFile = r.soporte || null;

    const isIntl = r.tipoDestino === 'Internacional' || (r.destino && PAISES_INTERNACIONAL.some(p => r.destino.includes(p)));
    const defaultDepto = r.departamento || '';

    return `
      <div class="emp-form-wrapper">
        <!-- Barra de Pestañas de Navegación -->
        <div class="emp-form-tabs-container">
          <div class="form-tabs">
            <button type="button" class="form-tab-btn active" data-tab="tab-vit-servidor" onclick="ViaticosModule.switchFormTab('tab-vit-servidor')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              Servidor Público
            </button>
            <button type="button" class="form-tab-btn" data-tab="tab-vit-comision" onclick="ViaticosModule.switchFormTab('tab-vit-comision')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              Destino & Comisión
            </button>
            <button type="button" class="form-tab-btn" data-tab="tab-vit-liquidacion" onclick="ViaticosModule.switchFormTab('tab-vit-liquidacion')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              Valores Registrados
            </button>
            <button type="button" class="form-tab-btn" data-tab="tab-vit-soporte" onclick="ViaticosModule.switchFormTab('tab-vit-soporte')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              Soporte & Estado
            </button>
          </div>
        </div>

        <!-- ─── PESTAÑA 1: SERVIDOR PÚBLICO ─── -->
        <div id="tab-vit-servidor" class="form-tab-pane active" style="padding-top: 6px;">
          <!-- Tarjeta de Servidor Oficial Vinculado -->
          <div id="vf-servidor-card" class="servidor-loaded-card" style="${r.persona ? 'display:block;' : 'display:none;'} margin-bottom: 14px;">
            ${r.persona ? renderViaticoServidorCardHtml(r) : ''}
          </div>

          <div class="form-grid">
            <div class="form-group span-2 autocomplete-wrapper">
              <label class="form-label" for="vf-nombre">Nombre Completo del Servidor</label>
              <input id="vf-nombre" class="form-input ${r.persona ? 'field-locked-readonly input-locked-servidor' : ''}" placeholder="Escriba nombre o cédula para buscar..." enterkeyhint="next" value="${escHtml(r.persona||'')}" oninput="ViaticosModule.onNombreInput(this.value)" autocomplete="off" ${r.persona ? 'readonly' : ''} ${dis} required />
              <div id="vf-autocomplete-list" class="autocomplete-dropdown" style="display:none;"></div>
            </div>

            <div class="form-group autocomplete-wrapper">
              <label class="form-label" for="vf-doc">Documento de Identidad (C.C.)</label>
              <input id="vf-doc" class="form-input font-mono ${r.persona ? 'field-locked-readonly input-locked-servidor' : ''}" placeholder="Escriba número de cédula..." inputmode="numeric" enterkeyhint="next" value="${escHtml(r.documento||'')}" oninput="ViaticosModule.onDocInput(this.value)" autocomplete="off" ${r.persona ? 'readonly' : ''} ${dis} />
              <div id="vf-doc-autocomplete-list" class="autocomplete-dropdown" style="display:none;"></div>
            </div>

            <div class="form-group">
              <label class="form-label" for="vf-cargo">Cargo Institucional</label>
              <input id="vf-cargo" class="form-input ${r.persona ? 'field-locked-readonly input-locked-servidor' : ''}" placeholder="Cargo del servidor..." enterkeyhint="next" value="${escHtml(r.cargo||'')}" ${r.persona ? 'readonly' : ''} ${dis} />
            </div>

            <div style="display:flex; gap:10px;">
              <div class="form-group" style="flex:1;">
                <label class="form-label" for="vf-codigo">Código</label>
                <input id="vf-codigo" class="form-input font-mono ${r.persona ? 'field-locked-readonly input-locked-servidor' : ''}" placeholder="Código..." enterkeyhint="next" value="${escHtml(r.codigo||'')}" ${r.persona ? 'readonly' : ''} ${dis} />
              </div>
              <div class="form-group" style="flex:1;">
                <label class="form-label" for="vf-grado">Grado</label>
                <input id="vf-grado" class="form-input font-mono ${r.persona ? 'field-locked-readonly input-locked-servidor' : ''}" placeholder="Grado..." inputmode="numeric" enterkeyhint="next" value="${escHtml(r.grado||'')}" ${r.persona ? 'readonly' : ''} ${dis} />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="vf-dep">Dependencia</label>
              <input id="vf-dep" class="form-input ${r.persona ? 'field-locked-readonly input-locked-servidor' : ''}" placeholder="Dependencia..." enterkeyhint="next" value="${escHtml(r.dependencia||'')}" ${r.persona ? 'readonly' : ''} ${dis} />
            </div>

            <div class="form-group">
              <label class="form-label" for="vf-secretaria">Secretaría</label>
              <input id="vf-secretaria" class="form-input ${r.persona ? 'field-locked-readonly input-locked-servidor' : ''}" placeholder="Secretaría..." enterkeyhint="next" value="${escHtml(r.secretaria||'')}" ${r.persona ? 'readonly' : ''} ${dis} />
            </div>

            <div class="form-group">
              <label class="form-label" for="vf-telefono">Teléfono de Contacto (Opcional)</label>
              <input id="vf-telefono" class="form-input font-mono ${r.persona ? 'field-locked-readonly input-locked-servidor' : ''}" placeholder="Teléfono o celular..." enterkeyhint="next" value="${escHtml(r.telefono||'')}" ${r.persona ? 'readonly' : ''} ${dis} />
            </div>
          </div>
        </div>

        <!-- ─── PESTAÑA 2: DESTINO & COMISIÓN ─── -->
        <div id="tab-vit-comision" class="form-tab-pane" style="padding-top: 6px;">
          <div class="form-grid">
            <div class="form-group span-2">
              <label class="form-label" style="font-size:0.9rem; margin-bottom:6px;">Tipo de Desplazamiento</label>
              <div class="dest-toggle-group">
                <label class="dest-toggle-opt">
                  <input type="radio" id="vf-dest-nac" name="vf-tipo-dest" value="Nacional" ${!isIntl ? 'checked' : ''} onchange="ViaticosModule.onTipoDestinoChange('Nacional')" ${dis}>
                  <span class="dest-toggle-pill">${COLOMBIA_FLAG_SVG} Destino Nacional (Colombia)</span>
                </label>
                <label class="dest-toggle-opt">
                  <input type="radio" id="vf-dest-int" name="vf-tipo-dest" value="Internacional" ${isIntl ? 'checked' : ''} onchange="ViaticosModule.onTipoDestinoChange('Internacional')" ${dis}>
                  <span class="dest-toggle-pill"><span class="dest-globe-emoji" aria-hidden="true">🌎</span> Destino Internacional</span>
                </label>
              </div>
            </div>

            <!-- Destino Nacional -->
            <div id="vf-dest-nacional" class="form-subgrid span-2" style="display:${!isIntl ? 'grid' : 'none'}; grid-template-columns:1fr 1fr; gap:var(--space-3);">
              <div class="form-group">
                <label class="form-label">Departamento</label>
                <select id="vf-depto" class="filter-select" onchange="ViaticosModule.onDeptoChange()" ${dis}>
                  <option value="" ${!defaultDepto ? 'selected' : ''}>Seleccione Departamento...</option>${Object.keys(COLOMBIA_GEO).sort((a, b) => {
                    const aB = /boyac[aá]/i.test(a);
                    const bB = /boyac[aá]/i.test(b);
                    if (aB && !bB) return -1;
                    if (!aB && bB) return 1;
                    return a.localeCompare(b, 'es');
                  }).map(d => `<option value="${d}" ${d === defaultDepto ? 'selected' : ''}>${d}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Municipio / Ciudad</label>
                <select id="vf-muni" class="filter-select" onchange="ViaticosModule.updateDestinoFinal()" ${dis}>
                  <!-- Poblado dinámicamente -->
                </select>
              </div>
              <div class="form-group span-2" style="grid-column: 1 / -1;">
                <label class="form-label">Detalle del Destino / Corregimiento / Vereda (Opcional)</label>
                <input id="vf-detalle-destino" class="form-input" placeholder="Ej: Corregimiento Morcá, Vereda El Rosal..." oninput="ViaticosModule.updateDestinoFinal()" ${dis} />
                <span class="form-hint" style="font-size:0.75rem; color:var(--text-muted); display:block; margin-top:2px;">Especifique el corregimiento o vereda sin alterar el municipio base para el cálculo de viáticos.</span>
              </div>
            </div>

            <!-- Destino Internacional -->
            <div id="vf-dest-internacional" class="form-subgrid span-2" style="display:${isIntl ? 'grid' : 'none'}; grid-template-columns:1fr 1fr; gap:var(--space-3);">
              <div class="form-group">
                <label class="form-label">País de Destino</label>
                <select id="vf-pais" class="filter-select" onchange="ViaticosModule.updateDestinoFinal()" ${dis}>
                  <option value="" disabled ${!r.destino ? 'selected' : ''}>Seleccione País...</option>
                  ${PAISES_INTERNACIONAL.map(p => `<option value="${escHtml(p)}" ${r.destino && r.destino.toLowerCase().includes(p.toLowerCase()) ? 'selected' : ''}>${escHtml(p)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Ciudad Internacional</label>
                <input id="vf-ciudad-int" class="form-input" placeholder="Ej: Washington D.C., Madrid..." enterkeyhint="next" oninput="ViaticosModule.updateDestinoFinal()" ${dis} />
              </div>
            </div>

            <input type="hidden" id="vf-destino" value="${escHtml(r.destino || '')}" />

            <div class="form-group span-2">
              <div class="dest-preview-box">
                <div class="dest-preview-icon-badge" aria-hidden="true">
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                </div>
                <div class="dest-preview-body">
                  <span class="dest-preview-label">Destino Consolidado</span>
                  <strong id="vf-dest-preview-text" class="dest-preview-val">${escHtml(r.destino || 'Sin definir')}</strong>
                </div>
              </div>
            </div>

            <div class="form-group span-2">
              <label class="form-label">Motivo o Justificación del Desplazamiento</label>
              <textarea id="vf-motivo" class="form-input" rows="2" style="min-height:56px; resize:none; line-height:1.45; word-break:break-word;" placeholder="Ej: Comisión oficial para inspección técnica en territorio..." enterkeyhint="next" ${dis}>${escHtml(r.motivo||'')}</textarea>
            </div>
          </div>
        </div>

        <!-- ─── PESTAÑA 3: VALORES REGISTRADOS ─── -->
        <div id="tab-vit-liquidacion" class="form-tab-pane" style="padding-top: 6px;">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Fecha de Inicio</label>
              <input id="vf-fi" type="date" class="form-input" value="${toIsoDate(r.fechaInicio)}" onchange="ViaticosModule.onDatesChange()" ${dis} required />
            </div>

            <div class="form-group">
              <label class="form-label">Fecha de Finalización</label>
              <input id="vf-ff" type="date" class="form-input" value="${toIsoDate(r.fechaFin)}" onchange="ViaticosModule.onDatesChange()" ${dis} required />
            </div>

            <div class="form-group">
              <label class="form-label">Modalidad de Comisión</label>
              <select id="vf-pernocta" class="filter-select" ${dis}>
                <option value="true" ${r.pernocta !== false ? 'selected' : ''}>Con Pernocta</option>
                <option value="false" ${r.pernocta === false ? 'selected' : ''}>Sin Pernocta</option>
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Número de Días</label>
              <input id="vf-dias" class="form-input" type="number" min="1" inputmode="numeric" enterkeyhint="next" placeholder="Ej: 3" value="${escHtml(r.dias != null ? r.dias : '')}" oninput="ViaticosModule.calcTotal()" ${dis} />
            </div>

            <div class="form-group span-2">
              <label class="form-label">Valor Diario Registrado ($ COP)</label>
              <input id="vf-vdiario" class="form-input font-mono" type="text" inputmode="numeric" placeholder="Ej: $180.000" oninput="ViaticosModule.onCurrencyInput(this, { onChange: () => ViaticosModule.calcTotal() })" style="font-weight:700;" value="${escHtml(r.valorDiario != null ? formatCOPInput(r.valorDiario) : '')}" ${dis} />
              <div class="form-hint" style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">Valor de viático diario registrado para la comisión oficial.</div>
            </div>

            <div class="form-group span-2">
              <label class="form-label">Valor Total Registrado ($ COP)</label>
              <input id="vf-vtotal" class="form-input font-mono" type="text" inputmode="numeric" placeholder="Ej: $250.000" oninput="ViaticosModule.onCurrencyInput(this, { onChange: () => ViaticosModule.onValorTotalManualChange() })" style="background:rgba(40,135,27,0.08);border-color:rgba(40,135,27,0.3);color:var(--color-green-dark);font-weight:800;font-size:1.05rem;" value="${escHtml(r.valorTotal != null ? formatCOPInput(r.valorTotal) : '')}" ${dis} />
              <div class="form-hint" style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">Calculado automáticamente (Días × Diario) o editable según acto administrativo.</div>
            </div>

            <div class="form-group">
              <label class="form-label">N° Resolución / Acto</label>
              <input id="vf-resolucion" class="form-input font-mono" placeholder="Ej: 0053/18/01/2024" enterkeyhint="next" value="${escHtml(r.numeroResolucion||'')}" ${dis} />
            </div>

            <div class="form-group">
              <label class="form-label">Saldo Presupuestal ($ COP)</label>
              <input id="vf-saldo" class="form-input font-mono" type="text" inputmode="numeric" placeholder="Ej: $50.000.000" enterkeyhint="next" value="${escHtml(r.saldo != null ? formatCOPInput(r.saldo, true) : '')}" oninput="ViaticosModule.onCurrencyInput(this, { allowNegative: true, onChange: () => ViaticosModule.onSaldoManualInput() })" ${dis} />
              <div id="vf-saldo-hint" class="form-hint" style="font-size:0.72rem; color:var(--text-muted); margin-top:2px;">Descontado automáticamente según valor total registrado.</div>
            </div>
          </div>
        </div>

        <!-- ─── PESTAÑA 4: SOPORTE & ESTADO ─── -->
        <div id="tab-vit-soporte" class="form-tab-pane" style="padding-top: 6px;">
          <div class="form-grid">
            <div class="form-group span-2">
              <label class="form-label">Estado de la Solicitud</label>
              <select id="vf-estado" class="filter-select" onchange="ViaticosModule.onEstadoChange()" ${dis}>
                ${ESTADOS.filter(s => s !== 'Todos').map(s => `<option ${(r.estado || 'Radicado') === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>

            <div class="form-group span-2">
              <label class="form-label">Soporte, Factura o Documento de Comisión (Opcional)</label>
              <div class="file-upload-zone" onclick="document.getElementById('vf-file-input')?.click()">
                <svg class="file-upload-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
                <div class="file-upload-title">Haz clic o arrastra aquí la factura / soporte</div>
                <div class="file-upload-desc">Formatos permitidos: PDF, PNG, JPG, WebP (Máx. 5MB)</div>
                <input id="vf-file-input" type="file" accept=".pdf,image/png,image/jpeg,image/webp" onchange="ViaticosModule.onFileSelected(event)" ${dis} />
              </div>
              <div id="vf-file-preview-area">
                ${r.soporte ? buildFormSoportePreviewHtml('Documento de soporte actual', '', r.soporte) : ''}
              </div>
            </div>

            <div class="form-group span-2">
              <label class="form-label">Observaciones Adicionales</label>
              <textarea id="vf-obs" class="form-input" rows="2" style="min-height:56px; resize:none; line-height:1.45; word-break:break-word;" placeholder="Anotaciones de gestión o trámite..." enterkeyhint="done" ${dis}>${escHtml(r.observaciones||'')}</textarea>
            </div>
          </div>
        </div>
      </div>`;
  }

  function buildFormSoportePreviewHtml(fileName, sizeText, dataUrl) {
    const isImage = /^data:image\//i.test(String(dataUrl || ''));
    const isPdf = /^data:application\/pdf/i.test(String(dataUrl || ''));
    return `
      <div style="margin-top:10px; display:flex; flex-direction:column; gap:10px; padding:12px; background:var(--color-bg-secondary, rgba(255,255,255,0.04)); border:1px solid var(--color-border); border-radius:var(--radius-md);">
        <div style="display:flex; align-items:center; justify-content:space-between; width:100%;">
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="font-size:20px;">${isPdf ? '📕' : isImage ? '🖼️' : '📄'}</span>
            <div>
              <div style="font-size:12.5px; font-weight:600; color:var(--text-primary); word-break:break-all;">${escHtml(fileName || 'Soporte cargado')}</div>
              ${sizeText ? `<div style="font-size:11px; color:var(--text-muted);">${escHtml(sizeText)}</div>` : ''}
            </div>
          </div>
          <button type="button" class="btn btn-outline btn-sm" onclick="ViaticosModule.removeUploadedFile()" style="color:#ef4444; border-color:rgba(239,68,68,0.3); font-size:11.5px; padding:3px 8px;">✕ Quitar</button>
        </div>
        ${isImage ? `
          <div style="text-align:center; padding:8px; background:rgba(0,0,0,0.03); border-radius:8px; border:1px dashed var(--color-border);">
            <img src="${dataUrl}" alt="Miniatura soporte" style="max-height:130px; max-width:100%; object-fit:contain; border-radius:6px; box-shadow:0 3px 10px rgba(0,0,0,0.15);" />
          </div>
        ` : ''}
        <div style="display:flex; justify-content:flex-end; width:100%; border-top:1px dashed var(--color-border); padding-top:8px;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('vf-file-input')?.click()" style="display:inline-flex; align-items:center; gap:6px; font-size:11.5px; font-weight:600;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:13px;height:13px;"><path d="M12 5v14M5 12h14"/></svg>
            Cargar / Cambiar otro documento
          </button>
        </div>
      </div>
    `;
  }

  // ─── Inicialización de Campos de Destino y Autocompletado ──────────────────
  function initFormHelpers(r = {}) {
    const deptoSelect = document.getElementById('vf-depto');
    const detalleInput = document.getElementById('vf-detalle-destino');
    const isIntl = document.querySelector('input[name="vf-tipo-dest"]:checked')?.value === 'Internacional';

    if (isIntl && r.destino) {
      const paisSelect = document.getElementById('vf-pais');
      const ciudadIntlInput = document.getElementById('vf-ciudad-int');
      const parts = String(r.destino).split(',').map(p => p.trim()).filter(Boolean);
      const lastPart = parts.length > 1 ? parts[parts.length - 1] : parts[0];
      const matchedPais = PAISES_INTERNACIONAL.find(p =>
        p.toLowerCase() === (lastPart || '').toLowerCase() ||
        String(r.destino).toLowerCase().includes(p.toLowerCase())
      );
      if (paisSelect && matchedPais) {
        paisSelect.value = matchedPais;
      }
      if (ciudadIntlInput && parts.length > 1) {
        ciudadIntlInput.value = parts.slice(0, -1).join(', ');
      }
      updateDestinoFinal();
    } else if (deptoSelect) {
      const rawDest = (r.destino || '').trim();
      const normDest = rawDest.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

      const CORREGIMIENTOS_PADRES = {
        'morca': { muni: 'Sogamoso', depto: 'Boyacá', detalle: 'Morcá' },
        'venecia': { muni: 'Sogamoso', depto: 'Boyacá', detalle: 'Venecia' },
        'paloblanco': { muni: 'Sogamoso', depto: 'Boyacá', detalle: 'Paloblanco' },
        'el dos y medio': { muni: 'Puerto Boyacá', depto: 'Boyacá', detalle: 'El Dos y Medio' },
        'puerto romero': { muni: 'Puerto Boyacá', depto: 'Boyacá', detalle: 'Puerto Romero' },
        'puerto serviez': { muni: 'Puerto Boyacá', depto: 'Boyacá', detalle: 'Puerto Serviez' },
        'la colorada': { muni: 'Villa de Leyva', depto: 'Boyacá', detalle: 'La Colorada' },
        'belencito': { muni: 'Nobsa', depto: 'Boyacá', detalle: 'Belencito' },
        'tobosia': { muni: 'Duitama', depto: 'Boyacá', detalle: 'Tobosía' },
        'surba y bonza': { muni: 'Duitama', depto: 'Boyacá', detalle: 'Surba y Bonza' },
        'pirgua': { muni: 'Tunja', depto: 'Boyacá', detalle: 'Pirgua' },
        'la hoyada': { muni: 'Tunja', depto: 'Boyacá', detalle: 'La Hoyada' }
      };

      let resolved = false;
      if (rawDest && CORREGIMIENTOS_PADRES[normDest]) {
        const info = CORREGIMIENTOS_PADRES[normDest];
        deptoSelect.value = info.depto;
        onDeptoChange(info.muni);
        if (detalleInput) detalleInput.value = info.detalle;
        updateDestinoFinal();
        resolved = true;
      } else if (rawDest && rawDest.includes(',')) {
        const parts = rawDest.split(',').map(p => p.trim());
        if (parts.length >= 2) {
          const deptoFound = Object.keys(COLOMBIA_GEO).find(d =>
            d.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() ===
            parts[parts.length - 1].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
          );
          if (deptoFound) {
            deptoSelect.value = deptoFound;
            let rawMuniPart = parts[0];
            let det = '';
            const parenMatch = rawMuniPart.match(/^(.*?)\s*\((.*?)\)$/);
            if (parenMatch) {
              rawMuniPart = parenMatch[1].trim();
              det = parenMatch[2].trim();
            }
            if (detalleInput && det) detalleInput.value = det;

            const munis = COLOMBIA_GEO[deptoFound] || [];
            const cleanTarget = rawMuniPart.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            const muniFound = munis.find(m => {
              const c = m.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
              return c === cleanTarget || (cleanTarget.startsWith('guican') && c.startsWith('guican')) ||
                     (cleanTarget.includes('santa rosa') && c.includes('santa rosa'));
            });

            onDeptoChange(muniFound || rawMuniPart);
            resolved = true;
          }
        }
      }

      if (!resolved && rawDest) {
        const boyacaMunis = COLOMBIA_GEO['Boyacá'] || [];
        const cleanTarget = normDest;
        const muniFound = boyacaMunis.find(m => {
          const c = m.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
          return c === cleanTarget || (cleanTarget.startsWith('guican') && c.startsWith('guican')) ||
                 (cleanTarget.includes('santa rosa') && c.includes('santa rosa'));
        });
        if (muniFound) {
          deptoSelect.value = 'Boyacá';
          onDeptoChange(muniFound);
          resolved = true;
        }
      }

      if (!resolved && deptoSelect.value) {
        onDeptoChange();
      }
    }
    calcTotal();
    initSaldoPresupuestal(r);
    onEstadoChange();

    ['vf-doc', 'vf-nombre', 'vf-destino', 'vf-fi', 'vf-motivo'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', updateViaticosSaveBtnState);
        el.addEventListener('change', updateViaticosSaveBtnState);
      }
    });
    updateViaticosSaveBtnState();
  }

  // ─── Tarjeta Informativa de Servidor Vinculado (Lectura & Integridad) ────
  function renderViaticoServidorCardHtml(emp) {
    if (!emp || (!emp.nombre_completo && !emp.persona)) return '';
    const name = emp.nombre_completo || emp.persona || '';
    const doc = emp.cedula || emp.documento || '';
    const initial = name.trim().charAt(0).toUpperCase() || 'S';
    const situacion = emp.situacion || emp.situacion_laboral || emp.estado || 'Activo';

    return `
      <div class="servidor-loaded-header">
        <div class="servidor-loaded-avatar">${initial}</div>
        <div class="servidor-loaded-main">
          <div class="servidor-loaded-tag">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            <span>Servidor Institucional de Planta Vinculado</span>
          </div>
          <h4 class="servidor-loaded-name">${escHtml(name)}</h4>
          <div class="servidor-loaded-doc">Cédula: <strong>${escHtml(doc)}</strong> · Estado: <strong style="color:var(--color-primary,#1d6113);">${escHtml(situacion)}</strong></div>
        </div>
        <button type="button" class="btn-servidor-cambiar" onclick="ViaticosModule.clearSelectedEmployee()" title="Desvincular y seleccionar otro servidor de planta">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
          Cambiar Servidor
        </button>
      </div>
    `;
  }

  // ─── Autocompletado de Servidores (Por Nombre y Por Cédula) ─────────────────
  function onNombreInput(val) {
    updateViaticosSaveBtnState();
    clearTimeout(employeeSearchTimeout);
    const drop = document.getElementById('vf-autocomplete-list');
    if (!drop) return;
    const query = val.trim();
    if (query.length < 2) {
      drop.style.display = 'none';
      drop.innerHTML = '';
      return;
    }
    employeeSearchTimeout = setTimeout(async () => {
      try {
        const res = await (API.buscarServidor ? API.buscarServidor(query, 6) : API.getEmployees({ q: query, limit: 6 }));
        const list = res.data || [];
        if (!list.length) {
          drop.style.display = 'none';
          drop.innerHTML = '';
          return;
        }
        drop.innerHTML = list.map(emp => {
          const empDoc = emp.cedula || emp.documento || '';
          const empName = emp.nombre_completo || emp.persona || 'Servidor Público';
          const empCargo = emp.cargo_actual || emp.cargo_base || emp.cargo || 'Cargo no asignado';
          const rawCod = (emp.codigo || emp.codigoActual || emp.codigo_actual || emp.codigoBase || '').toString().trim();
          const empCodigo = (rawCod && rawCod !== '—' && rawCod !== '-') ? rawCod : 'N/A';
          const rawGrado = (emp.grado || emp.gradoActual || emp.grado_actual || emp.gradoBase || '').toString().trim();
          const empGrado = (rawGrado && rawGrado !== '—' && rawGrado !== '-') ? rawGrado : 'N/A';
          const empDept = emp.dependencia || 'Sin dependencia';
          const initial = empName.trim().charAt(0).toUpperCase() || 'S';

          return `
            <div class="servidor-autocomplete-item" onclick="ViaticosModule.selectEmployee(${JSON.stringify(emp).replace(/"/g, '&quot;')})">
              <div class="sai-avatar">${initial}</div>
              <div class="sai-content">
                <div class="sai-row-top">
                  <span class="sai-name">${escHtml(empName)}</span>
                  <span class="sai-badge-cc">C.C. ${escHtml(empDoc)}</span>
                </div>
                <div class="sai-row-meta">
                  <span class="sai-cargo-pill">💼 ${escHtml(empCargo)}</span>
                  <span class="sai-nivel-pill">Cód. ${escHtml(empCodigo)} · Grado ${escHtml(empGrado)}</span>
                  <span class="sai-dep-pill">🏢 ${escHtml(empDept)}</span>
                </div>
              </div>
            </div>
          `;
        }).join('');
        drop.style.display = 'block';
      } catch {
        drop.style.display = 'none';
      }
    }, 200);
  }

  function onDocInput(val) {
    updateViaticosSaveBtnState();
    clearTimeout(employeeSearchTimeout);
    const drop = document.getElementById('vf-doc-autocomplete-list');
    if (!drop) return;
    const clean = val.trim().replace(/[.,\s]/g, '');
    if (clean.length < 2) {
      drop.style.display = 'none';
      drop.innerHTML = '';
      return;
    }
    employeeSearchTimeout = setTimeout(async () => {
      try {
        const res = await (API.buscarServidor ? API.buscarServidor(clean, 6) : API.getEmployees({ q: clean, limit: 6 }));
        const list = res.data || [];
        if (!list.length) {
          drop.style.display = 'none';
          drop.innerHTML = '';
          return;
        }
        drop.innerHTML = list.map(emp => {
          const empDoc = emp.cedula || emp.documento || '';
          const empName = emp.nombre_completo || emp.persona || 'Servidor Público';
          const empCargo = emp.cargo_actual || emp.cargo_base || emp.cargo || 'Cargo no asignado';
          const rawCod = (emp.codigo || emp.codigoActual || emp.codigo_actual || emp.codigoBase || '').toString().trim();
          const empCodigo = (rawCod && rawCod !== '—' && rawCod !== '-') ? rawCod : 'N/A';
          const rawGrado = (emp.grado || emp.gradoActual || emp.grado_actual || emp.gradoBase || '').toString().trim();
          const empGrado = (rawGrado && rawGrado !== '—' && rawGrado !== '-') ? rawGrado : 'N/A';
          const empDept = emp.dependencia || 'Sin dependencia';
          const initial = empName.trim().charAt(0).toUpperCase() || 'S';

          return `
            <div class="servidor-autocomplete-item" onclick="ViaticosModule.selectEmployee(${JSON.stringify(emp).replace(/"/g, '&quot;')})">
              <div class="sai-avatar">${initial}</div>
              <div class="sai-content">
                <div class="sai-row-top">
                  <span class="sai-name">${escHtml(empName)}</span>
                  <span class="sai-badge-cc">C.C. ${escHtml(empDoc)}</span>
                </div>
                <div class="sai-row-meta">
                  <span class="sai-cargo-pill">💼 ${escHtml(empCargo)}</span>
                  <span class="sai-nivel-pill">Cód. ${escHtml(empCodigo)} · Grado ${escHtml(empGrado)}</span>
                  <span class="sai-dep-pill">🏢 ${escHtml(empDept)}</span>
                </div>
              </div>
            </div>
          `;
        }).join('');
        drop.style.display = 'block';
      } catch {
        drop.style.display = 'none';
      }
    }, 200);
  }

  function selectEmployee(emp) {
    if (!emp) return;
    const nombreInput = document.getElementById('vf-nombre');
    const docInput = document.getElementById('vf-doc');
    const cargoInput = document.getElementById('vf-cargo');
    const codigoInput = document.getElementById('vf-codigo');
    const gradoInput = document.getElementById('vf-grado');
    const depInput = document.getElementById('vf-dep');
    const secInput = document.getElementById('vf-secretaria');
    const telInput = document.getElementById('vf-telefono');

    const dropNombre = document.getElementById('vf-autocomplete-list');
    const dropDoc = document.getElementById('vf-doc-autocomplete-list');
    const cardEl = document.getElementById('vf-servidor-card');

    const name = (emp.nombre_completo || emp.persona || '').toString().trim();
    const doc = (emp.cedula || emp.documento || '').toString().trim();
    const cargo = (emp.cargo_actual || emp.cargo_base || emp.cargo || 'Cargo no asignado').toString().trim();
    const rawCod = (emp.codigo || emp.codigoActual || emp.codigo_actual || emp.codigoBase || '').toString().trim();
    const codigo = (rawCod && rawCod !== '—' && rawCod !== '-') ? rawCod : 'N/A';
    const rawGrado = (emp.grado || emp.gradoActual || emp.grado_actual || emp.gradoBase || '').toString().trim();
    const grado = (rawGrado && rawGrado !== '—' && rawGrado !== '-') ? rawGrado : 'N/A';
    const rawDept = (emp.dependencia || '').toString().trim();
    const dep = (rawDept && rawDept !== '—') ? rawDept : 'Sin dependencia';
    const rawSec = (emp.secretaria || '').toString().trim();
    const sec = (rawSec && rawSec !== '—') ? rawSec : 'SECRETARÍA GENERAL';
    const rawTel = (emp.telefono || emp.celular || emp.telefono_fijo || '').toString().trim();
    const tel = (rawTel && rawTel !== '—' && rawTel !== '-') ? rawTel : 'N/A';

    const allInputs = [
      { el: nombreInput, val: name },
      { el: docInput, val: doc },
      { el: cargoInput, val: cargo },
      { el: codigoInput, val: codigo },
      { el: gradoInput, val: grado },
      { el: depInput, val: dep },
      { el: secInput, val: sec },
      { el: telInput, val: tel }
    ];

    allInputs.forEach(({ el, val }) => {
      if (el) {
        el.value = val;
        el.readOnly = true;
        el.setAttribute('readonly', 'readonly');
        el.classList.add('field-locked-readonly', 'input-locked-servidor');
        el.title = 'Dato institucional protegido de la planta de personal. No modificable.';
        el.classList.add('input-flash-sync');
        setTimeout(() => el.classList.remove('input-flash-sync'), 1800);
      }
    });

    if (dropNombre) { dropNombre.style.display = 'none'; dropNombre.innerHTML = ''; }
    if (dropDoc) { dropDoc.style.display = 'none'; dropDoc.innerHTML = ''; }

    if (cardEl) {
      cardEl.innerHTML = renderViaticoServidorCardHtml({
        nombre_completo: name,
        cedula: doc,
        cargo,
        codigo,
        grado,
        dependencia: dep,
        secretaria: sec,
        telefono: tel,
        situacion: emp.situacion || emp.situacion_laboral || emp.estado || 'Activo'
      });
      cardEl.style.display = 'block';
    }

    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(document.getElementById('modal-body'));
    }

    // Actualizar footer del wizard para habilitar Crear Viático si está en la última pestaña
    const curActiveTab = document.querySelector('.form-tab-btn.active')?.getAttribute('data-tab');
    if (curActiveTab) {
      updateViaticosWizardFooter(curActiveTab);
    }
    updateViaticosSaveBtnState();

    App.showToast(`Servidor oficial vinculado: ${name}`, 'success');
    onDatesChange();
  }

  function clearSelectedEmployee() {
    const nombreInput = document.getElementById('vf-nombre');
    const docInput = document.getElementById('vf-doc');
    const cargoInput = document.getElementById('vf-cargo');
    const codigoInput = document.getElementById('vf-codigo');
    const gradoInput = document.getElementById('vf-grado');
    const depInput = document.getElementById('vf-dep');
    const secInput = document.getElementById('vf-secretaria');
    const telInput = document.getElementById('vf-telefono');
    const cardEl = document.getElementById('vf-servidor-card');
    const dropNombre = document.getElementById('vf-autocomplete-list');
    const dropDoc = document.getElementById('vf-doc-autocomplete-list');

    [nombreInput, docInput, cargoInput, codigoInput, gradoInput, depInput, secInput, telInput].forEach(el => {
      if (el) {
        el.value = '';
        el.readOnly = false;
        el.removeAttribute('readonly');
        el.classList.remove('field-locked-readonly', 'input-locked-servidor');
        el.removeAttribute('title');
      }
    });

    if (cardEl) {
      cardEl.innerHTML = '';
      cardEl.style.display = 'none';
    }
    if (dropNombre) { dropNombre.style.display = 'none'; dropNombre.innerHTML = ''; }
    if (dropDoc) { dropDoc.style.display = 'none'; dropDoc.innerHTML = ''; }

    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(document.getElementById('modal-body'));
    }

    const curActiveTab = document.querySelector('.form-tab-btn.active')?.getAttribute('data-tab');
    if (curActiveTab) {
      updateViaticosWizardFooter(curActiveTab);
    }
    updateViaticosSaveBtnState();

    if (nombreInput) {
      nombreInput.focus();
    }
    App.showToast('Selección de servidor limpiada. Escriba nombre o cédula para buscar otro servidor.', 'info');
  }

  // ─── Autocompletado de Servidores en "Aprobado Por" ─────────────────────────
  function onAprobadoInput(val) {
    clearTimeout(aprobadoSearchTimeout);
    const drop = document.getElementById('vf-aprobado-autocomplete-list');
    if (!drop) return;
    const query = (val || '').trim();
    if (query.length < 2) {
      drop.style.display = 'none';
      drop.innerHTML = '';
      return;
    }
    aprobadoSearchTimeout = setTimeout(async () => {
      try {
        const res = await (API.buscarServidor ? API.buscarServidor(query, 6) : API.getEmployees({ q: query, limit: 6 }));
        const list = res.data || [];
        if (!list.length) {
          drop.style.display = 'none';
          drop.innerHTML = '';
          return;
        }
        drop.innerHTML = list.map(emp => {
          const initial = (emp.nombre_completo || 'S').trim().charAt(0).toUpperCase();
          const empPayload = JSON.stringify({
            nombre_completo: emp.nombre_completo || '',
            cedula: emp.cedula || ''
          }).replace(/"/g, '&quot;');
          return `
            <div class="autocomplete-item" onclick="ViaticosModule.selectAprobador(${empPayload})">
              <div class="autocomplete-item-avatar">${initial}</div>
              <div class="autocomplete-item-body">
                <div class="autocomplete-item-header">
                  <span class="autocomplete-item-name">${escHtml(emp.nombre_completo)}</span>
                  <span class="autocomplete-badge-doc">C.C. ${escHtml(emp.cedula || '—')}</span>
                </div>
                <div class="autocomplete-item-meta">
                  ${escHtml(emp.cargo_actual || emp.cargo_base || 'Servidor Público')} • ${escHtml(emp.dependencia || 'Gobernación de Boyacá')}
                </div>
              </div>
            </div>
          `;
        }).join('');
        drop.style.display = 'block';
      } catch (_) {
        drop.style.display = 'none';
      }
    }, 200);
  }

  function selectAprobador(emp) {
    const input = document.getElementById('vf-aprobado');
    const drop = document.getElementById('vf-aprobado-autocomplete-list');
    if (drop) {
      drop.style.display = 'none';
      drop.innerHTML = '';
    }
    if (!input || !emp) return;
    const nombre = (emp.nombre_completo || '').trim();
    const doc = (emp.cedula || '').trim();
    if (nombre && doc) {
      input.value = `${nombre} - C.C. ${doc}`;
    } else {
      input.value = nombre || doc;
    }
    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(document.getElementById('modal-body'));
    }
  }

  function bindServidorLockGuards() {
    const fields = ['vf-nombre', 'vf-doc', 'vf-cargo', 'vf-codigo', 'vf-grado', 'vf-dep', 'vf-secretaria', 'vf-telefono'];
    fields.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('keydown', (e) => {
        if (el.readOnly) {
          if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || (e.ctrlKey && ['c', 'C', 'a', 'A'].includes(e.key))) {
            return;
          }
          e.preventDefault();
          App.showToast('Los datos del servidor oficial están protegidos contra edición manual. Para asociar otro servidor, use el botón "Cambiar Servidor".', 'warning');
        }
      });
    });
  }

  // ─── Gestión de Destinos ──────────────────────────────────────────────────
  function onTipoDestinoChange(tipo) {
    const nac = document.getElementById('vf-dest-nacional');
    const intl = document.getElementById('vf-dest-internacional');
    if (tipo === 'Nacional') {
      if (nac) nac.style.display = 'grid';
      if (intl) intl.style.display = 'none';
      onDeptoChange();
    } else {
      if (nac) nac.style.display = 'none';
      if (intl) intl.style.display = 'grid';
      updateDestinoFinal();
    }
  }

  function onDeptoChange(selectedMuni = '') {
    const depto = document.getElementById('vf-depto')?.value;
    const muniSelect = document.getElementById('vf-muni');
    if (!muniSelect) return;
    if (!depto) {
      muniSelect.innerHTML = '<option value="">Seleccione Municipio...</option>';
      updateDestinoFinal();
      return;
    }
    let munis = COLOMBIA_GEO[depto] || ['Capital / Ciudad Principal', 'Otro municipio'];
    if (/boyac[aá]/i.test(depto)) {
      const tunjas = munis.filter(m => m.toLowerCase() === 'tunja');
      const otros = munis.filter(m => m.toLowerCase() !== 'tunja');
      munis = [...(tunjas.length ? tunjas : ['Tunja']), ...otros];
    }
    muniSelect.innerHTML = '<option value="">Seleccione Municipio...</option>' + munis.map(m => `<option value="${m}" ${m === selectedMuni ? 'selected' : ''}>${m}</option>`).join('');
    updateDestinoFinal();
  }

  function updateDestinoFinal() {
    const tipo = document.querySelector('input[name="vf-tipo-dest"]:checked')?.value || 'Nacional';
    let destText = '';
    if (tipo === 'Nacional') {
      const depto = document.getElementById('vf-depto')?.value || '';
      const muni = document.getElementById('vf-muni')?.value || '';
      const detalle = document.getElementById('vf-detalle-destino')?.value.trim() || '';
      if (muni && depto) {
        destText = detalle ? `${muni} (${detalle}), ${depto}` : `${muni}, ${depto}`;
      } else if (depto) {
        destText = detalle ? `${detalle}, ${depto}` : depto;
      }
    } else {
      const pais = document.getElementById('vf-pais')?.value || '';
      const ciudad = document.getElementById('vf-ciudad-int')?.value.trim() || '';
      if (ciudad && pais) {
        destText = `${ciudad}, ${pais}`;
      } else if (pais) {
        destText = pais;
      }
    }
    const hiddenDest = document.getElementById('vf-destino');
    const previewText = document.getElementById('vf-dest-preview-text');
    if (hiddenDest) hiddenDest.value = destText;
    if (previewText) previewText.textContent = destText || 'Sin definir';
    updateViaticosSaveBtnState();
    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(document.getElementById('modal-body'));
    }
  }

  function onDestinoManualInput(val) {
    const previewText = document.getElementById('vf-dest-preview-text');
    if (previewText) previewText.textContent = val || 'Sin definir';
    const isIntl = (PAISES_INTERNACIONAL || []).some(p => (val || '').toUpperCase().includes(p));
    const radNac = document.getElementById('vf-dest-nac');
    const radInt = document.getElementById('vf-dest-int');
    if (isIntl) {
      if (radInt && !radInt.checked) {
        radInt.checked = true;
        onTipoDestinoChange('Internacional');
      }
    }
  }

  // ─── Cálculo de Días y Valores ────────────────────────────────────────────
  function onDatesChange() {
    const fiVal = document.getElementById('vf-fi')?.value;
    const ffVal = document.getElementById('vf-ff')?.value;
    if (fiVal && ffVal) {
      const d1 = new Date(fiVal + 'T00:00:00');
      const d2 = new Date(ffVal + 'T00:00:00');
      const diffTime = d2 - d1;
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
      const diasInput = document.getElementById('vf-dias');
      if (diasInput) {
        if (diffDays >= 1) {
          diasInput.value = diffDays;
        } else {
          diasInput.value = 1;
          App.showToast('La fecha final debe ser igual o posterior a la fecha de inicio.', 'warning');
        }
      }
    }
    calcTotal();
  }

  async function recalcularLiquidacionNormativa() {
    // Delimitación de alcance institucional: Talento 360 no liquida tarifas ni escalas salariales
    calcTotal();
  }

  function calcTotal() {
    const dias = parseFloat(document.getElementById('vf-dias')?.value) || 0;
    const daily = cleanMoneyNum(document.getElementById('vf-vdiario')?.value) || 0;
    const el = document.getElementById('vf-vtotal');
    if (el && (!el.value || el.dataset.autoCalculated === 'true')) {
      if (dias > 0 && daily > 0) {
        el.value = formatCOPInput(Math.round(dias * daily));
        el.dataset.autoCalculated = 'true';
      }
    }
    updateCalculatedSaldo();
    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(document.getElementById('modal-body'));
    }
  }

  // ─── Gestión de Saldo Presupuestal Dinámico ───────────────────────────────
  function getActivePackageOrFallback(pkgId = null) {
    if (state.activePackage) return state.activePackage;
    if (pkgId && Array.isArray(state.packages)) {
      return state.packages.find(p => p.id_paquete === pkgId) || null;
    }
    return (Array.isArray(state.packages) && state.packages[0]) ? state.packages[0] : null;
  }

  function initSaldoPresupuestal(r = {}) {
    const saldoInput = document.getElementById('vf-saldo');
    if (!saldoInput) return;

    const pkgId = r?.id_paquete || (state.activePackage ? state.activePackage.id_paquete : null);
    const activePkg = getActivePackageOrFallback(pkgId);
    const pkgPresupuesto = (activePkg && activePkg.presupuesto_inicial != null && !isNaN(parseFloat(activePkg.presupuesto_inicial)))
      ? parseFloat(activePkg.presupuesto_inicial)
      : null;

    let saldoBase = null;

    if (currentFormIsEdit && r) {
      const currentSaldo = (r.saldo != null && !isNaN(parseFloat(r.saldo))) ? parseFloat(r.saldo) : null;
      const currentTotal = (r.valorTotal != null && !isNaN(parseFloat(r.valorTotal))) ? parseFloat(r.valorTotal) : 0;

      if (pkgPresupuesto != null && currentSaldo != null && Math.abs(currentSaldo - pkgPresupuesto) < 0.01) {
        // En la captura de pantalla: el registro se guardó con el saldo base idéntico al presupuesto inicial
        // sin descontar aún el valor total registrado.
        saldoBase = pkgPresupuesto;
      } else if (currentSaldo != null) {
        saldoBase = currentSaldo + currentTotal;
      } else if (pkgPresupuesto != null) {
        saldoBase = pkgPresupuesto;
      }
    } else {
      // Creación de nuevo registro:
      let ultimoSaldo = null;
      if (Array.isArray(state.data) && state.data.length > 0) {
        for (const item of state.data) {
          if (item.saldo != null && !isNaN(parseFloat(item.saldo))) {
            ultimoSaldo = parseFloat(item.saldo);
            break;
          }
        }
      }
      if (ultimoSaldo != null) {
        saldoBase = ultimoSaldo;
      } else if (pkgPresupuesto != null) {
        saldoBase = pkgPresupuesto;
      }
    }

    if (saldoBase != null && !isNaN(saldoBase)) {
      saldoInput.dataset.saldoBase = String(saldoBase);
      const parsedCur = cleanMoneyNum(saldoInput.value);
      const currentVal = parsedCur !== null ? parsedCur : null;
      const vTotal = cleanMoneyNum(document.getElementById('vf-vtotal')?.value) || 0;

      if (!currentFormIsEdit || currentVal === null || Math.abs(currentVal - saldoBase) < 0.01) {
        updateCalculatedSaldo();
      } else {
        const hint = document.getElementById('vf-saldo-hint');
        if (hint) {
          const saldoCalculado = Math.round(saldoBase - vTotal);
          hint.innerHTML = `Base presupuestal: <strong>$ ${Number(saldoBase).toLocaleString('es-CO')}</strong> &minus; Total registrado: <strong>$ ${Number(vTotal).toLocaleString('es-CO')}</strong> = <strong style="${saldoCalculado < 0 ? 'color:#dc2626;' : ''}">$ ${Number(saldoCalculado).toLocaleString('es-CO')}${saldoCalculado < 0 ? ' (Déficit presupuestal)' : ''}</strong>`;
        }
      }
    }
  }

  function updateCalculatedSaldo() {
    const saldoInput = document.getElementById('vf-saldo');
    if (!saldoInput) return;

    if (saldoInput.dataset.manuallyEdited === 'true' && saldoInput.value !== '') {
      return;
    }

    const saldoBase = parseFloat(saldoInput.dataset.saldoBase);
    if (isNaN(saldoBase)) return;

    const vTotal = cleanMoneyNum(document.getElementById('vf-vtotal')?.value) || 0;
    // Permite saldos negativos si la comisión oficial supera la disponibilidad presupuestal
    const nuevoSaldo = Math.round(saldoBase - vTotal);

    saldoInput.value = formatCOPInput(nuevoSaldo, true);

    if (nuevoSaldo < 0) {
      saldoInput.style.color = '#dc2626';
      saldoInput.style.fontWeight = '700';
    } else {
      saldoInput.style.color = '';
      saldoInput.style.fontWeight = '';
    }

    const hint = document.getElementById('vf-saldo-hint');
    if (hint) {
      hint.innerHTML = `Base presupuestal: <strong>$ ${Number(saldoBase).toLocaleString('es-CO')}</strong> &minus; Total registrado: <strong>$ ${Number(vTotal).toLocaleString('es-CO')}</strong> = <strong style="${nuevoSaldo < 0 ? 'color:#dc2626;' : ''}">$ ${Number(nuevoSaldo).toLocaleString('es-CO')}${nuevoSaldo < 0 ? ' (Déficit presupuestal)' : ''}</strong>`;
    }

    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(document.getElementById('modal-body'));
    }
  }

  function onSaldoManualInput() {
    const saldoInput = document.getElementById('vf-saldo');
    if (!saldoInput) return;
    saldoInput.dataset.manuallyEdited = 'true';
    const hint = document.getElementById('vf-saldo-hint');
    if (hint) {
      hint.innerHTML = `<span style="color:#d97706;">Saldo editado manualmente.</span> <a href="javascript:void(0)" onclick="ViaticosModule.resetSaldoPresupuestal()" style="color:var(--color-primary); text-decoration:underline; font-weight:600; margin-left:4px;">Recalcular automático</a>`;
    }
  }

  function resetSaldoPresupuestal() {
    const saldoInput = document.getElementById('vf-saldo');
    if (!saldoInput) return;
    delete saldoInput.dataset.manuallyEdited;
    updateCalculatedSaldo();
  }

  function onValorTotalManualChange() {
    const el = document.getElementById('vf-vtotal');
    if (el) el.dataset.autoCalculated = 'false';
    updateCalculatedSaldo();
  }

  function onEstadoChange() {
    const est = document.getElementById('vf-estado')?.value;
    const aprInput = document.getElementById('vf-aprobado');
    if (!aprInput) return;
    if (est === 'Aprobada' || est === 'Aprobado') {
      const user = Auth.getUser();
      const adminName = user?.fullName || (user?.username === 'admin' ? 'Ángela Usán (Administrador)' : (user?.username || 'Administrador'));
      if (!aprInput.value || aprInput.value === '—' || aprInput.value.toLowerCase().includes('pendiente') || aprInput.value.toLowerCase().includes('radicado')) {
        aprInput.value = adminName;
      }
    }
    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(document.getElementById('modal-body'));
    }
  }

  // ─── Manejo de Archivos y Soportes (Idéntico al módulo de Horarios) ──────
  function onFileSelected(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      App.showToast('El archivo supera el tamaño máximo permitido (5MB).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      currentUploadedFile = e.target.result;
      const previewArea = document.getElementById('vf-file-preview-area');
      if (previewArea) {
        previewArea.innerHTML = buildFormSoportePreviewHtml(file.name, `${(file.size / 1024).toFixed(1)} KB`, e.target.result);
      }
      App.showToast(`Archivo "${file.name}" cargado como soporte.`, 'success');
    };
    reader.readAsDataURL(file);
  }

  function removeUploadedFile() {
    currentUploadedFile = null;
    const previewArea = document.getElementById('vf-file-preview-area');
    if (previewArea) previewArea.innerHTML = '';
    const fileInput = document.getElementById('vf-file-input');
    if (fileInput) fileInput.value = '';
    App.showToast('Soporte removido.', 'info');
  }

  async function ensureViaticoSoporteLoaded(r) {
    if (!r) return null;
    if (!r.soporte && (r.tieneSoporte || r.tiene_soporte)) {
      try {
        const res = await API.getViaticoSupport(r.id);
        if (res && res.soporte) {
          r.soporte = res.soporte;
        }
      } catch (err) {
        console.error('Error al recuperar soporte:', err);
      }
    }
    return r.soporte || null;
  }

  async function downloadSoporte(id) {
    const item = state.data.find(x => String(x.id) === String(id));
    if (!item) {
      App.showToast('Viático no encontrado.', 'info');
      return;
    }
    const soporte = await ensureViaticoSoporteLoaded(item);
    if (!soporte) {
      App.showToast('No hay soporte digital adjunto para descargar.', 'info');
      return;
    }

    if (soporte.startsWith('data:')) {
      const a = document.createElement('a');
      a.href = soporte;
      let ext = 'bin';
      if (soporte.startsWith('data:application/pdf')) ext = 'pdf';
      else if (soporte.startsWith('data:image/png')) ext = 'png';
      else if (soporte.startsWith('data:image/jpeg')) ext = 'jpg';
      else if (soporte.startsWith('data:image/webp')) ext = 'webp';

      const cleanDoc = (item.documento || item.radicado || id).toString().replace(/[^a-zA-Z0-9_-]/g, '');
      const cleanName = (item.persona || 'Servidor').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 25);
      a.download = `Soporte_Viatico_${cleanName}_${cleanDoc}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      App.showToast('Descarga de soporte documental iniciada.', 'success');
    } else {
      window.open(soporte, '_blank', 'noopener,noreferrer');
      App.showToast('Abriendo enlace de documento oficial...', 'info');
    }
  }

  async function viewSoporte(id) {
    let r = state.data.find(x => String(x.id) === String(id));
    if (!r) return;

    const soporteRaw = await ensureViaticoSoporteLoaded(r);
    if (!soporteRaw) {
      App.showToast('Este registro no tiene soporte documental digital adjunto.', 'info');
      return;
    }

    const soporte = String(soporteRaw).trim();
    const isPdf = /^data:application\/pdf;base64,/i.test(soporte);
    const isImg = /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(soporte);
    const isHttpsUrl = /^https:\/\/[^\s"'<>]+$/i.test(soporte);

    if (!isImg && !isPdf && !isHttpsUrl) {
      App.showToast('El soporte adjunto no tiene un formato o protocolo seguro permitido.', 'warning');
      return;
    }

    const resTitle = r.numeroResolucion
      ? `Resolución ${r.numeroResolucion}`
      : (r.radicado || 'Soporte Documental');

    const headerHtml = `
      <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; padding:12px 16px; background:linear-gradient(135deg, rgba(22,163,74,0.08) 0%, rgba(217,119,6,0.08) 100%); border:1px solid rgba(22,163,74,0.25); border-radius:var(--radius-md); margin-bottom:14px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <div style="width:40px; height:40px; border-radius:8px; background:linear-gradient(135deg, #16a34a 0%, #065f46 100%); display:flex; align-items:center; justify-content:center; color:#fff; font-size:18px; box-shadow:0 3px 8px rgba(22,163,74,0.3);">
            ${isPdf ? '📄' : isImg ? '🖼️' : '📎'}
          </div>
          <div>
            <div style="font-weight:700; font-size:14px; color:var(--text-primary);">${escHtml(r.persona || 'Servidor Público')}</div>
            <div style="font-size:11.5px; color:var(--text-muted);">
              ${r.documento ? `C.C. ${escHtml(r.documento)} &bull; ` : ''}${escHtml(resTitle)} &bull; Destino: <strong>${escHtml(r.destino || 'N/A')}</strong>
            </div>
          </div>
        </div>
      </div>
    `;

    if (isImg) {
      App.openModal(`Soporte Documental - ${escHtml(resTitle)}`, `
        <div style="padding:var(--space-2);">
          ${headerHtml}
          <div style="text-align:center; padding:10px; background:rgba(0,0,0,0.03); border-radius:var(--radius-md); border:1px solid var(--color-border);">
            <img src="${soporte}" alt="Soporte Documental" style="max-width:100%; max-height:65vh; border-radius:6px; box-shadow:0 8px 24px rgba(0,0,0,0.25);" />
          </div>
        </div>
      `, [
        { text: 'Descargar documento(s)', cls: 'btn-blue', action: () => downloadSoporte(r.id) }
      ]);
    } else if (isPdf) {
      App.openModal(`Soporte Documental - ${escHtml(resTitle)}`, `
        <div style="padding:var(--space-2);">
          ${headerHtml}
          <div style="width:100%; height:68vh; border:1px solid var(--color-border); border-radius:var(--radius-md); overflow:hidden; box-shadow:0 6px 18px rgba(0,0,0,0.15);">
            <iframe src="${soporte}" sandbox="allow-scripts allow-same-origin" style="width:100%; height:100%; border:none;"></iframe>
          </div>
        </div>
      `, [
        { text: 'Descargar documento(s)', cls: 'btn-blue', action: () => downloadSoporte(r.id) }
      ]);
    } else {
      App.openModal(`Soporte Documental - ${escHtml(resTitle)}`, `
        <div style="padding:var(--space-3);">
          ${headerHtml}
          <div style="padding:var(--space-4); text-align:center; background:rgba(0,0,0,0.03); border-radius:var(--radius-md); border:1px solid var(--color-border);">
            <p style="color:var(--text-secondary); margin-bottom:var(--space-3);">Referencia documental o enlace registrado:</p>
            <div style="font-family:monospace; background:rgba(0,0,0,0.05); padding:10px; border-radius:6px; margin-bottom:15px; word-break:break-all;">${escHtml(soporte)}</div>
            <a href="${soporte}" target="_blank" rel="noopener noreferrer" class="btn btn-blue">Abrir Documento Externo</a>
          </div>
        </div>
      `, [
        { text: 'Descargar documento(s)', cls: 'btn-blue', action: () => downloadSoporte(r.id) }
      ]);
    }
  }

  async function openUploadSoporteModal(id) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para adjuntar o modificar soportes de viáticos.', 'warning');
      return;
    }
    const item = state.data.find(x => String(x.id) === String(id));
    if (!item) {
      App.showToast('Viático no encontrado.', 'error');
      return;
    }

    await ensureViaticoSoporteLoaded(item);

    let pendingBase64 = null;
    const hasCurrent = Boolean(item.soporte || item.tieneSoporte);
    const initials = getInitials(item.persona || 'SP');

    const modalBody = `
      <div style="padding:var(--space-2);">
        <div style="display:flex; align-items:center; gap:14px; margin-bottom:var(--space-4); background:var(--color-bg-secondary, rgba(255,255,255,0.04)); padding:14px 18px; border-radius:var(--radius-md); border:1px solid var(--color-border);">
          <div class="user-row-avatar" style="width:44px; height:44px; min-width:44px; border-radius:50%; background:linear-gradient(135deg, #16a34a 0%, #065f46 100%); color:#ffffff; font-size:15px; font-weight:800; display:flex; align-items:center; justify-content:center; box-shadow:0 3px 10px rgba(22,163,74,0.3); border:2px solid rgba(255,255,255,0.25);">
            ${escHtml(initials)}
          </div>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:700; font-size:14.5px; color:var(--text-primary); text-transform:uppercase; letter-spacing:0.3px;">${escHtml(item.persona)}</div>
            <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">
              ${item.documento ? `C.C. ${escHtml(item.documento)} &bull; ` : ''}${escHtml(item.cargo || 'Funcionario')} &bull; ${escHtml(item.radicado || '')}
            </div>
          </div>
          <span class="badge ${badgeClass(item.estado)}">${escHtml(item.estado || 'Radicado')}</span>
        </div>

        <p style="font-size:13px; color:var(--text-secondary); margin-bottom:var(--space-3); line-height:1.5;">
          Adjunte la factura, resolución o comprobante firmado (PDF o imagen escaneada, máx. 5MB) que respalda esta comisión oficial de viáticos.
        </p>

        ${hasCurrent ? `
          <div id="vit-current-soporte-box" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; background:rgba(34,197,94,0.08); border:1px solid rgba(34,197,94,0.25); border-radius:var(--radius-md); padding:12px 16px; margin-bottom:var(--space-4);">
            <div style="display:flex; align-items:center; gap:10px;">
              <span style="font-size:18px;">📄</span>
              <div>
                <span style="font-size:12.5px; font-weight:700; color:var(--color-green-bright, #22c55e);">Documento de soporte actual registrado</span>
                <div style="font-size:11.5px; color:var(--text-muted);">Puede visualizarlo o reemplazarlo subiendo uno nuevo a continuación.</div>
              </div>
            </div>
            <div style="display:flex; gap:8px;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="ViaticosModule.viewSoporte(${item.id})" style="display:inline-flex; align-items:center; gap:6px; font-weight:600; font-size:12px; padding:6px 12px;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px;" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                Ver Documento
              </button>
              <button type="button" id="btn-delete-vit-soporte" class="btn btn-outline btn-sm" style="display:inline-flex; align-items:center; gap:6px; font-weight:600; font-size:12px; padding:6px 12px; color:#ef4444; border-color:rgba(239,68,68,0.4);">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px;" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                Eliminar
              </button>
            </div>
          </div>
        ` : ''}

        <div style="display:flex; align-items:center; justify-content:space-between; margin-top:14px; margin-bottom:8px;">
          <strong style="font-size:12.5px; color:var(--text-primary); display:inline-flex; align-items:center; gap:6px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:15px;height:15px;"><path d="M12 5v14M5 12h14"/></svg>
            ${hasCurrent ? 'Subir otro documento o soporte adicional' : 'Cargar soporte documental'}
          </strong>
          <span style="font-size:11.5px; color:var(--text-muted);">${hasCurrent ? 'Sustituirá el documento anterior al guardar' : 'PDF o Imagen hasta 5MB'}</span>
        </div>

        <div id="dropzone-vit-soporte-modal" class="upload-dropzone" style="border:2px dashed var(--color-border); border-radius:var(--radius-lg); padding:26px 16px; text-align:center; background:rgba(255,255,255,0.02); cursor:pointer; transition:all 0.2s ease;">
          <input type="file" id="input-vit-soporte-modal" accept=".pdf,image/png,image/jpeg,image/webp" style="display:none;" />
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="width:36px; height:36px; color:var(--color-primary, #16a34a); margin:0 auto var(--space-2);">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="17 8 12 3 7 8"></polyline>
            <line x1="12" y1="3" x2="12" y2="15"></line>
          </svg>
          <div style="font-weight:600; font-size:13px; color:var(--text-primary); margin-bottom:4px;">
            ${hasCurrent ? 'Haga clic o arrastre aquí para subir otro documento' : 'Haga clic o arrastre aquí el documento escaneado'}
          </div>
          <div style="font-size:11px; color:var(--text-muted);">
            Soporta PDF o Imágenes (JPG, PNG, WebP) hasta 5MB
          </div>
        </div>

        <div id="vit-soporte-modal-preview" style="display:none; margin-top:var(--space-3); flex-direction:column; gap:10px; padding:12px; background:var(--color-bg-secondary, rgba(255,255,255,0.04)); border:1px solid var(--color-border); border-radius:var(--radius-md);">
          <div style="display:flex; align-items:center; justify-content:space-between; width:100%;">
            <div style="display:flex; align-items:center; gap:10px;">
              <span id="vit-soporte-preview-icon" style="font-size:20px;">📄</span>
              <div>
                <div id="vit-soporte-preview-name" style="font-size:12.5px; font-weight:600; color:var(--text-primary); word-break:break-all;">archivo.pdf</div>
                <div id="vit-soporte-preview-size" style="font-size:11px; color:var(--text-muted);">0 KB</div>
              </div>
            </div>
            <button type="button" id="btn-remove-new-vit-soporte" class="btn btn-outline btn-sm" style="color:#ef4444; border-color:rgba(239,68,68,0.3); font-size:11.5px; padding:3px 8px;">✕ Quitar</button>
          </div>
          <div id="vit-soporte-img-preview-container" style="display:none; text-align:center; padding:8px; background:rgba(0,0,0,0.03); border-radius:8px; border:1px dashed var(--color-border);">
            <img id="vit-soporte-preview-thumb" src="" alt="Miniatura de imagen cargada" style="max-height:130px; max-width:100%; object-fit:contain; border-radius:6px; box-shadow:0 3px 10px rgba(0,0,0,0.15);" />
          </div>
          <div style="display:flex; justify-content:flex-end; width:100%; border-top:1px dashed var(--color-border); padding-top:8px;">
            <button type="button" id="btn-add-another-vit-doc" class="btn btn-secondary btn-sm" style="display:inline-flex; align-items:center; gap:6px; font-size:11.5px; font-weight:600;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:13px;height:13px;"><path d="M12 5v14M5 12h14"/></svg>
              Cargar / Cambiar otro documento
            </button>
          </div>
        </div>
      </div>
    `;

    App.openModal(
      'Cargar Soporte Documental',
      modalBody,
      [
        { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal(true) },
        {
          text: 'Guardar Documento',
          cls: 'btn-success',
          id: 'btn-save-vit-soporte-modal',
          action: async () => {
            if (!pendingBase64 && !hasCurrent) {
              App.showToast('Seleccione un archivo PDF o imagen para cargar.', 'warning');
              return;
            }
            if (!pendingBase64 && hasCurrent) {
              App.markFormClean?.();
              App.closeModal(true);
              return;
            }
            try {
              const res = await API.updateViaticoSoporte(id, pendingBase64);
              App.markFormClean?.();
              App.closeModal(true);
              App.showToast(res.message || 'Soporte documental guardado exitosamente.', 'success');
              await load();
              loadStats();
            } catch (err) {
              App.showToast('Error al guardar documento: ' + err.message, 'error');
            }
          }
        }
      ]
    );

    setTimeout(() => {
      const dropzone = document.getElementById('dropzone-vit-soporte-modal');
      const fileInput = document.getElementById('input-vit-soporte-modal');
      const previewEl = document.getElementById('vit-soporte-modal-preview');
      const previewName = document.getElementById('vit-soporte-preview-name');
      const previewSize = document.getElementById('vit-soporte-preview-size');
      const previewIcon = document.getElementById('vit-soporte-preview-icon');
      const btnRemoveNew = document.getElementById('btn-remove-new-vit-soporte');
      const btnDeleteCurrent = document.getElementById('btn-delete-vit-soporte');
      const btnAddAnother = document.getElementById('btn-add-another-vit-doc');

      if (!dropzone || !fileInput) return;

      dropzone.onclick = () => fileInput.click();
      if (btnAddAnother) {
        btnAddAnother.onclick = () => fileInput.click();
      }

      dropzone.ondragover = (e) => {
        e.preventDefault();
        dropzone.style.borderColor = 'var(--color-primary, #3b82f6)';
        dropzone.style.background = 'rgba(59, 130, 246, 0.08)';
      };

      dropzone.ondragleave = (e) => {
        e.preventDefault();
        dropzone.style.borderColor = 'var(--color-border)';
        dropzone.style.background = 'rgba(255,255,255,0.02)';
      };

      dropzone.ondrop = (e) => {
        e.preventDefault();
        dropzone.style.borderColor = 'var(--color-border)';
        dropzone.style.background = 'rgba(255,255,255,0.02)';
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          handleFile(e.dataTransfer.files[0]);
        }
      };

      fileInput.onchange = (e) => {
        if (e.target.files && e.target.files[0]) {
          handleFile(e.target.files[0]);
        }
      };

      function handleFile(file) {
        if (file.size > 5 * 1024 * 1024) {
          App.showToast('El archivo supera el límite de 5MB. Por favor optimice o comprima el documento.', 'warning');
          return;
        }
        const reader = new FileReader();
        reader.onload = (ev) => {
          pendingBase64 = ev.target.result;
          if (previewEl) {
            previewEl.style.display = 'flex';
            if (previewName) previewName.textContent = file.name;
            if (previewSize) previewSize.textContent = `${(file.size / 1024).toFixed(1)} KB`;
            const isImage = file.type.startsWith('image/');
            if (previewIcon) previewIcon.textContent = file.type.includes('pdf') ? '📕' : '🖼️';

            const thumbContainer = document.getElementById('vit-soporte-img-preview-container');
            const thumbImg = document.getElementById('vit-soporte-preview-thumb');
            if (thumbContainer && thumbImg) {
              if (isImage) {
                thumbImg.src = ev.target.result;
                thumbContainer.style.display = 'block';
              } else {
                thumbImg.src = '';
                thumbContainer.style.display = 'none';
              }
            }
          }
        };
        reader.readAsDataURL(file);
      }

      if (btnRemoveNew) {
        btnRemoveNew.onclick = () => {
          pendingBase64 = null;
          fileInput.value = '';
          if (previewEl) previewEl.style.display = 'none';
          const thumbContainer = document.getElementById('vit-soporte-img-preview-container');
          const thumbImg = document.getElementById('vit-soporte-preview-thumb');
          if (thumbContainer) thumbContainer.style.display = 'none';
          if (thumbImg) thumbImg.src = '';
        };
      }

      if (btnDeleteCurrent) {
        btnDeleteCurrent.onclick = async () => {
          if (!confirm('¿Desea eliminar el soporte documental de este viático?')) return;
          try {
            await API.updateViaticoSoporte(id, null);
            App.markFormClean?.();
            App.closeModal(true);
            App.showToast('Soporte documental eliminado.', 'success');
            await load();
            loadStats();
          } catch (err) {
            App.showToast('Error al eliminar soporte: ' + err.message, 'error');
          }
        };
      }
    }, 50);
  }

  function openView(id) {
    const r = state.data.find(x => x.id === id);
    if (!r) return;

    const initials = getInitials(r.persona);
    const estadoNorm = (r.estado || 'Radicado').toLowerCase();
    const isAprobada = estadoNorm.includes('aprobad');
    const isEjecucion = estadoNorm.includes('ejecuci');
    const isLegalizada = estadoNorm.includes('legaliz') || estadoNorm.includes('finaliz');
    const isRechazada = estadoNorm.includes('rechazad');
    const isAnulada = estadoNorm.includes('anulad');

    let badgeStateClass = 'pill--gold';
    let statusIcon = '📝';
    if (isAprobada) { badgeStateClass = 'pill--emerald'; statusIcon = '✅'; }
    else if (isEjecucion) { badgeStateClass = 'pill--sky'; statusIcon = '🚗'; }
    else if (isLegalizada) { badgeStateClass = 'pill--emerald'; statusIcon = '🏛️'; }
    else if (isRechazada) { badgeStateClass = 'pill--danger'; statusIcon = '❌'; }
    else if (isAnulada) { badgeStateClass = 'pill--danger'; statusIcon = '🚫'; }

    const cleanPersona = sanitizeText(r.persona || 'Servidor Público');
    const cleanCargo = sanitizeText(r.cargo || 'Funcionario');
    const cleanDep = sanitizeText(r.dependencia || 'Gobernación de Boyacá');
    const cleanDestino = sanitizeText(r.destino || 'No especificado');
    const formattedCc = formatCedulaDots(r.documento);
    const radicadoRaw = r.radicado || 'SIN-RADICADO';

    const content = `
      <div class="ficha-wrapper">
        <!-- ─── Hero Viático Header ─── -->
        <div class="ficha-hero">
          <div class="ficha-hero-inner">
            <div class="ficha-avatar-box">
              <div class="ficha-avatar">${escHtml(initials)}</div>
              <div class="ficha-avatar-badge ${isAprobada ? '' : (isRechazada ? 'inactivo' : '')}" title="Estado: ${escHtml(r.estado || 'Pendiente')}"></div>
            </div>
            <div class="ficha-hero-info">
              <h3 class="ficha-hero-name">${escHtml(cleanPersona)}</h3>
              <div class="ficha-hero-sub">
                <span>Cargo: <strong>${escHtml(cleanCargo)}</strong></span>
                <span>•</span>
                <span>C.C.: <strong>${escHtml(formattedCc)}</strong></span>
                ${r.documento ? `
                  <button class="ficha-copy-btn" id="btn-copy-vit-cc" onclick="ViaticosModule.copyFichaText('${escHtml(r.documento)}', 'btn-copy-vit-cc')" title="Copiar Cédula">
                    Copiar
                  </button>
                ` : ''}
              </div>
              <div class="ficha-hero-pills">
                <div class="ficha-hero-pill pill--gold">
                  <span>🏷️ Radicado: <strong>${escHtml(radicadoRaw)}</strong></span>
                  <button class="ficha-copy-btn" id="btn-copy-vit-rad" onclick="ViaticosModule.copyFichaText('${escHtml(radicadoRaw)}', 'btn-copy-vit-rad')" title="Copiar Radicado">
                    <svg style="width:11px;height:11px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                    Copiar
                  </button>
                </div>
                <span class="ficha-hero-pill ${badgeStateClass}">
                  ${statusIcon} ${escHtml(r.estado || 'Pendiente')}
                </span>
                <span class="ficha-hero-pill">
                  📍 ${escHtml(cleanDestino)}
                </span>
                <span class="ficha-hero-pill">
                  🏢 ${escHtml(cleanDep)}
                </span>
              </div>
            </div>
            <div class="ficha-hero-logo-wrap" title="Gobernación de Boyacá">
              <img src="imgs/logoCondor.png" alt="Cóndor — Boyacá" class="ficha-hero-condor logo-light-theme" />
              <img src="imgs/logoCondorBlanco.png" alt="Cóndor — Boyacá" class="ficha-hero-condor logo-dark-theme" />
            </div>
          </div>
        </div>

        <!-- ─── Tabs Navigation ─── -->
        <div class="ficha-tabs">
          <button class="ficha-tab-btn active" data-tab="ficha-comision" onclick="ViaticosModule.switchFichaTab('ficha-comision')">
            <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
            Comisión & Destino
          </button>
          <button class="ficha-tab-btn" data-tab="ficha-liquidacion" onclick="ViaticosModule.switchFichaTab('ficha-liquidacion')">
            <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
            Valores Registrados
          </button>
          <button class="ficha-tab-btn" data-tab="ficha-soporte" onclick="ViaticosModule.switchFichaTab('ficha-soporte')">
            <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            Fechas & Soportes
          </button>
          <button class="ficha-tab-btn" data-tab="ficha-historial" onclick="ViaticosModule.switchFichaTab('ficha-historial', ${r.id})">
            <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            Ciclo de Vida & Historial
          </button>
        </div>

        <!-- ─── Tab 1: Comisión & Destino ─── -->
        <div class="ficha-tab-pane active" id="ficha-comision">
          <div class="ficha-grid">
            <div class="ficha-card ficha-grid--full">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">🎯</div>
                <span class="ficha-card-label">Objeto o Justificación de la Comisión</span>
              </div>
              <div class="ficha-card-val" style="font-weight:600; font-size:1.05rem; line-height:1.5; color:var(--text-primary);">
                ${escHtml(r.motivo || 'No se registró objeto detallado para este desplazamiento.')}
              </div>
              <div class="ficha-card-sub">Finalidad oficial autorizada por la administración departamental</div>
            </div>

            <div class="ficha-card ficha-card--gold">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">📍</div>
                <span class="ficha-card-label">Lugar de Destino</span>
              </div>
              <div class="ficha-card-val" style="font-size:1.15rem; color:var(--color-gold); font-weight:700;">
                ${escHtml(cleanDestino)}
              </div>
              <div class="ficha-card-sub">Modalidad: <strong>${escHtml(r.tipoDestino || 'Nacional')}</strong></div>
            </div>

            <div class="ficha-card">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">📋</div>
                <span class="ficha-card-label">Acto Administrativo / N° Resolución</span>
              </div>
              <div class="ficha-card-val font-mono" style="font-size:1.05rem; font-weight:700;">
                ${r.numeroResolucion ? escHtml(r.numeroResolucion) : '<span style="color:var(--text-muted); font-size:0.95rem;">Pendiente de expedición</span>'}
              </div>
              <div class="ficha-card-sub">Resolución oficial de comisión</div>
            </div>

            <div class="ficha-card">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">🏢</div>
                <span class="ficha-card-label">Dependencia Institucional</span>
              </div>
              <div class="ficha-card-val" style="font-size:0.95rem; font-weight:600;">
                ${escHtml(cleanDep)}
              </div>
              <div class="ficha-card-sub">Área solicitante del trámite</div>
            </div>

            <div class="ficha-card">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">👤</div>
                <span class="ficha-card-label">Servidor Público Solicitante</span>
              </div>
              <div class="ficha-card-val" style="font-size:0.95rem; font-weight:600;">
                ${escHtml(cleanPersona)}
              </div>
              <div class="ficha-card-sub">${escHtml(cleanCargo)} • C.C. ${escHtml(formattedCc)}</div>
            </div>

            ${r.observaciones ? `
            <div class="ficha-card ficha-grid--full">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">📝</div>
                <span class="ficha-card-label">Observaciones y Anotaciones de Trámite</span>
              </div>
              <div class="ficha-card-val" style="font-weight:500; font-size:0.92rem; color:var(--text-secondary);">
                ${escHtml(r.observaciones)}
              </div>
            </div>` : ''}
          </div>
        </div>

        <!-- ─── Tab 2: Valores Registrados ─── -->
        <div class="ficha-tab-pane" id="ficha-liquidacion">
          <div class="ficha-grid">
            <div class="ficha-card ficha-card--featured ficha-grid--full" style="padding:18px 20px;">
              <div class="ficha-card-top">
                <div class="ficha-card-icon" style="background:rgba(0,123,199,0.15); color:var(--color-info); font-size:18px;">💰</div>
                <span class="ficha-card-label" style="font-size:0.8rem;">Valor Total Registrado</span>
              </div>
              <div class="ficha-card-val" style="font-size:1.6rem; font-weight:800; margin:6px 0; color:var(--color-primary-400);">
                ${formatCOP(r.valorTotal)}
              </div>
              <div class="ficha-card-sub" style="font-size:0.85rem;">
                Valor económico total registrado para la comisión oficial
              </div>
            </div>

            <div class="ficha-card ficha-card--emerald">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">💵</div>
                <span class="ficha-card-label">Valor Diario Registrado</span>
              </div>
              <div class="ficha-card-val font-mono" style="font-size:1.2rem; font-weight:700;">
                ${formatCOP(r.valorDiario)}
              </div>
              <div class="ficha-card-sub">Valor unitario reportado por día de comisión</div>
            </div>

            <div class="ficha-card">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">⏱️</div>
                <span class="ficha-card-label">Días Registrados</span>
              </div>
              <div class="ficha-card-val font-mono" style="font-size:1.25rem; font-weight:800;">
                ${r.dias != null ? `${escHtml(String(r.dias))} ${r.dias === 1 ? 'día' : 'días'}` : '—'}
              </div>
              <div class="ficha-card-sub">Duración reportada de la comisión</div>
            </div>

            <div class="ficha-card">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">🏦</div>
                <span class="ficha-card-label">Saldo Presupuestal Secretaría</span>
              </div>
              <div class="ficha-card-val font-mono" style="font-size:1.15rem; font-weight:700;">
                ${r.saldo != null ? formatCOP(r.saldo) : '<span style="color:var(--text-muted); font-size:0.95rem;">No reportado</span>'}
              </div>
              <div class="ficha-card-sub">Disponibilidad presupuestal del rubro</div>
            </div>

            <div class="ficha-card">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">✍️</div>
                <span class="ficha-card-label">Autorizado / Aprobado Por</span>
              </div>
              <div class="ficha-card-val" style="font-size:0.95rem; font-weight:600;">
                ${r.aprobadoPor ? escHtml(r.aprobadoPor) : '<span style="color:var(--text-muted);">En trámite de aprobación</span>'}
              </div>
              <div class="ficha-card-sub">Autoridad o funcionario que aprobó el trámite</div>
            </div>
          </div>
        </div>

        <!-- ─── Tab 3: Fechas & Soportes ─── -->
        <div class="ficha-tab-pane" id="ficha-soporte">
          <div class="ficha-grid">
            <div class="ficha-card">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">🛫</div>
                <span class="ficha-card-label">Fecha de Salida</span>
              </div>
              <div class="ficha-card-val font-mono" style="font-size:1.15rem; font-weight:700;">
                ${escHtml(r.fechaInicio || 'No especificada')}
              </div>
              <div class="ficha-card-sub">Inicio de itinerario oficial</div>
            </div>

            <div class="ficha-card">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">🛬</div>
                <span class="ficha-card-label">Fecha de Retorno</span>
              </div>
              <div class="ficha-card-val font-mono" style="font-size:1.15rem; font-weight:700;">
                ${escHtml(r.fechaFin || 'No especificada')}
              </div>
              <div class="ficha-card-sub">Finalización de actividades en comisión</div>
            </div>

            <div class="ficha-card ficha-grid--full">
              <div class="ficha-card-top">
                <div class="ficha-card-icon">📎</div>
                <span class="ficha-card-label">Soporte Adjunto / Comprobante de Desplazamiento</span>
              </div>
              <div style="margin-top:8px;">
                ${(r.soporte || r.tieneSoporte) ? `
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 16px; background:var(--color-bg-secondary, rgba(0,0,0,0.04)); border:1px solid var(--color-border); border-radius:10px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:10px;">
                      <div style="width:36px; height:36px; border-radius:8px; background:rgba(2,132,199,0.15); color:var(--color-info); display:flex; align-items:center; justify-content:center; font-size:18px;">
                        📄
                      </div>
                      <div>
                        <div style="font-weight:700; font-size:0.95rem; color:var(--text-primary);">Documento de Soporte Registrado</div>
                        <div style="font-size:0.8rem; color:var(--text-muted);">Comprobante institucional adjunto al radicado ${escHtml(radicadoRaw)}</div>
                      </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                      <button type="button" class="btn btn-secondary btn-sm" onclick="ViaticosModule.viewSoporte(${r.id})" style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px; height:14px;"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        Ver Documento
                      </button>
                      ${Auth.canEdit('viaticos') ? `
                      <button type="button" class="btn btn-outline btn-sm" onclick="ViaticosModule.openUploadSoporteModal(${r.id})" style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px; height:14px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                        Reemplazar
                      </button>` : ''}
                    </div>
                  </div>
                ` : `
                  <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; background:rgba(0,0,0,0.02); padding:12px 14px; border-radius:8px; border:1px dashed var(--color-border);">
                    <span style="color:var(--text-muted); font-size:0.9rem;">No cuenta con soporte digitalizado adjunto actualmente.</span>
                    ${Auth.canEdit('viaticos') ? `
                    <button type="button" class="btn btn-gold btn-sm" onclick="ViaticosModule.openUploadSoporteModal(${r.id})" style="font-weight:700; display:inline-flex; align-items:center; gap:6px;">
                      📎 Adjuntar Documento Soporte
                    </button>` : ''}
                  </div>
                `}
              </div>
            </div>
          </div>
        </div>

        <!-- ─── Tab 4: Ciclo de Vida & Historial ─── -->
        <div class="ficha-tab-pane" id="ficha-historial">
          <div id="ficha-historial-content" style="padding: 10px 4px;">
            <div style="text-align:center; padding:20px; color:var(--text-muted);">
              Cargando historial del ciclo de vida...
            </div>
          </div>
        </div>
      </div>
    `;

    const isTerminal = ['Legalizado', 'Rechazado', 'Anulado'].includes(r.estado);
    const actions = [
      { text: 'Cerrar', cls: 'btn-secondary', action: () => App.closeModal() },
    ];
    if (Auth.canEdit('viaticos')) {
      if (!isTerminal) {
        actions.push({
          text: 'Cambiar Estado',
          cls: 'btn-primary',
          action: () => {
            App.closeModal();
            openStatusPicker(id);
          }
        });
        actions.push({
          text: 'Editar Viático',
          cls: 'btn-gold',
          action: () => openEdit(id)
        });
      }
    }

    App.openModal(`Ficha Integral del Viático · ${escHtml(radicadoRaw)}`, content, actions, 'modal-ficha modal-lg');
    const box = document.querySelector('.modal-box');
    if (box) {
      box.classList.add('modal-ficha', 'modal-lg');
      box.style.maxWidth = '900px';
      box.style.width = '92vw';
    }
    const modalBody = document.getElementById('modal-body');
    if (modalBody) {
      modalBody.scrollTop = 0;
    }
  }

  // ─── Acciones de Creación y Edición ───────────────────────────────────────
  function openCreate() {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para registrar viáticos.', 'warning');
      return;
    }
    currentFormIsEdit = false;
    currentFormEditId = null;
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.modalOpen();
    App.openModal('Nuevo Viático Institucional', buildForm(), [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
      { text: 'Continuar →', cls: 'btn-primary btn-wizard-next', action: () => switchFormTab('tab-vit-comision') },
    ], 'modal-form-emp modal-lg');
    const box = document.querySelector('.modal-box');
    if (box) {
      box.classList.add('modal-form-emp', 'modal-lg');
      box.style.maxWidth = '900px';
      box.style.width = '92vw';
    }
    updateViaticosWizardFooter('tab-vit-servidor');
    App.initDatePickers(document.getElementById('modal-body') || document);
    setTimeout(() => {
      initFormHelpers();
      bindServidorLockGuards();
      if (typeof App !== 'undefined') {
        const modalBody = document.getElementById('modal-body');
        if (modalBody) {
          App.initFormUX(modalBody);
          App.refreshFloatingLabels(modalBody);
        }
      }
    }, 50);
  }

  async function openEdit(id) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para editar viáticos.', 'warning');
      return;
    }
    const r = state.data.find(x => x.id === id);
    if (!r) return;

    if (['Legalizado', 'Rechazado', 'Anulado'].includes(r.estado)) {
      App.showToast(`No se puede modificar una comisión en estado "${r.estado}". El proceso administrativo está cerrado.`, 'warning');
      return;
    }

    if (!r.soporte && (r.tieneSoporte || r.tiene_soporte)) {
      try {
        const sup = await API.getViaticoSupport(id);
        if (sup && sup.soporte) r.soporte = sup.soporte;
      } catch (_) {}
    }

    currentFormIsEdit = true;
    currentFormEditId = id;
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.modalOpen();
    App.openModal(`Editar Viático ${r.radicado}`, buildForm(r), [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
      { text: 'Guardar Cambios', cls: 'btn-gold', id: 'vit-save-btn', action: () => saveEdit(id) },
      { text: 'Continuar →', cls: 'btn-primary btn-wizard-next', action: () => switchFormTab('tab-vit-comision') },
    ], 'modal-form-emp modal-lg');
    const box = document.querySelector('.modal-box');
    if (box) {
      box.classList.add('modal-form-emp', 'modal-lg');
      box.style.maxWidth = '900px';
      box.style.width = '92vw';
    }
    updateViaticosWizardFooter('tab-vit-servidor');
    App.initDatePickers(document.getElementById('modal-body') || document);
    setTimeout(() => {
      initFormHelpers(r);
      bindServidorLockGuards();
      if (typeof App !== 'undefined') {
        const modalBody = document.getElementById('modal-body');
        if (modalBody) {
          App.initFormUX(modalBody);
          App.refreshFloatingLabels(modalBody);
        }
      }
    }, 50);
  }

  async function saveCreate() {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para registrar viáticos.', 'warning');
      return;
    }
    const body = readForm();
    if (!body) return;
    const btn = document.getElementById('vit-save-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
    try {
      const res = await API.createViatico(body);
      if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
      if (typeof App !== 'undefined' && App.markFormClean) App.markFormClean();
      App.closeModal(true);
      App.showToast(`Viático creado exitosamente. Radicado: ${res.radicado || ''}`, 'success');
      if (state.activeView === 'years') {
        await loadPackages();
        loadStatsGlobal();
        const yearsContainer = document.getElementById('vit-years-container');
        if (yearsContainer) await renderYearsView(yearsContainer);
      } else if (state.activeView === 'year_packages') {
        await loadPackages();
        loadStatsYear(state.selectedYear);
        const yearPkgsContainer = document.getElementById('vit-year-packages-container');
        if (yearPkgsContainer) await renderYearPackagesView(yearPkgsContainer);
      } else {
        await load();
        loadStats();
      }
    } catch (err) { App.showToast(err.message, 'error'); }
    finally { if (btn) { btn.disabled = false; btn.textContent = 'Crear Viático'; } }
  }

  async function saveEdit(id) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para editar viáticos.', 'warning');
      return;
    }
    const body = readForm();
    if (!body) return;
    const btn = document.getElementById('vit-save-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Actualizando...'; }
    try {
      await API.updateViatico(id, body);
      if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
      if (typeof App !== 'undefined' && App.markFormClean) App.markFormClean();
      App.closeModal(true);
      App.showToast('Viático actualizado exitosamente.', 'success');
      await load();
      loadStats();
    } catch (err) { App.showToast(err.message, 'error'); }
    finally { if (btn) { btn.disabled = false; btn.textContent = 'Actualizar Viático'; } }
  }

  function readForm() {
    const nombre = document.getElementById('vf-nombre')?.value.trim();
    const doc = document.getElementById('vf-doc')?.value.trim();
    const destino = document.getElementById('vf-destino')?.value?.trim();
    const fi = document.getElementById('vf-fi')?.value?.trim();
    const ff = document.getElementById('vf-ff')?.value?.trim() || fi;
    const motivo = document.getElementById('vf-motivo')?.value?.trim();

    if (!nombre) {
      switchFormTab('tab-vit-servidor');
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        App.markFieldInvalid('vf-nombre', 'El nombre del funcionario es requerido.');
      } else {
        App.showToast('El nombre del funcionario es requerido.', 'warning');
      }
      return null;
    }

    if (!doc) {
      switchFormTab('tab-vit-servidor');
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        App.markFieldInvalid('vf-doc', 'El documento de identidad es requerido.');
      } else {
        App.showToast('El documento de identidad es requerido.', 'warning');
      }
      return null;
    }

    if (!destino) {
      switchFormTab('tab-vit-comision');
      const tipoActual = document.querySelector('input[name="vf-tipo-dest"]:checked')?.value || 'Nacional';
      const invalidFieldId = tipoActual === 'Internacional' ? 'vf-pais' : 'vf-depto';
      const msgDest = tipoActual === 'Internacional'
        ? 'Debe seleccionar el país de destino.'
        : 'Debe seleccionar el departamento y municipio de destino.';
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        App.markFieldInvalid(invalidFieldId, msgDest);
      } else {
        App.showToast(msgDest, 'warning');
      }
      return null;
    }

    if (!fi) {
      switchFormTab('tab-vit-comision');
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        App.markFieldInvalid('vf-fi', 'La fecha de inicio de la comisión es requerida.');
      } else {
        App.showToast('La fecha de inicio de la comisión es requerida.', 'warning');
      }
      return null;
    }

    if (fi && ff && new Date(ff) < new Date(fi)) {
      switchFormTab('tab-vit-comision');
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        App.markFieldInvalid('vf-ff', 'La fecha de finalización debe ser posterior o igual a la fecha de inicio.');
      } else {
        App.showToast('La fecha de finalización debe ser posterior o igual a la fecha de inicio.', 'error');
      }
      return null;
    }

    if (!motivo) {
      switchFormTab('tab-vit-comision');
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        App.markFieldInvalid('vf-motivo', 'El motivo de la comisión es requerido.');
      } else {
        App.showToast('El motivo de la comisión es requerido.', 'warning');
      }
      return null;
    }

    const tipoDestino = document.querySelector('input[name="vf-tipo-dest"]:checked')?.value || 'Nacional';

    return {
      persona: nombre,
      documento: document.getElementById('vf-doc')?.value.trim() || '',
      dependencia: document.getElementById('vf-dep')?.value.trim() || '',
      secretaria: document.getElementById('vf-secretaria')?.value.trim() || '',
      cargo: document.getElementById('vf-cargo')?.value.trim() || '',
      codigo: document.getElementById('vf-codigo')?.value.trim() || '',
      grado: document.getElementById('vf-grado')?.value.trim() || '',
      telefono: document.getElementById('vf-telefono')?.value.trim() || '',
      tipoDestino,
      destino,
      motivo,
      fechaInicio: fi,
      fechaFin: ff,
      dias: parseInt(document.getElementById('vf-dias')?.value) || 1,
      valorDiario: cleanMoneyNum(document.getElementById('vf-vdiario')?.value) || 0,
      valorTotal: (function() {
        const v = document.getElementById('vf-vtotal')?.value;
        const parsed = cleanMoneyNum(v);
        return (v !== undefined && v !== null && String(v).trim() !== '' && parsed !== null) ? parsed : null;
      })(),
      pernocta: document.getElementById('vf-pernocta')?.value !== 'false',
      estado: document.getElementById('vf-estado')?.value || 'Radicado',
      observaciones: document.getElementById('vf-obs')?.value.trim() || '',
      numeroResolucion: document.getElementById('vf-resolucion')?.value.trim() || null,
      saldo: (function() {
        const val = document.getElementById('vf-saldo')?.value;
        if (val === undefined || val === null || String(val).trim() === '') return null;
        const num = cleanMoneyNum(val);
        return (num === null || isNaN(num)) ? null : num;
      })(),
      soporte: currentUploadedFile || null,
      id_paquete: (state.activePackage ? state.activePackage.id_paquete : (parseInt(document.getElementById('vf-id-paquete')?.value, 10) || (state.packages && state.packages[0] ? state.packages[0].id_paquete : null))),
    };
  }

  // ─── Modal de Cambio Rápido de Estado (1 Clic) ──────────────────────────────
  const STATUS_CONFIG = [
    {
      id: 'radicado',
      name: 'Radicado',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
      desc: 'Comisión radicada formalmente en espera de autorización',
      cls: 'status-card-opt--pendiente',
    },
    {
      id: 'aprobado',
      name: 'Aprobado',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>',
      desc: 'Viático autorizado y aprobado para desembolso presupuestal',
      cls: 'status-card-opt--aprobada',
    },
    {
      id: 'en_ejecucion',
      name: 'En Ejecución',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
      desc: 'Comisión en curso o desplazamiento activo del servidor público',
      cls: 'status-card-opt--revision',
    },
    {
      id: 'legalizado',
      name: 'Legalizado',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
      desc: 'Comisión cumplida, informe radicado y soportes legalizados',
      cls: 'status-card-opt--finalizada',
    },
    {
      id: 'sin_viatico',
      name: 'Sin Viático',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/></svg>',
      desc: 'Comisión oficial autorizada sin asignación de viáticos monetarios',
      cls: 'status-card-opt--sin-viatico',
    },
    {
      id: 'rechazado',
      name: 'Rechazado',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
      desc: 'Solicitud denegada o no autorizada por la autoridad',
      cls: 'status-card-opt--rechazada',
    },
    {
      id: 'anulado',
      name: 'Anulado',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>',
      desc: 'Acto de comisión cancelado o sin efectos jurídicos',
      cls: 'status-card-opt--rechazada',
    },
  ];

  function openStatusPicker(id) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos de edición para cambiar estados.', 'warning');
      return;
    }
    const r = state.data.find(x => x.id === id);
    if (!r) return;
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.modalOpen();

    const ALLOWED_MAP = {
      'Radicado': ['Aprobado', 'Rechazado', 'Anulado', 'Sin Viático'],
      'Aprobado': ['En Ejecución', 'Rechazado', 'Anulado', 'Sin Viático'],
      'En Ejecución': ['Legalizado', 'Anulado'],
      'Legalizado': [],
      'Rechazado': [],
      'Anulado': [],
      'Sin Viático': ['Aprobado', 'Anulado']
    };
    const currentStatus = r.estado || 'Radicado';
    const allowedNext = ALLOWED_MAP[currentStatus] || [];
    const isTerminal = ['Legalizado', 'Rechazado', 'Anulado'].includes(currentStatus);

    const cardsHtml = STATUS_CONFIG.map(opt => {
      const isCurrent = currentStatus === opt.name;
      const isAllowed = allowedNext.includes(opt.name);
      let btnCls = `status-card-opt ${opt.cls}`;
      let clickAttr = `onclick="ViaticosModule.selectQuickStatus(${r.id}, '${opt.name}')"`;
      let styleExtra = '';

      if (isCurrent) {
        btnCls += ' is-current';
        clickAttr = `onclick="App.showToast('La comisión ya se encuentra en estado ${opt.name}.', 'info')"`;
      } else if (!isAllowed) {
        btnCls += ' is-disabled';
        styleExtra = 'opacity:0.38; cursor:not-allowed; filter:grayscale(0.65);';
        let reason = `No se permite saltar de ${currentStatus} a ${opt.name}.`;
        if (currentStatus === 'Radicado' && opt.name === 'Legalizado') {
          reason = 'Una comisión radicada debe ser Aprobada y puesta En Ejecución antes de Legalizarse.';
        } else if (currentStatus === 'Radicado' && opt.name === 'En Ejecución') {
          reason = 'Una comisión debe ser Aprobada antes de iniciar En Ejecución.';
        } else if (currentStatus === 'Aprobado' && opt.name === 'Legalizado') {
          reason = 'Una comisión aprobada debe iniciar En Ejecución antes de proceder a la legalización.';
        } else if (isTerminal) {
          reason = `El proceso administrativo está cerrado (${currentStatus}).`;
        }
        clickAttr = `onclick="App.showToast('${reason}', 'warning')"`;
      }

      return `
        <button type="button" class="${btnCls}" style="${styleExtra}" ${clickAttr} title="${!isCurrent && isAllowed ? `Transición permitida · Marcar como ${opt.name}` : `Marcar como ${opt.name}`}">
          <div class="status-opt-icon">
            ${opt.icon}
            ${!isCurrent && isAllowed ? '<span class="status-allowed-dot" title="Transición permitida" aria-label="Permitido"></span>' : ''}
          </div>
          <div class="status-opt-info">
            <div class="status-opt-title-row">
              <span class="status-opt-name">${opt.name}</span>
              ${isCurrent ? '<span class="status-current-badge">Estado actual</span>' : ''}
            </div>
            <span class="status-opt-desc">${opt.desc}</span>
          </div>
          <div class="status-opt-arrow">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
          </div>
        </button>`;
    }).join('');

    const bodyHtml = `
      <div class="status-picker-container">
        <div class="status-picker-hero">
          <div class="status-picker-hero-top">
            <span class="status-picker-rad">🏷️ ${escHtml(r.radicado)}</span>
            <span class="badge ${badgeClass(r.estado)}">${escHtml(r.estado)}</span>
          </div>
          <div class="status-picker-person">${escHtml(r.persona)}</div>
          <div class="status-picker-tags">
            <span class="status-picker-tag" title="${escHtml(r.destino || 'Destino no especificado')}">
              <span aria-hidden="true">📍</span>
              <span class="status-picker-tag-text">${escHtml(r.destino || 'Destino no especificado')}</span>
            </span>
            <span class="status-picker-tag">
              <span aria-hidden="true">📅</span>
              <span class="status-picker-tag-text">${escHtml(r.fechaInicio || '—')} (${r.dias != null ? `${r.dias} días` : 'N/D'})</span>
            </span>
            <span class="status-picker-tag status-picker-tag--money">
              <span aria-hidden="true">💰</span>
              <span class="status-picker-tag-text">${formatCOP(r.valorTotal)}</span>
            </span>
          </div>
        </div>

        ${isTerminal ? `
          <div style="background:rgba(239, 68, 68, 0.08); border:1px solid rgba(239, 68, 68, 0.3); border-radius:8px; padding:12px; margin-bottom:12px; color:#b91c1c; font-size:0.875rem;">
            🔒 <strong>Proceso Cerrado:</strong> Esta comisión se encuentra en estado terminal <strong>${escHtml(currentStatus)}</strong>. No se admiten cambios de estado ni doble legalización.
          </div>
        ` : ''}

        <div class="status-picker-section-label">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          <span>${isTerminal ? 'Ciclo de vida completado:' : 'Transiciones normativas permitidas para esta solicitud:'}</span>
        </div>

        <div class="status-cards-grid">
          ${cardsHtml}
        </div>

        ${!isTerminal ? `
          <div class="form-group floating-group ${r.observaciones ? 'is-floated' : ''}" style="margin-top:var(--space-2);">
            <input id="quick-status-obs" class="form-input form-input--no-icon" placeholder=" " value="${escHtml(r.observaciones || '')}" />
            <label class="form-label" for="quick-status-obs">Observación / Justificación de la Transición (Obligatoria para Rechazo o Anulación)</label>
          </div>
        ` : ''}
      </div>`;

    App.openModal('Gestión Rápida de Estado', bodyHtml, [
      { text: 'Cerrar', cls: 'btn-secondary', action: () => App.closeModal() },
    ]);
    if (typeof App !== 'undefined') {
      const modalBody = document.getElementById('modal-body');
      if (App.initFormUX) App.initFormUX(modalBody);
      if (App.refreshFloatingLabels) App.refreshFloatingLabels(modalBody);
    }
  }

  async function selectQuickStatus(id, newStatus) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para modificar el estado de viáticos.', 'warning');
      return;
    }
    const r = state.data.find(x => x.id === id);
    if (!r) return;

    if (['Legalizado', 'Rechazado', 'Anulado'].includes(r.estado)) {
      App.showToast(`No se puede modificar una comisión en estado "${r.estado}". El proceso administrativo está cerrado.`, 'warning');
      return;
    }

    const obs = document.getElementById('quick-status-obs')?.value.trim();
    if ((newStatus === 'Rechazado' || newStatus === 'Anulado') && !obs) {
      App.showToast(`Para marcar como "${newStatus}" es obligatorio suministrar una justificación u observación.`, 'warning');
      document.getElementById('quick-status-obs')?.focus();
      return;
    }

    try {
      await API.updateViaticoStatus(id, newStatus, obs);
      if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
      App.closeModal();
      App.showToast(`Estado de viático actualizado a "${newStatus}".`, 'success');
      await load();
      loadStats();
    } catch (err) {
      App.showToast(err.message || 'Error al cambiar estado.', 'error');
    }
  }

  function getPackagesByYear() {
    const pkgs = state.packages || [];
    const map = {};
    (state.years || []).forEach(yObj => {
      const y = typeof yObj === 'object' ? parseInt(yObj.anio, 10) : parseInt(yObj, 10);
      if (y && !map[y]) map[y] = [];
    });
    pkgs.forEach(p => {
      const y = parseInt(p.anio) || 2026;
      if (!map[y]) map[y] = [];
      map[y].push(p);
    });
    const sortedYears = Object.keys(map).map(Number).sort((a, b) => b - a);
    return { map, sortedYears };
  }

  function loadStats() {
    if (state.activeView === 'years') {
      loadStatsGlobal();
    } else if (state.activeView === 'year_packages') {
      loadStatsYear(state.selectedYear);
    } else if (state.activePackage && state.activePackage.id_paquete) {
      loadStatsPackage(state.activePackage.id_paquete);
    }
  }

  function renderStatCards5(data = {}) {
    const total = parseInt(data.total, 10) || 0;
    const aprobadas = parseInt(data.aprobadas, 10) || 0;
    const pendientes = parseInt(data.pendientes, 10) || 0;
    const valorAprobado = Math.round(parseFloat(data.valor_aprobado) || 0);
    const destinos = data.total_destinos !== undefined && data.total_destinos !== null
      ? (typeof data.total_destinos === 'number' ? data.total_destinos.toLocaleString('es-CO') : data.total_destinos)
      : '0';

    return `
      <div class="stat-card db-glass-card stat-card--gold">
        <div class="stat-icon stat-icon--gold">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
        </div>
        <div class="stat-info">
          <span class="stat-value">${total.toLocaleString('es-CO')}</span>
          <span class="stat-label">TOTAL SOLICITUDES</span>
        </div>
      </div>

      <div class="stat-card db-glass-card stat-card--green">
        <div class="stat-icon stat-icon--green">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>
        </div>
        <div class="stat-info">
          <span class="stat-value">${aprobadas.toLocaleString('es-CO')}</span>
          <span class="stat-label">VIÁTICOS APROBADOS</span>
        </div>
      </div>

      <div class="stat-card db-glass-card stat-card--orange">
        <div class="stat-icon stat-icon--orange">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        </div>
        <div class="stat-info">
          <span class="stat-value">${pendientes.toLocaleString('es-CO')}</span>
          <span class="stat-label">EN TRÁMITE / PENDIENTE</span>
        </div>
      </div>

      <div class="stat-card db-glass-card stat-card--blue">
        <div class="stat-icon stat-icon--blue">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        </div>
        <div class="stat-info">
          <span class="stat-value">${valorAprobado.toLocaleString('es-CO')}</span>
          <span class="stat-label">VALOR TOTAL REGISTRADO</span>
        </div>
      </div>

      <div class="stat-card db-glass-card stat-card--purple">
        <div class="stat-icon stat-icon--purple">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        </div>
        <div class="stat-info">
          <span class="stat-value">${destinos}</span>
          <span class="stat-label">DESTINOS ASIGNADOS</span>
        </div>
      </div>
    `;
  }

  // ─── Ranking y Consolidado Interactivo de Servidores (Global y Anual) ─────────
  const rankingState = {
    global: {
      page: 1,
      limit: 10,
      q: '',
      dependencia: '',
      orden: 'viajes_desc',
      total: 0,
      totalPages: 1,
      data: [],
      searchTimer: null
    },
    year: {
      year: null,
      page: 1,
      limit: 10,
      q: '',
      dependencia: '',
      orden: 'viajes_desc',
      total: 0,
      totalPages: 1,
      data: [],
      searchTimer: null
    }
  };

  function renderRankingSkeletonRows(count = 5) {
    return Array.from({ length: count }, (_, idx) => `
      <tr class="skeleton-row" aria-hidden="true" style="animation-delay: ${idx * 0.05}s">
        <td style="text-align:center;"><div class="skeleton" style="width:24px;height:16px;margin:auto;border-radius:4px;"></div></td>
        <td>
          <div class="skeleton-user-cell">
            <div class="skeleton skeleton-avatar" aria-hidden="true"></div>
            <div class="skeleton-text-group">
              <div class="skeleton skeleton-line skeleton-line--title" style="width:${idx % 2 === 0 ? '70%' : '60%'};height:14px;border-radius:4px;"></div>
              <div class="skeleton skeleton-line" style="width:40%;height:11px;border-radius:4px;"></div>
            </div>
          </div>
        </td>
        <td><div class="skeleton skeleton-line" style="width:60%;height:14px;border-radius:4px;"></div></td>
        <td style="text-align:center;"><div class="skeleton skeleton-badge" style="width:70px;height:22px;margin:auto;"></div></td>
        <td style="text-align:right;"><div class="skeleton skeleton-line" style="width:80px;height:14px;margin-left:auto;border-radius:4px;"></div></td>
        <td style="text-align:right;"><div class="skeleton skeleton-line" style="width:95px;height:16px;margin-left:auto;border-radius:4px;"></div></td>
      </tr>
    `).join('');
  }

  function renderRankingRows(scope) {
    const st = rankingState[scope];
    if (!st || !st.data || !st.data.length) {
      return `
        <tr>
          <td colspan="6">
            <div class="empty-state" style="padding:var(--space-8) var(--space-4); text-align:center;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:40px;height:40px;color:var(--text-muted);margin:0 auto var(--space-2);display:block;">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
              <span class="empty-state-title" style="font-weight:600;font-size:1rem;color:var(--text-primary);display:block;">No se encontraron servidores públicos</span>
              <span class="empty-state-desc" style="font-size:0.875rem;color:var(--text-muted);display:block;margin-top:4px;">No hay registros de comisiones o viáticos que coincidan con los filtros aplicados.</span>
            </div>
          </td>
        </tr>
      `;
    }

    return st.data.map(row => `
      <tr>
        <td style="font-weight:700; color:var(--text-muted); text-align:center;">${row.ranking}</td>
        <td>
          <div class="user-table-cell">
            <span class="td-primary" title="${escHtml(row.funcionario)}">${escHtml(row.funcionario)}</span>
            <span class="user-table-cc font-mono">${row.documento && row.documento !== '—' ? `C.C. ${escHtml(row.documento)}` : '—'}</span>
          </div>
        </td>
        <td title="${escHtml(row.dependencia)}">
          <span style="font-size:0.875rem; color:var(--text-secondary); font-weight:500;">
            ${escHtml(row.dependencia || 'GOBERNACIÓN DE BOYACÁ')}
          </span>
        </td>
        <td style="text-align:center;">
          <span class="badge badge-primary font-mono" style="font-weight:700; font-size:0.85rem; padding:4px 10px;">
            ${parseInt(row.total_viajes, 10).toLocaleString('es-CO')} ${parseInt(row.total_viajes, 10) === 1 ? 'viaje' : 'viajes'}
          </span>
        </td>
        <td style="text-align:right; font-family:var(--font-mono); font-size:0.875rem; color:var(--text-secondary);">
          ${row.promedio_por_viaje_formatted || (typeof formatCOP === 'function' ? formatCOP(row.promedio_por_viaje) : '$ ' + (row.promedio_por_viaje || 0).toLocaleString('es-CO'))}
        </td>
        <td class="td-currency" style="text-align:right; font-family:var(--font-mono); font-weight:700; font-size:0.95rem; color:var(--color-green-dark, #15803d);">
          ${row.total_valor_registrado_formatted || (typeof formatCOP === 'function' ? formatCOP(row.total_valor_registrado) : '$ ' + (row.total_valor_registrado || 0).toLocaleString('es-CO'))}
        </td>
      </tr>
    `).join('');
  }

  function renderRankingPagination(scope) {
    const el = document.getElementById(`vit-${scope}-ranking-pagination`);
    if (!el) return;
    const st = rankingState[scope];
    if (!st) return;

    el.innerHTML = `
      <span class="pagination-info">Mostrando ${st.data.length} de ${st.total.toLocaleString('es-CO')}</span>
      <div class="pagination-btns">
        <button 
          type="button" 
          class="page-btn" 
          onclick="ViaticosModule.loadRanking('${scope}', ${st.page - 1})" 
          ${st.page <= 1 ? 'disabled' : ''} 
          title="Página anterior" 
          aria-label="Página anterior"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span class="page-btn active">${st.page}</span>
        <span style="color:var(--text-muted);font-size:var(--text-sm)">/ ${st.totalPages}</span>
        <button 
          type="button" 
          class="page-btn" 
          onclick="ViaticosModule.loadRanking('${scope}', ${st.page + 1})" 
          ${st.page >= st.totalPages ? 'disabled' : ''} 
          title="Página siguiente" 
          aria-label="Página siguiente"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>
    `;
  }

  async function loadRanking(scope = 'global', targetPage = null, yearOverride = null) {
    const st = rankingState[scope];
    if (!st) return;

    if (targetPage !== null) st.page = Math.max(1, parseInt(targetPage, 10));
    if (scope === 'year' && yearOverride) st.year = yearOverride;

    const tbody = document.getElementById(`vit-${scope}-ranking-tbody`);
    if (tbody) {
      tbody.innerHTML = renderRankingSkeletonRows(st.limit || 10);
    }

    try {
      const params = {
        page: st.page,
        limit: st.limit,
        orden: st.orden || 'viajes_desc'
      };
      if (st.q && st.q.trim()) params.q = st.q.trim();
      if (st.dependencia && st.dependencia.trim()) params.dependencia = st.dependencia.trim();
      if (scope === 'year' && st.year) params.anio = st.year;

      const res = await API.getViaticosRankingFuncionarios(params);
      st.data = res.data || [];
      st.total = res.total || 0;
      st.totalPages = res.totalPages || 1;
      st.page = res.page || 1;

      if (tbody) {
        tbody.removeAttribute('role');
        tbody.removeAttribute('aria-busy');
        tbody.innerHTML = renderRankingRows(scope);
      }
      renderRankingPagination(scope);

      const countEl = document.getElementById(`vit-${scope}-ranking-count`);
      if (countEl) {
        countEl.textContent = `${st.total.toLocaleString('es-CO')} servidores`;
      }
    } catch (err) {
      console.error(`[ViaticosModule] Error al cargar ranking (${scope}):`, err);
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--color-danger, #ef4444);padding:var(--space-4);">Error al consultar datos del consolidado.</td></tr>`;
      }
    }
  }

  async function loadRankingDependencias(scope = 'global', year = null) {
    const sel = document.getElementById(`vit-${scope}-ranking-dep`);
    if (!sel) return;
    try {
      const params = {};
      if (scope === 'year' && year) params.anio = year;
      const res = await API.getViaticosDependencias(params);
      const deps = res?.data || [];
      const currentVal = rankingState[scope].dependencia || '';
      const totalViajes = deps.reduce((sum, d) => sum + (d.total || 0), 0);

      sel.innerHTML = `
        <option value="">TODAS LAS DEPENDENCIAS (${totalViajes.toLocaleString('es-CO')})</option>
        ${deps.map(d => {
          const isSelected = currentVal === d.dependencia || (currentVal && d.dependencia.toLowerCase().trim() === currentVal.toLowerCase().trim());
          return `<option value="${escHtml(d.dependencia)}" ${isSelected ? 'selected' : ''}>${escHtml(d.dependencia)} (${d.total.toLocaleString('es-CO')})</option>`;
        }).join('')}
      `;
    } catch (err) {
      console.warn(`[ViaticosModule] Error al cargar dependencias para ranking (${scope}):`, err);
      sel.innerHTML = '<option value="">TODAS LAS DEPENDENCIAS</option>';
    }
  }

  function onRankingSearchInput(scope, value) {
    const st = rankingState[scope];
    if (!st) return;
    st.q = value || '';
    if (st.searchTimer) clearTimeout(st.searchTimer);
    st.searchTimer = setTimeout(() => {
      loadRanking(scope, 1);
    }, 300);
  }

  function onRankingFilterChange(scope, field, value) {
    const st = rankingState[scope];
    if (!st) return;
    st[field] = value || '';
    loadRanking(scope, 1);
  }

  function clearRankingFilters(scope) {
    const st = rankingState[scope];
    if (!st) return;
    st.q = '';
    st.dependencia = '';
    st.orden = 'viajes_desc';
    st.page = 1;

    const qInput = document.getElementById(`vit-${scope}-ranking-q`);
    if (qInput) qInput.value = '';
    const depSel = document.getElementById(`vit-${scope}-ranking-dep`);
    if (depSel) depSel.value = '';
    const ordenSel = document.getElementById(`vit-${scope}-ranking-orden`);
    if (ordenSel) ordenSel.value = 'viajes_desc';

    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(document.getElementById(`vit-${scope}-ranking-container`));
    }

    loadRanking(scope, 1);
  }

  function changeRankingLimit(scope, newLimit) {
    const st = rankingState[scope];
    if (!st) return;
    st.limit = parseInt(newLimit, 10) || 10;
    loadRanking(scope, 1);
  }

  async function exportRankingExcel(scope = 'global') {
    const st = rankingState[scope];
    if (!st) return;
    try {
      App.showToast('Generando reporte Excel del consolidado...', 'info');
      const params = {
        page: 1,
        limit: 10000,
        orden: st.orden || 'viajes_desc'
      };
      if (st.q && st.q.trim()) params.q = st.q.trim();
      if (st.dependencia && st.dependencia.trim()) params.dependencia = st.dependencia.trim();
      if (scope === 'year' && st.year) params.anio = st.year;

      const res = await API.getViaticosRankingFuncionarios(params);
      const list = res.data || [];

      if (!list.length) {
        App.showToast('No hay datos para exportar con los filtros seleccionados.', 'warning');
        return;
      }

      if (typeof XLSX === 'undefined') {
        App.showToast('Librería Excel no disponible en esta sesión.', 'error');
        return;
      }

      const rows = list.map(item => ({
        '#': item.ranking,
        'Servidor Público': item.funcionario,
        'Cédula': item.documento,
        'Dependencia': item.dependencia,
        'Viajes Registrados': item.total_viajes,
        'Promedio por Viaje (COP)': item.promedio_por_viaje,
        'Total Viáticos Registrados (COP)': item.total_valor_registrado
      }));

      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      const sheetName = scope === 'year' ? `Consolidado ${st.year}` : 'Consolidado General';
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
      const filename = scope === 'year'
        ? `Consolidado_Viaticos_Servidores_${st.year}.xlsx`
        : `Consolidado_General_Viaticos_Servidores.xlsx`;
      XLSX.writeFile(wb, filename);
      App.showToast('Consolidado descargado exitosamente en Excel.', 'success');
    } catch (err) {
      console.error('[ViaticosModule] Error al exportar consolidado:', err);
      App.showToast('Error al exportar consolidado: ' + err.message, 'error');
    }
  }

  async function initRankingSection(containerId, options = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const scope = options.scope || 'global';
    const st = rankingState[scope];
    if (scope === 'year' && options.year) {
      st.year = options.year;
    }

    const title = options.title || (scope === 'year'
      ? `Consolidado de Comisiones y Viáticos — Vigencia Fiscal ${options.year}`
      : 'Consolidado de Comisiones y Viáticos Registrados por Servidor');
    const subtitle = options.subtitle || (scope === 'year'
      ? `Estadísticas descriptivas de frecuencia de viajes y valores acumulados para el año ${options.year}`
      : 'Estadísticas descriptivas de frecuencia de viajes y valores acumulados de viáticos reportados');
    const placeholder = scope === 'year'
      ? `Buscar en Año ${options.year} por funcionario o cédula...`
      : 'Buscar funcionario, cédula...';

    container.innerHTML = `
      <div id="vit-${scope}-ranking-container" style="margin-top:var(--space-6);">
        <!-- Filtros del Consolidado (Estilo Registro de Viáticos) -->
        <div class="filters-card" style="margin-bottom:var(--space-4);">
          <div class="filters-row">
            <div class="filter-group" style="flex:2; min-width:220px;">
              <label class="filter-label" for="vit-${scope}-ranking-q">${escHtml(placeholder)}</label>
              <input 
                id="vit-${scope}-ranking-q" 
                class="filter-input" 
                value="${escHtml(st.q || '')}"
                placeholder="${escHtml(placeholder)}" 
                oninput="ViaticosModule.onRankingSearchInput('${scope}', this.value)" 
                onkeypress="if(event.key==='Enter')ViaticosModule.loadRanking('${scope}', 1)" 
              />
            </div>
            <div class="filter-group" style="flex:1.5; min-width:200px;">
              <label class="filter-label" for="vit-${scope}-ranking-dep">Dependencia</label>
              <select 
                id="vit-${scope}-ranking-dep" 
                class="filter-select" 
                onchange="ViaticosModule.onRankingFilterChange('${scope}', 'dependencia', this.value)" 
                title="Filtrar por dependencia institucional"
              >
                <option value="">Cargando dependencias...</option>
              </select>
            </div>
            <div class="filter-group" style="flex:1.2; min-width:180px;">
              <label class="filter-label" for="vit-${scope}-ranking-orden">Ordenar por</label>
              <select 
                id="vit-${scope}-ranking-orden" 
                class="filter-select" 
                onchange="ViaticosModule.onRankingFilterChange('${scope}', 'orden', this.value)" 
                title="Criterio de ordenamiento"
              >
                <option value="viajes_desc" ${st.orden === 'viajes_desc' ? 'selected' : ''}>Mayor frecuencia de viajes</option>
                <option value="viajes_asc" ${st.orden === 'viajes_asc' ? 'selected' : ''}>Menor frecuencia de viajes</option>
                <option value="valor_desc" ${st.orden === 'valor_desc' ? 'selected' : ''}>Mayor valor total viáticos</option>
                <option value="valor_asc" ${st.orden === 'valor_asc' ? 'selected' : ''}>Menor valor total viáticos</option>
                <option value="nombre_asc" ${st.orden === 'nombre_asc' ? 'selected' : ''}>Nombre (A - Z)</option>
                <option value="nombre_desc" ${st.orden === 'nombre_desc' ? 'selected' : ''}>Nombre (Z - A)</option>
              </select>
            </div>
            <div class="filters-actions-wrap" style="display:flex; gap:8px; align-items:flex-end;">
              <button 
                type="button" 
                class="btn-filter-clear" 
                onclick="ViaticosModule.clearRankingFilters('${scope}')" 
                title="Restablecer filtros del consolidado" 
                aria-label="Limpiar filtros"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;flex-shrink:0;">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                  <path d="M3 3v5h5"/>
                </svg>
                <span>Limpiar</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Tabla del Consolidado (Estilo Registro de Viáticos) -->
        <div class="table-card">
          <div class="table-header">
            <div>
              <span class="table-title" style="display:flex; align-items:center; gap:8px;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px;color:var(--color-primary-400);"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                ${escHtml(title)}
              </span>
              <div style="font-size:0.8rem; color:var(--text-muted); margin-top:2px;">
                ${escHtml(subtitle)}
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
              <button 
                type="button" 
                class="btn-action-icon-download" 
                onclick="ViaticosModule.exportRankingExcel('${scope}')" 
                title="Descargar este consolidado en formato Excel (.xlsx)" 
                aria-label="Descargar consolidado en Excel"
                style="width:34px; height:34px;"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
              </button>
              <span class="table-count" id="vit-${scope}-ranking-count">
                <span class="skeleton" style="width:100px;height:14px;border-radius:4px;display:inline-block;" aria-hidden="true"></span>
              </span>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:52px; text-align:center;">#</th>
                  <th>Servidor Público</th>
                  <th>Dependencia</th>
                  <th style="text-align:center;">Viajes Registrados</th>
                  <th style="text-align:right;">Promedio / Viaje</th>
                  <th style="text-align:right;">Total Viáticos Registrados</th>
                </tr>
              </thead>
              <tbody id="vit-${scope}-ranking-tbody" role="progressbar" aria-busy="true">
                ${renderRankingSkeletonRows(st.limit || 10)}
              </tbody>
            </table>
          </div>
          <div class="pagination" id="vit-${scope}-ranking-pagination"></div>
        </div>
      </div>
    `;

    if (typeof App !== 'undefined') {
      App.initFormUX(container);
      App.refreshFloatingLabels(container);
    }

    loadRankingDependencias(scope, options.year || null);
    await loadRanking(scope, st.page || 1, options.year || null);
  }

  function loadStatsGlobal() {
    API.getViaticosStats().then(s => {
      const strip = document.getElementById('vit-stats-strip');
      if (strip) strip.innerHTML = renderStatCards5(s);
    }).catch(() => {});

    initRankingSection('vit-travelers-ranking-section', {
      scope: 'global',
      title: 'Consolidado General de Comisiones y Viáticos por Servidor',
      subtitle: 'Estadísticas descriptivas de frecuencia de viajes y valores acumulados de viáticos reportados en toda la institución'
    });
  }

  function loadStatsYear(year) {
    const strip = document.getElementById('vit-year-stats-strip');
    if (!strip) return;
    const yearPkgs = (state.packages || []).filter(p => parseInt(p.anio, 10) === parseInt(year, 10));
    const totalViaticos = yearPkgs.reduce((acc, p) => acc + (parseInt(p.total_viaticos, 10) || 0), 0);
    const aprobadas = yearPkgs.reduce((acc, p) => acc + (parseInt(p.aprobadas, 10) || 0), 0);
    const pendientes = yearPkgs.reduce((acc, p) => acc + (parseInt(p.pendientes, 10) || 0), 0);
    const totalAprobado = yearPkgs.reduce((acc, p) => acc + (parseFloat(p.valor_aprobado || p.total_aprobado) || 0), 0);

    const render = (s) => {
      if (!document.getElementById('vit-year-stats-strip')) return;
      document.getElementById('vit-year-stats-strip').innerHTML = renderStatCards5({
        total: s.total ?? totalViaticos,
        aprobadas: s.aprobadas ?? aprobadas,
        pendientes: s.pendientes ?? pendientes,
        valor_aprobado: s.valor_aprobado ?? totalAprobado,
        total_destinos: s.total_destinos ?? (yearPkgs.length ? '-' : 0)
      });
    };

    render({ total: totalViaticos, aprobadas, pendientes, valor_aprobado: totalAprobado });

    API.getViaticosStats({ anio: year }).then(s => {
      render(s);
    }).catch(() => {});

    initRankingSection('vit-year-travelers-ranking', {
      scope: 'year',
      year: year,
      title: `Consolidado de Comisiones y Viáticos — Vigencia Fiscal ${year}`,
      subtitle: `Estadísticas descriptivas de frecuencia de viajes y valores acumulados de viáticos reportados para el año fiscal ${year}`
    });
  }

  function loadStatsPackage(id_paquete) {
    const pkgStrip = document.getElementById('vit-pkg-stats-strip');
    if (!pkgStrip) return;
    const pkg = (state.packages || []).find(p => parseInt(p.id_paquete, 10) === parseInt(id_paquete, 10));
    if (pkg) {
      pkgStrip.innerHTML = renderStatCards5({
        total: pkg.total_viaticos || 0,
        aprobadas: pkg.aprobadas || 0,
        pendientes: pkg.pendientes || 0,
        valor_aprobado: pkg.valor_aprobado || 0,
        total_destinos: '-'
      });
    }
    API.getViaticosStats({ id_paquete }).then(ps => {
      if (document.getElementById('vit-pkg-stats-strip')) {
        document.getElementById('vit-pkg-stats-strip').innerHTML = renderStatCards5(ps);
      }
    }).catch(() => {});
  }

    // ─── Carga Dinámica de Dependencias del Paquete con Números Oficiales ──────────
  async function loadPackageDependencias(id_paquete) {
    const sel = document.getElementById('vit-dependencia');
    if (!sel) return;
    try {
      const res = await API.getViaticosDependencias({ id_paquete });
      const deps = res?.data || [];
      const currentVal = state.filters.dependencia || '';
      const totalViaticos = deps.reduce((sum, d) => sum + (d.total || 0), 0);

      if (!deps.length) {
        sel.innerHTML = '<option value="">TODAS LAS DEPENDENCIAS (0)</option>';
        return;
      }

      sel.innerHTML = `
        <option value="">TODAS LAS DEPENDENCIAS (${totalViaticos.toLocaleString('es-CO')})</option>
        ${deps.map(d => {
          const isSelected = currentVal === d.dependencia ||
            (currentVal && d.dependencia.toLowerCase().trim() === currentVal.toLowerCase().trim());
          return `<option value="${escHtml(d.dependencia)}" ${isSelected ? 'selected' : ''}>${escHtml(d.dependencia)} (${d.total.toLocaleString('es-CO')})</option>`;
        }).join('')}
      `;
    } catch (err) {
      console.warn('Error al cargar dependencias del paquete:', err);
      sel.innerHTML = '<option value="">TODAS LAS DEPENDENCIAS</option>';
    }
  }

  async function loadYears() {
    try {
      const res = await API.getViaticosAnios();
      state.years = Array.isArray(res) ? res : (res.data || []);
      return state.years;
    } catch (err) {
      console.warn('[ViaticosModule] Error al cargar vigencias anuales:', err);
      return [];
    }
  }

  async function loadPackages() {
    try {
      const pkgs = await API.getViaticosPaquetes();
      state.packages = pkgs || [];
      return state.packages;
    } catch (err) {
      console.error('[ViaticosModule] Error al cargar paquetes:', err);
      App.showToast('Error al cargar paquetes de viáticos: ' + err.message, 'error');
      return [];
    }
  }

  function confirmDelete(id, nombre) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para eliminar viáticos.', 'warning');
      return;
    }
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.danger();
    App.openModal('Confirmar Eliminación', `<p style="color:var(--text-secondary)">¿Eliminar el viático de <strong style="color:var(--text-primary)">${nombre}</strong>?</p>`, [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
      { text: 'Eliminar', cls: 'btn-danger', action: async () => {
        try {
          await API.deleteViatico(id);
          if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
          App.closeModal();
          App.showToast('Viático eliminado.', 'success');
          await load();
          loadStats();
          loadPackages();
        }
        catch (err) { App.showToast(err.message, 'error'); }
      }},
    ]);
  }

  let vitSearchDebounce = null;
  function onSearchInput(val) {
    clearTimeout(vitSearchDebounce);
    vitSearchDebounce = setTimeout(() => {
      applyFilters();
    }, 300);
  }

  function applyFilters() {
    state.page = 1;
    const dep = document.getElementById('vit-dependencia')?.value || '';
    state.filters = {
      q: document.getElementById('vit-q')?.value.trim() || '',
      estado: document.getElementById('vit-estado')?.value || '',
      dependencia: (dep && dep !== 'Todas' && dep !== 'Todos') ? dep : '',
    };
    if (state.activePackage && state.activePackage.id_paquete) {
      state.filters.id_paquete = state.activePackage.id_paquete;
    }
    load();
  }
  function clearFilters() {
    ['vit-q', 'vit-estado'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    const depEl = document.getElementById('vit-dependencia');
    if (depEl) depEl.value = '';
    state.filters = {};
    state.advancedFilters = {};
    updateAdvFilterBadge();
    if (state.activePackage && state.activePackage.id_paquete) {
      state.filters.id_paquete = state.activePackage.id_paquete;
    }
    state.page = 1;
    load();
    if (typeof App !== 'undefined') {
      App.refreshFloatingLabels(mainContainer || document);
    }
  }
  function goPage(p) { if (p < 1 || p > state.totalPages) return; state.page = p; load(); }

  // ─── Dropdown de Opciones Secundarias ─────────────────────────────────────────
  function toggleActionsDropdown(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('vit-dropdown-menu');
    const toggleBtn = document.getElementById('vit-dropdown-toggle');
    if (!menu || !toggleBtn) return;
    const isHidden = menu.hasAttribute('hidden');
    if (isHidden) {
      menu.removeAttribute('hidden');
      toggleBtn.setAttribute('aria-expanded', 'true');
      const wrap = menu.closest('.actions-dropdown-wrap');
      if (wrap) wrap.classList.add('is-open');
      wrap?.closest('.module-header-card')?.classList.add('has-open-dropdown');
      const firstItem = menu.querySelector('.actions-dropdown-item');
      if (firstItem) firstItem.focus();
    } else {
      closeActionsDropdown();
    }
  }

  function closeActionsDropdown() {
    const menu = document.getElementById('vit-dropdown-menu');
    const toggleBtn = document.getElementById('vit-dropdown-toggle');
    if (menu) menu.setAttribute('hidden', '');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', 'false');
      toggleBtn.focus();
    }
    const wrap = menu?.closest('.actions-dropdown-wrap');
    if (wrap) wrap.classList.remove('is-open');
    wrap?.closest('.module-header-card')?.classList.remove('has-open-dropdown');
  }

  function handleDropdownKeydown(event) {
    if (event.key === 'Escape') {
      closeActionsDropdown();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      const menu = document.getElementById('vit-dropdown-menu');
      if (menu && menu.hasAttribute('hidden')) {
        toggleActionsDropdown(event);
      } else if (menu) {
        const first = menu.querySelector('.actions-dropdown-item');
        if (first) first.focus();
      }
    }
  }

  function bindDropdownOutsideClick() {
    document.addEventListener('click', (e) => {
      const wrap = document.querySelector('.actions-dropdown-wrap');
      const menu = document.getElementById('vit-dropdown-menu');
      if (menu && !menu.hasAttribute('hidden') && wrap && !wrap.contains(e.target)) {
        menu.setAttribute('hidden', '');
        const toggleBtn = document.getElementById('vit-dropdown-toggle');
        if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
      }

      const dropApr = document.getElementById('vf-aprobado-autocomplete-list');
      if (dropApr && dropApr.style.display !== 'none') {
        const wrapApr = dropApr.closest('.autocomplete-wrapper');
        if (!wrapApr || !wrapApr.contains(e.target)) {
          dropApr.style.display = 'none';
          dropApr.innerHTML = '';
        }
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const menu = document.getElementById('vit-dropdown-menu');
        if (menu && !menu.hasAttribute('hidden')) {
          closeActionsDropdown();
        }
      }
    });
  }

  // ─── Control de Vistas Jerárquicas y Sincronización con Historial del Navegador ───
  function updateViaticosHash(replace = false) {
    let target = 'viaticos';
    if (state.activeView === 'detail' && state.activePackage) {
      target += `?year=${state.activePackage.anio}&pkg=${state.activePackage.id_paquete}`;
    } else if (state.activeView === 'year_packages' && state.selectedYear) {
      target += `?year=${state.selectedYear}`;
    }
    const current = (window.location.hash || '').replace(/^#\/?/, '').trim();
    if (current !== target) {
      if (replace && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', `#${target}`);
      } else if (window.history && window.history.pushState) {
        window.history.pushState(null, '', `#${target}`);
      } else {
        window.location.hash = target;
      }
    }
  }

  function syncStateFromURL(options = {}) {
    const hash = (window.location.hash || '').replace(/^#\/?/, '').trim();
    const [mod, query] = hash.split('?');
    if (mod !== 'viaticos') return false;
    const params = new URLSearchParams(query || '');
    const yearParam = options.year || params.get('year');
    const pkgParam = options.pkg || params.get('pkg');

    if (pkgParam) {
      const pkgId = parseInt(pkgParam, 10);
      const pkg = (state.packages || []).find(p => p.id_paquete === pkgId);
      if (pkg) {
        state.activeView = 'detail';
        state.activePackage = pkg;
        state.selectedYear = pkg.anio;
        state.filters = { id_paquete: pkg.id_paquete };
        state.page = 1;
        return true;
      }
    }
    if (yearParam) {
      state.activeView = 'year_packages';
      state.selectedYear = parseInt(yearParam, 10);
      state.activePackage = null;
      state.filters = {};
      state.page = 1;
      return true;
    }
    state.activeView = 'years';
    state.selectedYear = null;
    state.activePackage = null;
    state.filters = {};
    state.page = 1;
    return true;
  }

  async function enterYear(year) {
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.navClick();
    state.activeView = 'year_packages';
    state.selectedYear = parseInt(year, 10);
    state.activePackage = null;
    state.filters = {};
    state.page = 1;
    updateViaticosHash(false);
    await renderCurrentView();
  }

  async function backToYears() {
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.navClick();
    state.activeView = 'years';
    state.selectedYear = null;
    state.activePackage = null;
    state.filters = {};
    state.page = 1;
    updateViaticosHash(false);
    await renderCurrentView();
  }

  async function enterPackage(id_paquete) {
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.navClick();
    const pkg = state.packages.find(p => p.id_paquete === id_paquete);
    if (!pkg) {
      App.showToast('No se encontró el paquete seleccionado.', 'error');
      return;
    }
    state.activeView = 'detail';
    state.activePackage = pkg;
    state.selectedYear = pkg.anio;
    state.page = 1;
    state.filters = { id_paquete: pkg.id_paquete };
    updateViaticosHash(false);
    await renderCurrentView();
  }

  async function backToYearPackages() {
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.navClick();
    state.activeView = 'year_packages';
    if (!state.selectedYear && state.activePackage) {
      state.selectedYear = state.activePackage.anio;
    }
    state.activePackage = null;
    state.filters = {};
    state.page = 1;
    updateViaticosHash(false);
    await renderCurrentView();
  }

  async function backToPackages() {
    if (state.selectedYear) {
      await backToYearPackages();
    } else {
      await backToYears();
    }
  }

  // ─── Vista de Años (Histórico Anual) ──────────────────────────────────────────
  async function renderYearsView(container) {
    container.innerHTML = `
      <div class="viaticos-pkg-section">
        <div class="viaticos-pkg-section-header">
          <h2 class="viaticos-pkg-section-title">Histórico Anual de Viáticos</h2>
          <span class="viaticos-pkg-section-badge" id="vit-years-badge-count">Cargando...</span>
        </div>
        <div class="viaticos-pkg-grid" id="vit-years-grid">
          ${Array.from({ length: 4 }).map(() => `
            <div class="viaticos-pkg-card" style="opacity:0.6;">
              <div class="skeleton skeleton-line" style="width:50%;height:18px;margin-bottom:12px;"></div>
              <div class="skeleton skeleton-line" style="width:80%;height:14px;margin-bottom:8px;"></div>
              <div class="skeleton skeleton-line" style="width:60%;height:12px;margin-bottom:20px;"></div>
              <div class="skeleton skeleton-line" style="width:100%;height:44px;border-radius:10px;"></div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    await loadYears();
    const packages = await loadPackages();
    const grid = document.getElementById('vit-years-grid');
    const badge = document.getElementById('vit-years-badge-count');
    const { map, sortedYears } = getPackagesByYear();

    if (badge) badge.textContent = `${sortedYears.length} ${sortedYears.length === 1 ? 'año registrado' : 'años registrados'}`;
    if (!grid) return;

    const cardsHtml = sortedYears.map(year => {
      const yearPkgs = map[year] || [];
      const totalViaticos = yearPkgs.reduce((acc, p) => acc + (parseInt(p.total_viaticos) || 0), 0);
      const pendientes = yearPkgs.reduce((acc, p) => acc + (parseInt(p.pendientes) || 0), 0);
      const totalAprobado = yearPkgs.reduce((acc, p) => acc + (parseFloat(p.valor_aprobado || p.total_aprobado) || 0), 0);

      const pctTramitado = totalViaticos > 0 
        ? Math.round(((totalViaticos - pendientes) / totalViaticos) * 100) 
        : 100;
      const progressColor = getProgressColor(pctTramitado);

      const humanDesc = yearPkgs.length === 1
        ? '1 ejecución presupuestal activa en esta vigencia fiscal'
        : (yearPkgs.length > 1
            ? `${yearPkgs.length} ejecuciones presupuestales activas en esta vigencia fiscal`
            : 'Sin ejecuciones presupuestales registradas en esta vigencia');

      return `
        <div class="viaticos-pkg-card viaticos-year-card" role="button" tabindex="0" onclick="ViaticosModule.enterYear(${year})" onkeydown="if(event.key==='Enter')ViaticosModule.enterYear(${year})">
          <div class="viaticos-year-card-body">
            <div class="viaticos-pkg-card-top">
              <div class="viaticos-year-clean-icon" title="Vigencia Fiscal ${year}">
                <svg viewBox="0 0 24 24" fill="none" stroke="#914169" stroke-width="2.2" style="width:34px;height:34px;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
              </div>
              <span class="viaticos-year-hero-num">${year}</span>
            </div>

            <div class="viaticos-year-title-block">
              <span class="viaticos-year-subheading">VIGENCIA FISCAL</span>
              <h3 class="viaticos-pkg-name">Año ${year}</h3>
            </div>

            <div class="viaticos-pkg-desc" title="${humanDesc}">
              ${humanDesc}
            </div>

            <div class="viaticos-pkg-stats">
              <div class="viaticos-pkg-stat-item">
                <span class="viaticos-pkg-stat-val">${totalViaticos.toLocaleString('es-CO')}</span>
                <span class="viaticos-pkg-stat-lbl">Viáticos</span>
              </div>
              <div class="viaticos-pkg-stat-divider" aria-hidden="true"></div>
              <div class="viaticos-pkg-stat-item">
                <span class="viaticos-pkg-stat-val is-pending">${pendientes.toLocaleString('es-CO')}</span>
                <span class="viaticos-pkg-stat-lbl">Pendientes</span>
              </div>
              <div class="viaticos-pkg-stat-divider" aria-hidden="true"></div>
              <div class="viaticos-pkg-stat-item">
                <span class="viaticos-pkg-stat-val is-approved" title="${formatCOP(totalAprobado)}">${formatCOP(totalAprobado)}</span>
                <span class="viaticos-pkg-stat-lbl">Aprobado</span>
              </div>
            </div>

            <div class="viaticos-year-progress-wrap">
              <div class="viaticos-year-progress-header">
                <span>Avance de trámite</span>
                <span class="viaticos-year-pct" style="color: ${progressColor};">${pctTramitado} %</span>
              </div>
              <div class="viaticos-year-progress-track">
                <div class="viaticos-year-progress-bar" style="width: ${pctTramitado}%; background: ${progressColor};"></div>
              </div>
            </div>
          </div>

          <div class="viaticos-pkg-actions" onclick="event.stopPropagation()">
            <div style="display:inline-flex; align-items:center; gap:6px;">
              ${Auth.canEdit('viaticos') ? `
                <button
                  type="button"
                  class="btn-action-edit"
                  onclick="event.stopPropagation(); ViaticosModule.openEditYearModal(${year});"
                  title="Editar Histórico Anual ${year}"
                  aria-label="Editar Histórico Anual ${year}"
                  style="width:36px; height:36px; border-radius:10px; border:1px solid rgba(245,158,11,0.28); background:rgba(245,158,11,0.08); color:#d97706; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; transition:all 0.2s ease; flex-shrink:0;"
                  onmouseover="this.style.background='rgba(245,158,11,0.18)'; this.style.borderColor='#d97706'; this.style.transform='scale(1.06)';"
                  onmouseout="this.style.background='rgba(245,158,11,0.08)'; this.style.borderColor='rgba(245,158,11,0.28)'; this.style.transform='scale(1)';"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="width:16px;height:16px;"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
              ` : ''}
              ${yearPkgs.length === 0 && Auth.canEdit('viaticos') ? `
                <button
                  type="button"
                  class="btn-action-delete"
                  onclick="event.stopPropagation(); ViaticosModule.confirmDeleteYear(${year});"
                  title="Eliminar Histórico Anual ${year} (Sin ejecuciones)"
                  aria-label="Eliminar Histórico Anual ${year}"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                </button>
              ` : `
                <div class="viaticos-pkg-exec-count" style="display:inline-flex; align-items:center; gap:6px; color:#1D8096; font-weight:700; font-size:12.5px; white-space:nowrap; flex-shrink:0;" title="${yearPkgs.length} ${yearPkgs.length === 1 ? 'ejecución presupuestal' : 'ejecuciones presupuestales'}">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="width:16px;height:16px;flex-shrink:0;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                  <span style="white-space:nowrap;">${yearPkgs.length} ${yearPkgs.length === 1 ? 'ejecución' : 'ejecuciones'}</span>
                </div>
              `}
            </div>
            <button
              type="button"
              class="viaticos-pkg-btn-enter viaticos-btn-olive"
              onclick="ViaticosModule.enterYear(${year})"
              title="Ver ejecuciones de ${year}"
              aria-label="Ver ejecuciones de ${year}"
              style="white-space:nowrap; flex-shrink:0;"
            >
              <span style="white-space:nowrap;">Ver ejecuciones</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="btn-arrow-icon" style="width:14px;height:14px;flex-shrink:0;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
            </button>
          </div>
        </div>
      `;
    }).join('');

    const addCardHtml = `
      <div class="viaticos-pkg-card-add" role="button" tabindex="0" onclick="ViaticosModule.openCreateYearModal()" onkeydown="if(event.key==='Enter')ViaticosModule.openCreateYearModal()" title="Agregar nuevo histórico anual de viáticos">
        <div class="viaticos-pkg-add-circle">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="width:26px;height:26px;"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
        </div>
        <div class="viaticos-pkg-add-title">Agregar uno nuevo</div>
        <div class="viaticos-pkg-add-desc">Crea un nuevo histórico anual de viáticos</div>
      </div>
    `;

    grid.innerHTML = cardsHtml + (Auth.canEdit('viaticos') ? addCardHtml : '');
  }

  // ─── Vista de Carpetas de un Año Específico ──────────────────────────────────
  async function renderYearPackagesView(container) {
    const year = state.selectedYear;

    // Estado inicial de carga Skeleton para las ejecuciones presupuestales del año
    container.innerHTML = `
      <div class="viaticos-pkg-section">
        <div class="viaticos-pkg-section-header">
          <h2 class="viaticos-pkg-section-title">Ejecuciones Presupuestales</h2>
          <span class="viaticos-pkg-section-badge" id="vit-year-pkgs-badge"><span class="skeleton" style="width:80px;height:14px;border-radius:4px;display:inline-block;" aria-hidden="true"></span></span>
        </div>
        <div class="viaticos-pkg-grid" id="vit-year-pkgs-grid">
          ${Array.from({ length: 4 }).map(() => `
            <div class="viaticos-pkg-card viaticos-folder-card" style="opacity:0.75;">
              <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
                <div class="skeleton" style="width:36px;height:36px;border-radius:8px;"></div>
                <div class="skeleton skeleton-line skeleton-line--title" style="width:60%;height:18px;margin-bottom:0;"></div>
              </div>
              <div class="skeleton skeleton-line" style="width:40%;height:12px;margin-bottom:16px;"></div>
              <div class="skeleton skeleton-line" style="width:100%;height:48px;border-radius:8px;"></div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    const packages = await loadPackages();
    const yearPkgs = packages.filter(p => p.anio === year);

    const badge = document.getElementById('vit-year-pkgs-badge');
    if (badge) badge.textContent = `${yearPkgs.length} ${yearPkgs.length === 1 ? 'ejecución registrada' : 'ejecuciones registradas'}`;

    const grid = document.getElementById('vit-year-pkgs-grid');
    if (!grid) return;

    const cardsHtml = yearPkgs.map(pkg => {
      const totalViaticos = parseInt(pkg.total_viaticos, 10) || 0;
      const pendientes = parseInt(pkg.pendientes, 10) || 0;
      const tramitados = Math.max(0, totalViaticos - pendientes);
      const pctTramitado = totalViaticos > 0 
        ? Math.round((tramitados / totalViaticos) * 100) 
        : 100;
      const progressColor = getProgressColor(pctTramitado);
      const fileName = pkg.archivo_origen || `${pkg.nombre}.xlsx`;
      const descSubtitle = `Vigencia fiscal ${pkg.anio} en curso`;

      return `
      <div class="viaticos-pkg-card viaticos-folder-card" role="button" tabindex="0" onclick="ViaticosModule.enterPackage(${pkg.id_paquete})" onkeydown="if(event.key==='Enter')ViaticosModule.enterPackage(${pkg.id_paquete})">
        <div class="viaticos-folder-card-body">
          <div class="viaticos-folder-header-row" style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
            <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
              <div class="viaticos-folder-hero-icon" title="Archivo Excel / ${escHtml(pkg.nombre)}">
                <svg viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:36px;height:36px;">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="9" y1="15" x2="15" y2="15"></line>
                  <line x1="9" y1="11" x2="11" y2="11"></line>
                  <line x1="9" y1="18" x2="13" y2="18"></line>
                </svg>
              </div>
              <h3 class="viaticos-pkg-name" title="${escHtml(pkg.nombre)}">${escHtml(pkg.nombre)}</h3>
            </div>
            ${(pkg.presupuesto_inicial != null && Number(pkg.presupuesto_inicial) > 0) ? `
              <div class="viaticos-presupuesto-badge" title="Presupuesto Asignado: ${pkg.presupuesto_inicial_formatted || ('$ ' + Number(pkg.presupuesto_inicial).toLocaleString('es-CO'))}" style="display:inline-flex; align-items:center; gap:4px; padding:3px 9px; border-radius:12px; background:rgba(22, 163, 74, 0.09); border:1px solid rgba(22, 163, 74, 0.22); color:#15803d; font-size:11.5px; font-weight:800; white-space:nowrap; flex-shrink:0;">
                <span style="font-size:11px;">💰</span> ${pkg.presupuesto_inicial_formatted || ('$ ' + Number(pkg.presupuesto_inicial).toLocaleString('es-CO'))}
              </div>
            ` : ''}
          </div>

          <div class="viaticos-folder-subtitle">
            ${descSubtitle}
          </div>

          <div class="viaticos-pkg-stats">
            <div class="viaticos-pkg-stat-item">
              <span class="viaticos-pkg-stat-val">${totalViaticos.toLocaleString('es-CO')}</span>
              <span class="viaticos-pkg-stat-lbl">Viáticos</span>
            </div>
            <div class="viaticos-pkg-stat-divider" aria-hidden="true"></div>
            <div class="viaticos-pkg-stat-item">
              <span class="viaticos-pkg-stat-val ${pendientes > 0 ? 'is-pending' : 'is-zero'}">${pendientes.toLocaleString('es-CO')}</span>
              <span class="viaticos-pkg-stat-lbl">${pendientes === 0 ? 'Al Día' : 'Pendientes'}</span>
            </div>
            <div class="viaticos-pkg-stat-divider" aria-hidden="true"></div>
            <div class="viaticos-pkg-stat-item">
              <span class="viaticos-pkg-stat-val is-approved" title="${pkg.valor_aprobado_formatted || '$ 0'}">${pkg.valor_aprobado_formatted || '$ 0'}</span>
              <span class="viaticos-pkg-stat-lbl">Aprobado</span>
            </div>
          </div>

          <div class="viaticos-folder-file-center" title="Archivo Excel fuente: ${escHtml(fileName)}">
            <span class="viaticos-folder-file-ext">XLSX</span>
            <span class="viaticos-folder-file-name">${escHtml(fileName)}</span>
          </div>

          <div class="viaticos-year-progress-wrap viaticos-folder-progress-wrap">
            <div class="viaticos-year-progress-header">
              <span>Avance de trámite</span>
              <span class="viaticos-year-pct" style="color: ${progressColor};">${pctTramitado}%</span>
            </div>
            <div class="viaticos-year-progress-track">
              <div class="viaticos-year-progress-bar" style="width: ${pctTramitado}%; background: ${progressColor};"></div>
            </div>
          </div>
        </div>

        <!-- Acciones en la base (Botones circulares según diseño del sistema) -->
        <div class="viaticos-pkg-actions" onclick="event.stopPropagation()">
          <div class="viaticos-pkg-action-group-left">
            ${Auth.canEdit('viaticos') ? `
            <button
              type="button"
              class="btn-action-edit"
              onclick="ViaticosModule.openEditPackageModal(${pkg.id_paquete})"
              title="Editar nombre, año o archivo fuente"
              aria-label="Editar ${escHtml(pkg.nombre)}"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>` : ''}
            <button
              type="button"
              class="btn-action-download"
              onclick="ViaticosModule.exportExcelPackage(${pkg.id_paquete})"
              title="Descargar este archivo Excel (.xlsx)"
              aria-label="Descargar ${escHtml(pkg.nombre)}"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
            </button>
            ${Auth.canEdit('viaticos') ? `
            <button
              type="button"
              class="btn-action-delete"
              onclick="ViaticosModule.confirmDeletePackage(${pkg.id_paquete}, '${escHtml(pkg.nombre)}')"
              title="Eliminar esta carpeta y sus viáticos"
              aria-label="Eliminar ${escHtml(pkg.nombre)}"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
            </button>` : ''}
          </div>

          <button
            type="button"
            class="viaticos-pkg-btn-enter viaticos-btn-olive"
            onclick="ViaticosModule.enterPackage(${pkg.id_paquete})"
            title="Entrar a ver los viáticos de este Excel"
            aria-label="Entrar a ${escHtml(pkg.nombre)}"
          >
            <span>Entrar</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="btn-arrow-icon" style="width:15px;height:15px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </button>
        </div>
      </div>
      `;
    }).join('');

    const addCardHtml = `
      <div class="viaticos-pkg-card-add" role="button" tabindex="0" onclick="ViaticosModule.openCreatePackageModal(${year})" onkeydown="if(event.key==='Enter')ViaticosModule.openCreatePackageModal(${year})" title="Agregar nuevo archivo Excel a la vigencia ${year}">
        <div class="viaticos-pkg-add-circle">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="width:26px;height:26px;"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
        </div>
        <div class="viaticos-pkg-add-title">Agregar a ${year}</div>
        <div class="viaticos-pkg-add-desc">Sube un archivo Excel para el año ${year} o crea una nueva ejecución presupuestal</div>
      </div>
    `;

    grid.innerHTML = cardsHtml + (Auth.canEdit('viaticos') ? addCardHtml : '');
  }

  // ─── Enrutador Principal de Vistas ───────────────────────────────────────────
  async function renderCurrentView() {
    const root = mainContainer || document.getElementById('main-content') || document.querySelector('.main-content');
    if (!root) return;

    if (state.activeView === 'years') {
      root.innerHTML = `
        <div class="module-enter" id="vit-root-years">
          <!-- Encabezado General del Módulo Viáticos (Gobernación de Boyacá) -->
          <div class="module-header-card viaticos-header-hero">
            <div class="module-header-info">
              <div class="module-header-brand">
                <img src="imgs/logoCondor.png" alt="Escudo Gobernación de Boyacá" class="module-header-logo logo-light-theme" />
                <img src="imgs/logoCondorBlanco.png" alt="Escudo Gobernación de Boyacá" class="module-header-logo logo-dark-theme" />
                <span class="module-header-brand-text">Gobernación de Boyacá</span>
              </div>
              <h1 class="module-hero-title">Viáticos</h1>
              <p class="module-hero-desc">Gestión de solicitudes, comisiones y aprobaciones de viáticos de la Gobernación de Boyacá</p>
            </div>
            ${Auth.canEdit('viaticos') ? `
            <div class="module-header-actions">
              <button
                type="button"
                class="btn-action-icon-add"
                onclick="ViaticosModule.openCreateYearModal()"
                id="btn-nuevo-historico-anio"
                title="Nuevo Histórico"
                aria-label="Crear nuevo histórico anual de viáticos"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                <span class="btn-action-add-label">Nuevo Histórico</span>
              </button>
            </div>` : ''}
          </div>

          <!-- Estadísticas Globales (5 Tarjetas Glassmorphism Idénticas al Dashboard) -->
          <div id="vit-stats-strip" class="stats-grid" style="grid-template-columns:repeat(5, minmax(0, 1fr));margin-bottom:var(--space-5);width:100%;">
            ${renderStatsSkeletons(5)}
          </div>

          <!-- Contenedor del Histórico Anual -->
          <div id="vit-years-container"></div>

          <!-- Ranking y Estadísticas de Comisiones por Funcionario -->
          <div id="vit-travelers-ranking-section"></div>
        </div>
      `;

      bindDropdownOutsideClick();
      await loadPackages();
      loadStatsGlobal();
      const yearsContainer = document.getElementById('vit-years-container');
      if (yearsContainer) {
        await renderYearsView(yearsContainer);
      }
    } else if (state.activeView === 'year_packages') {
      const year = state.selectedYear;
      root.innerHTML = `
        <div class="module-enter" id="vit-root-year-packages">
          <!-- Cabecera de la Vigencia Seleccionada (Submódulo Año) -->
          <div class="module-header-card viaticos-header-hero">
            <div class="module-header-info">
              <button type="button" class="btn-back-pill" onclick="ViaticosModule.backToYears()" title="Volver a Años">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:14px;height:14px;"><polyline points="15 18 9 12 15 6"></polyline></svg>
                <span>Volver a Años</span>
              </button>
              <h1 class="module-hero-title">Año ${year}</h1>
              <p class="module-hero-desc">
                Gestión de carpetas, ejecuciones presupuestales y comisiones de servicio para el año fiscal ${year} de la Gobernación de Boyacá.
              </p>
            </div>

            <div class="module-header-actions">
              <!-- Dropdown de Acciones de Excel para este Año -->
              <div class="actions-dropdown-wrap">
                <button
                  type="button"
                  class="btn-action-icon-menu"
                  id="vit-dropdown-toggle"
                  aria-haspopup="true"
                  aria-expanded="false"
                  aria-controls="vit-dropdown-menu"
                  onclick="ViaticosModule.toggleActionsDropdown(event)"
                  onkeydown="ViaticosModule.handleDropdownKeydown(event)"
                  title="Acciones de Excel para la Vigencia ${year}"
                  aria-label="Acciones de Excel para la Vigencia ${year}"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="5" r="1.5"></circle>
                    <circle cx="12" cy="12" r="1.5"></circle>
                    <circle cx="12" cy="19" r="1.5"></circle>
                  </svg>
                </button>
                <div
                  class="actions-dropdown-menu"
                  id="vit-dropdown-menu"
                  role="menu"
                  aria-labelledby="vit-dropdown-toggle"
                  hidden
                >
                  ${Auth.canEdit('viaticos') ? `
                  <button
                    type="button"
                    class="actions-dropdown-item"
                    role="menuitem"
                    tabindex="-1"
                    onclick="ViaticosModule.closeActionsDropdown(); ViaticosModule.openEditYearModal(${year});"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                    <div>
                      <strong>Editar Histórico Anual</strong>
                      <small>Modificar año o descripción de la vigencia fiscal ${year}</small>
                    </div>
                  </button>
                  <button
                    type="button"
                    class="actions-dropdown-item"
                    role="menuitem"
                    tabindex="-1"
                    onclick="ViaticosModule.closeActionsDropdown(); ViaticosModule.openCreatePackageModal(${year});"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                    <div>
                      <strong>Cargar Archivo Excel</strong>
                      <small>Importar una nueva ejecución presupuestal a ${year}</small>
                    </div>
                  </button>` : ''}
                  <button
                    type="button"
                    class="actions-dropdown-item"
                    role="menuitem"
                    tabindex="-1"
                    onclick="ViaticosModule.closeActionsDropdown(); ViaticosModule.exportExcelYear(${year});"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                    <div>
                      <strong>Descargar Todas las Ejecuciones (.zip)</strong>
                      <small>Carpeta "Año ${year}" con todos los archivos Excel</small>
                    </div>
                  </button>
                  <button
                    type="button"
                    class="actions-dropdown-item"
                    role="menuitem"
                    tabindex="-1"
                    onclick="ViaticosModule.closeActionsDropdown(); ViaticosModule.downloadOfficialTemplate();"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
                    <div>
                      <strong>Descargar Plantilla Oficial</strong>
                      <small>Formato oficial institucional (.xlsx)</small>
                    </div>
                  </button>
                  <button
                    type="button"
                    class="actions-dropdown-item"
                    role="menuitem"
                    tabindex="-1"
                    onclick="ViaticosModule.closeActionsDropdown(); if (typeof DashboardPDF !== 'undefined') DashboardPDF.confirmExportPDF('viaticos');"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                    <div>
                      <strong>Exportar Informe en PDF</strong>
                      <small>Generar informe oficial de viáticos en PDF</small>
                    </div>
                  </button>
                  ${Auth.canEdit('viaticos') ? `
                  <button
                    type="button"
                    class="actions-dropdown-item text-danger"
                    role="menuitem"
                    tabindex="-1"
                    onclick="ViaticosModule.closeActionsDropdown(); ViaticosModule.confirmDeleteYear(${year});"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                    <div>
                      <strong style="color:#dc2626;">Eliminar Vigencia Fiscal ${year}</strong>
                      <small>Eliminar esta vigencia y todas sus ejecuciones</small>
                    </div>
                  </button>` : ''}
                </div>
              </div>

              <!-- Botón rápido para descargar carpeta ZIP del año -->
              <button
                type="button"
                class="btn-action-icon-download"
                onclick="ViaticosModule.exportExcelYear(${year})"
                title="Descargar carpeta con todas las ejecuciones del Año ${year} (ZIP)"
                aria-label="Descargar carpeta con todas las ejecuciones del Año ${year}"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
              </button>
            </div>
          </div>

          <!-- Estadísticas Específicas de este Año Fiscal (5 Tarjetas Glassmorphism) -->
          <div id="vit-year-stats-strip" class="stats-grid" style="grid-template-columns:repeat(5, minmax(0, 1fr));margin-bottom:var(--space-5);width:100%;">
            ${renderStatsSkeletons(5)}
          </div>

          <!-- Contenedor de Carpetas del Año -->
          <div id="vit-year-packages-container"></div>

          <!-- Consolidado de Comisiones del Año por Funcionario -->
          <div id="vit-year-travelers-ranking"></div>
        </div>
      `;

      bindDropdownOutsideClick();
      loadStatsYear(year);
      const yearPkgsContainer = document.getElementById('vit-year-packages-container');
      if (yearPkgsContainer) {
        await renderYearPackagesView(yearPkgsContainer);
      }
    } else {
      // ─── Vista Detalle del Paquete / Carpeta ───
      const pkg = state.activePackage;
      if (!pkg) {
        await backToYears();
        return;
      }

      root.innerHTML = `
        <div class="module-enter" id="vit-root-detail">
          <!-- Cabecera de la Carpeta / Ejecución Presupuestal Seleccionada -->
          <div class="module-header-card viaticos-header-hero">
            <div class="module-header-info">
              <button type="button" class="btn-back-pill" onclick="ViaticosModule.backToYearPackages()" title="Volver a las carpetas del año ${pkg.anio}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:14px;height:14px;"><polyline points="15 18 9 12 15 6"></polyline></svg>
                <span>Volver a Ejecuciones (${pkg.anio})</span>
              </button>
              <h1 class="module-hero-title" title="${escHtml(pkg.nombre)}">${escHtml(pkg.nombre)}</h1>
              <p class="module-hero-desc">
                Registros de solicitudes y comisiones del archivo <strong>${escHtml(pkg.archivo_origen || pkg.nombre)}</strong> en la Vigencia Fiscal ${pkg.anio}.
              </p>
            </div>

            <div class="module-header-actions">
              <button
                type="button"
                class="btn-action-icon-download"
                onclick="ViaticosModule.exportExcelPackage(${pkg.id_paquete})"
                title="Descargar registros de este archivo Excel"
                aria-label="Descargar registros de este archivo Excel"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
              </button>
              ${Auth.canEdit('viaticos') ? `
              <button
                type="button"
                class="btn-action-icon-delete"
                onclick="ViaticosModule.confirmDeletePackage(${pkg.id_paquete}, '${escHtml(pkg.nombre)}')"
                title="Eliminar esta ejecución presupuestal y sus registros"
                aria-label="Eliminar esta ejecución presupuestal"
              >
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  <line x1="10" y1="11" x2="10" y2="17"></line>
                  <line x1="14" y1="11" x2="14" y2="17"></line>
                </svg>
                <span class="btn-action-delete-label">Eliminar Ejecución</span>
              </button>` : ''}
              ${Auth.canEdit('viaticos') ? `
              <button
                type="button"
                class="btn-action-icon-add"
                onclick="ViaticosModule.openCreate()"
                id="btn-nuevo-viatico"
                title="Nuevo Viático"
                aria-label="Crear viático en esta vigencia"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                <span class="btn-action-add-label">Nuevo Viático</span>
              </button>` : ''}
            </div>
          </div>

          <!-- Estadísticas Específicas ÚNICAMENTE de esta Vigencia / Paquete (5 Tarjetas Glassmorphism) -->
          <div id="vit-pkg-stats-strip" class="stats-grid" style="grid-template-columns:repeat(5, minmax(0, 1fr));margin-bottom:var(--space-5);width:100%;">
            ${renderStatsSkeletons(5)}
          </div>

          <!-- Filtros de Búsqueda para este Paquete -->
          <div class="filters-card">
            <div class="filters-row">
              <div class="filter-group" style="flex:2">
                <label class="filter-label">Buscar en ${escHtml(pkg.nombre)}</label>
                <input id="vit-q" class="filter-input" placeholder="Nombre, cédula, destino..." oninput="ViaticosModule.onSearchInput(this.value)" onkeypress="if(event.key==='Enter')ViaticosModule.applyFilters()" />
              </div>
              <div class="filter-group" style="flex:1.5">
                <label class="filter-label">Dependencia</label>
                <select id="vit-dependencia" class="filter-select" onchange="ViaticosModule.applyFilters()" title="Filtrar por dependencia institucional">
                  <option value="">Cargando dependencias...</option>
                </select>
              </div>
              <div class="filter-group">
                <label class="filter-label">Estado</label>
                <select id="vit-estado" class="filter-select" onchange="ViaticosModule.applyFilters()">
                  ${ESTADOS.map(s => `<option value="${s === 'Todos' ? '' : s}">${s === 'Todos' ? 'TODOS' : s}</option>`).join('')}
                </select>
              </div>
              <div class="filters-actions-wrap" style="display:flex; gap:8px; align-items:flex-end;">
                <button type="button" id="vit-btn-adv-filter" class="btn-filter-adv ${getActiveFiltersCount() > 0 ? 'btn-filter-active' : ''}" onclick="ViaticosModule.openAdvancedFiltersModal()" title="Abrir panel de filtros avanzados" aria-label="Filtros avanzados">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="width:15px;height:15px;flex-shrink:0;">
                    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
                  </svg>
                  <span>Filtros</span>
                  <span class="filter-count-badge" id="vit-adv-filter-count" style="${getActiveFiltersCount() > 0 ? '' : 'display:none;'}">${getActiveFiltersCount()}</span>
                </button>
                <button type="button" class="btn-filter-clear" onclick="ViaticosModule.clearFilters()" title="Restablecer todos los filtros" aria-label="Limpiar filtros">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;flex-shrink:0;">
                    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                    <path d="M3 3v5h5"/>
                  </svg>
                  <span>Limpiar</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Tabla de Registros del Paquete -->
          <div class="table-card">
            <div class="table-header">
              <span class="table-title">Registro de Viáticos</span>
              <span class="table-count" id="vit-count"><span class="skeleton" style="width:110px;height:14px;border-radius:4px;display:inline-block;" aria-hidden="true"></span></span>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr>
                  <th>Radicado</th><th>Servidor Público</th><th>Dependencia</th><th>Destino</th>
                  <th>Fecha Inicio</th><th>Días</th><th>Valor Total</th><th>Estado</th><th>Acciones</th>
                </tr></thead>
                <tbody id="vit-tbody" role="progressbar" aria-busy="true" aria-label="Cargando viáticos...">
                  ${renderSkeletonRows()}
                </tbody>
              </table>
            </div>
            <div class="pagination" id="vit-pagination"></div>
          </div>
        </div>
      `;

      document.getElementById('vit-q')?.addEventListener('keypress', e => { if (e.key === 'Enter') applyFilters(); });
      loadPackageDependencias(pkg.id_paquete);
      loadStatsPackage(pkg.id_paquete);
      await load();
      if (typeof App !== 'undefined') {
        App.initFormUX(mainContainer || document);
        App.refreshFloatingLabels(mainContainer || document);
      }
    }
  }

  async function render(container, options = {}) {
    if (container) mainContainer = container;
    if (!state.packages || !state.packages.length) {
      await loadPackages();
    }
    syncStateFromURL(options);
    await renderCurrentView();
  }


  // ─── Modal para Crear Nuevo Histórico Anual (Sin Excel) ─────────────────────
  function openCreateYearModal() {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para crear vigencias fiscales.', 'warning');
      return;
    }
    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.modalOpen();

    const nextYear = new Date().getFullYear() + 1;
    const modalBody = `
      <form id="vit-year-create-form" onsubmit="event.preventDefault();" style="display:flex; flex-direction:column; gap:20px;">
        <div class="form-group floating-group vit-year-hero-field">
          <label class="form-label required" for="vyear-input">Año de Vigencia Fiscal</label>
          <input id="vyear-input" type="number" min="2000" max="2050" class="form-input font-mono" placeholder="Ej: ${nextYear}" required value="${nextYear}" />
        </div>
        <div class="form-group floating-group">
          <label class="form-label" for="vyear-desc">Descripción o Notas (Opcional)</label>
          <textarea id="vyear-desc" class="form-input" rows="4" placeholder="Ej: Histórico anual para ejecuciones presupuestales de comisiones y viáticos" autocomplete="off"></textarea>
        </div>
      </form>
    `;

    App.openModal('Crear Nuevo Histórico Anual de Viáticos', modalBody, [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
      { text: 'Guardar Vigencia', cls: 'btn-primary-cta', id: 'btn-save-vyear', action: async () => {
        const anioVal = document.getElementById('vyear-input')?.value;
        const anio = parseInt(anioVal, 10);
        const descripcion = document.getElementById('vyear-desc')?.value.trim();

        if (!anio || isNaN(anio) || anio < 2000 || anio > 2050) {
          App.showToast('El año de vigencia fiscal es obligatorio (entre 2000 y 2050).', 'warning');
          document.getElementById('vyear-input')?.focus();
          return;
        }

        if (state.years && state.years.some(y => Number(y.anio) === anio)) {
          App.showToast(`La vigencia fiscal ${anio} ya se encuentra registrada.`, 'warning');
          document.getElementById('vyear-input')?.focus();
          return;
        }

        const btn = document.getElementById('btn-save-vyear');
        if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

        try {
          await API.createViaticosAnio({ anio, descripcion });
          if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
          if (typeof App !== 'undefined' && App.markFormClean) App.markFormClean();
          App.closeModal(true);
          App.showToast(`Histórico anual para la vigencia fiscal ${anio} creado exitosamente.`, 'success');
          await loadYears();
          await loadPackages();
          await renderCurrentView();
          loadStats();
        } catch (err) {
          App.showToast(err.message || 'Error al crear la vigencia fiscal.', 'error');
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = 'Guardar Vigencia'; }
        }
      }}
    ], 'modal-package');

    setTimeout(() => {
      const modalBodyEl = document.getElementById('modal-body');
      if (modalBodyEl && typeof App !== 'undefined') {
        if (App.initFormUX) App.initFormUX(modalBodyEl);
        if (App.refreshFloatingLabels) App.refreshFloatingLabels(modalBodyEl);
      }
    }, 60);
  }

  // ─── Modal para Editar Histórico Anual / Vigencia Fiscal ──────────────────────
  function openEditYearModal(currentYear) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para editar vigencias fiscales.', 'warning');
      return;
    }
    const yearNum = parseInt(currentYear, 10);
    const yearObj = (state.years || []).find(y => Number(y.anio) === yearNum);
    const existingDesc = yearObj?.descripcion || '';

    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.modalOpen();

    const modalBody = `
      <form id="vit-year-edit-form" onsubmit="event.preventDefault();" style="display:flex; flex-direction:column; gap:20px;">
        <div class="form-group floating-group vit-year-hero-field">
          <label class="form-label required" for="vedit-year-input">Año de Vigencia Fiscal</label>
          <input id="vedit-year-input" type="number" min="2000" max="2050" class="form-input font-mono" placeholder="Ej: ${yearNum}" required value="${yearNum}" />
        </div>
        <div class="form-group floating-group">
          <label class="form-label" for="vedit-year-desc">Descripción o Notas (Opcional)</label>
          <textarea id="vedit-year-desc" class="form-input" rows="4" placeholder="Ej: Histórico anual para ejecuciones presupuestales de comisiones y viáticos" autocomplete="off">${escHtml(existingDesc)}</textarea>
        </div>
        <div class="vpkg-modal-notice" style="background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.25); border-radius:10px; padding:10px 14px; font-size:12.5px; color:var(--text-secondary); display:flex; align-items:center; gap:8px;">
          <svg viewBox="0 0 24 24" fill="none" stroke="#d97706" stroke-width="2.2" style="width:18px;height:18px;flex-shrink:0;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          <span>Si modificas el número de año, todas las ejecuciones presupuestales y viáticos vinculados se trasladarán automáticamente a la nueva vigencia.</span>
        </div>
      </form>
    `;

    App.openModal(`Editar Histórico Anual · Vigencia ${yearNum}`, modalBody, [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
      { text: 'Guardar Cambios', cls: 'btn-gold', id: 'btn-save-edit-vyear', action: async () => {
        const anioVal = document.getElementById('vedit-year-input')?.value;
        const anioNuevo = parseInt(anioVal, 10);
        const descripcion = document.getElementById('vedit-year-desc')?.value.trim();

        if (!anioNuevo || isNaN(anioNuevo) || anioNuevo < 2000 || anioNuevo > 2050) {
          App.showToast('El año de vigencia fiscal es obligatorio (entre 2000 y 2050).', 'warning');
          document.getElementById('vedit-year-input')?.focus();
          return;
        }

        if (anioNuevo !== yearNum && state.years && state.years.some(y => Number(y.anio) === anioNuevo)) {
          App.showToast(`La vigencia fiscal ${anioNuevo} ya se encuentra registrada.`, 'warning');
          document.getElementById('vedit-year-input')?.focus();
          return;
        }

        const btn = document.getElementById('btn-save-edit-vyear');
        if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

        try {
          await API.updateViaticosAnio(yearNum, { anioNuevo, descripcion });
          if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
          if (typeof App !== 'undefined' && App.markFormClean) App.markFormClean();
          App.closeModal(true);
          App.showToast(`Histórico anual actualizado exitosamente a la vigencia ${anioNuevo}.`, 'success');
          await loadYears();
          await loadPackages();
          if (state.activeView === 'year_packages') {
            if (state.selectedYear === yearNum) {
              state.selectedYear = anioNuevo;
            }
          }
          await renderCurrentView();
          loadStats();
        } catch (err) {
          App.showToast(err.message || 'Error al actualizar la vigencia fiscal.', 'error');
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = 'Guardar Cambios'; }
        }
      }}
    ], 'modal-package');

    setTimeout(() => {
      const modalBodyEl = document.getElementById('modal-body');
      if (modalBodyEl && typeof App !== 'undefined') {
        if (App.initFormUX) App.initFormUX(modalBodyEl);
        if (App.refreshFloatingLabels) App.refreshFloatingLabels(modalBodyEl);
      }
    }, 60);
  }

  // ─── Confirmar y Eliminar Histórico Anual Completo ──────────────────────────
  function confirmDeleteYear(year) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para eliminar vigencias fiscales.', 'warning');
      return;
    }
    const packages = state.packages || [];
    const yearPkgs = packages.filter(p => p.anio === year);
    const hasPackages = yearPkgs.length > 0;
    const requiredConfirmation = `ELIMINAR ${year}`;

    const html = `
      <div style="padding:10px 4px 6px; text-align:center;">
        <div style="width:58px;height:58px;margin:0 auto 16px;border-radius:50%;background:rgba(239,68,68,0.12);border:2px solid rgba(239,68,68,0.25);display:flex;align-items:center;justify-content:center;color:#dc2626;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" style="width:28px;height:28px;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
        </div>
        <h3 style="font-size:18px;font-weight:800;color:var(--text-primary);margin-bottom:8px;">¿Eliminar Vigencia Fiscal ${year}?</h3>
        <p style="font-size:13.5px;color:var(--text-secondary);line-height:1.5;max-width:440px;margin:0 auto 16px;">
          ${hasPackages 
            ? `Esta vigencia fiscal contiene <strong>${yearPkgs.length} ${yearPkgs.length === 1 ? 'ejecución presupuestal' : 'ejecuciones presupuestales'}</strong>. Al confirmar, se eliminarán permanentemente el año fiscal y todos sus registros.`
            : `Esta vigencia fiscal no registra ejecuciones presupuestales activas. Al confirmar, se removerá el año del catálogo de históricos.`
          }
        </p>

        <div style="background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.22);border-radius:12px;padding:14px 16px;margin-bottom:18px;text-align:left;">
          <div style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;color:#dc2626;margin-bottom:6px;">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            Acción Delicada e Irreversible
          </div>
          <p style="font-size:12px;color:var(--text-secondary);margin:0;line-height:1.45;">
            Para proceder de forma segura, por favor escribe exactamente <strong style="color:#dc2626;user-select:all;">${requiredConfirmation}</strong> a continuación:
          </p>
        </div>

        <div style="margin-bottom:10px;">
          <input
            type="text"
            id="vit-confirm-delete-year-input"
            class="form-input"
            placeholder="Escribe ${requiredConfirmation}"
            autocomplete="off"
            style="text-align:center; font-weight:800; font-size:14.5px; letter-spacing:0.8px; text-transform:uppercase; border:1.5px solid var(--color-border); padding:10px 14px;"
            oninput="
              const val = this.value.trim().toUpperCase();
              const btn = document.getElementById('btn-confirm-delete-year-action');
              if (btn) {
                if (val === '${requiredConfirmation}') {
                  btn.disabled = false;
                  btn.style.opacity = '1';
                  btn.style.cursor = 'pointer';
                  btn.style.boxShadow = '0 4px 14px rgba(220, 38, 38, 0.4)';
                } else {
                  btn.disabled = true;
                  btn.style.opacity = '0.45';
                  btn.style.cursor = 'not-allowed';
                  btn.style.boxShadow = 'none';
                }
              }
            "
          />
        </div>
      </div>
    `;

    App.openModal('Confirmar Eliminación de Vigencia Fiscal', html, [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
      {
        text: 'Sí, Eliminar Vigencia',
        cls: 'btn-danger',
        id: 'btn-confirm-delete-year-action',
        action: async () => {
          const inputEl = document.getElementById('vit-confirm-delete-year-input');
          const typedVal = inputEl ? inputEl.value.trim().toUpperCase() : '';
          if (typedVal !== requiredConfirmation) {
            App.showToast(`Debes escribir "${requiredConfirmation}" para confirmar la eliminación.`, 'warning');
            if (inputEl) inputEl.focus();
            return;
          }
          const btn = document.getElementById('btn-confirm-delete-year-action');
          if (btn) {
            btn.disabled = true;
            btn.textContent = 'Eliminando...';
          }
          try {
            await API.deleteViaticosAnio(year);
            if (typeof FX !== 'undefined' && FX.Sound && FX.Sound.danger) {
              FX.Sound.danger();
            } else if (typeof FX !== 'undefined' && FX.Sound && FX.Sound.confirm) {
              FX.Sound.confirm();
            }
            App.closeModal();
            App.showToast(`Histórico anual ${year} eliminado correctamente.`, 'success');
            if (state.selectedYear === year) {
              state.selectedYear = null;
              state.activeView = 'years';
            }
            await loadYears();
            await loadPackages();
            await renderCurrentView();
            loadStats();
          } catch (err) {
            if (btn) {
              btn.disabled = false;
              btn.textContent = 'Sí, Eliminar Vigencia';
            }
            App.showToast(err.message || 'Error al eliminar la vigencia.', 'error');
          }
        }
      }
    ]);

    // Inicializar el botón de confirmación deshabilitado
    setTimeout(() => {
      const btn = document.getElementById('btn-confirm-delete-year-action');
      if (btn) {
        btn.disabled = true;
        btn.style.opacity = '0.45';
        btn.style.cursor = 'not-allowed';
        btn.style.transition = 'all 0.2s ease';
      }
      const inp = document.getElementById('vit-confirm-delete-year-input');
      if (inp) inp.focus();
    }, 60);
  }

  // ─── Modal para Agregar Nuevo Paquete / Excel ─────────────────────────────────
  function openCreatePackageModal(preselectedYear = null) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para crear paquetes de viáticos.', 'warning');
      return;
    }

    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.modalOpen();

    let selectedPackageFiles = [];
    const lockedYear = preselectedYear ? parseInt(preselectedYear, 10) : null;

    const yearFieldHtml = lockedYear
      ? `
        <div class="vit-year-locked-banner">
          <div>
            <div class="vit-year-locked-label">Vigencia Fiscal Activa</div>
            <div class="vit-year-locked-sub">Esta ejecución quedará vinculada automáticamente al histórico de este año.</div>
          </div>
          <span class="vit-year-locked-pill">📅 ${lockedYear}</span>
          <input id="vpkg-anio" type="hidden" value="${lockedYear}" />
        </div>
      `
      : `
        <div class="form-grid" style="grid-template-columns: 180px 1fr; gap: 14px;">
          <div class="form-group floating-group">
            <label class="form-label required" for="vpkg-anio">Año de Vigencia Fiscal</label>
            <input id="vpkg-anio" type="number" min="2000" max="2050" class="form-input font-mono" placeholder="Ej: ${new Date().getFullYear()}" required value="" />
          </div>
          <div class="form-group floating-group">
            <label class="form-label" for="vpkg-presupuesto">Presupuesto Inicial ($ COP) (Opcional)</label>
            <input id="vpkg-presupuesto" type="text" inputmode="numeric" class="form-input font-mono" placeholder="Ej: $50.000.000" autocomplete="off" oninput="ViaticosModule.onCurrencyInput(this)" />
          </div>
        </div>
      `;

    const modalBody = `
      <form id="vit-pkg-create-form" onsubmit="event.preventDefault();" style="display:flex; flex-direction:column; gap:16px;">
        ${lockedYear ? yearFieldHtml : ''}

        ${lockedYear ? `
          <div class="form-grid" style="grid-template-columns: 1fr 220px; gap: 14px;">
            <div class="form-group floating-group">
              <label class="form-label required" for="vpkg-nombre">Nombre de la Ejecución Presupuestal</label>
              <input id="vpkg-nombre" class="form-input" placeholder="Ej: Ejecución Presupuestal ${lockedYear}" required value="" autocomplete="off" />
            </div>
            <div class="form-group floating-group">
              <label class="form-label" for="vpkg-presupuesto">Presupuesto Inicial ($ COP)</label>
              <input id="vpkg-presupuesto" type="text" inputmode="numeric" class="form-input font-mono" placeholder="Ej: $50.000.000" autocomplete="off" oninput="ViaticosModule.onCurrencyInput(this)" />
            </div>
          </div>
        ` : `
          <div class="form-group floating-group">
            <label class="form-label required" for="vpkg-nombre">Nombre de la Ejecución Presupuestal</label>
            <input id="vpkg-nombre" class="form-input" placeholder="Ej: Ejecución Presupuestal ${new Date().getFullYear()}" required value="" autocomplete="off" />
          </div>
          ${yearFieldHtml}
        `}

        <div class="form-group floating-group">
          <label class="form-label" for="vpkg-desc">Descripción o Notas (Opcional)</label>
          <textarea id="vpkg-desc" class="form-input" rows="2" placeholder="Ej: Vigencia fiscal en curso para trámites departamentales" autocomplete="off"></textarea>
        </div>

        <div style="margin-top:2px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; background:var(--color-bg-secondary, rgba(255,255,255,0.04)); padding:8px 14px; border-radius:10px; border:1px solid var(--color-border); flex-wrap:wrap; gap:8px;">
            <span style="font-size:12px; color:var(--text-muted);">¿Necesitas la plantilla oficial para diligenciar?</span>
            <button type="button" class="btn btn-outline btn-sm" onclick="ViaticosModule.downloadOfficialTemplate()" style="font-size:12px; padding:4px 10px; display:inline-flex; align-items:center; gap:5px; font-weight:600;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:13px;height:13px;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
              Descargar Plantilla Oficial Excel
            </button>
          </div>
          <div class="excel-dropzone" id="vpkg-dropzone" style="padding:22px 20px; border-radius:14px; border:2px dashed rgba(22, 163, 74, 0.45); text-align:center; cursor:pointer; background:rgba(22, 163, 74, 0.03); transition:all 0.2s ease;">
            <input type="file" id="vpkg-file-input" accept=".xlsx, .xls" multiple style="display:none;" />
            <div style="margin-bottom:8px; color:#16a34a;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:38px;height:38px;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
            </div>
            <div style="font-size:13.5px; font-weight:700; color:var(--text-primary);">Haz clic aquí para seleccionar o arrastra uno o varios archivos Excel</div>
            <div style="font-size:12px; color:var(--text-muted); margin-top:3px;">Formatos admitidos: archivos Excel (.xlsx, .xls). Puedes seleccionar varias ejecuciones presupuestales a la vez.</div>
          </div>
          <div id="vpkg-file-preview" style="display:none; margin-top:4px;">
            <div class="excel-file-preview-card">
              <div class="excel-file-preview-left">
                <div class="excel-file-preview-icon">📊</div>
                <div class="excel-file-preview-info">
                  <div id="vpkg-file-name" class="excel-file-preview-name"></div>
                  <div id="vpkg-file-size" class="excel-file-preview-size"></div>
                </div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="vpkg-btn-change-file" style="font-size:12px; padding:6px 14px; font-weight:600;">
                Cambiar archivo
              </button>
            </div>
            <div id="vpkg-sheets-preview" style="display:none; margin-top:12px;"></div>
          </div>
        </div>
      </form>
    `;

    const showPackageImportSummaryInModal = (summaryHtml) => {
      if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
      if (typeof App !== 'undefined' && App.markFormClean) App.markFormClean();
      const titleEl = document.getElementById('modal-title');
      const bodyEl = document.getElementById('modal-body');
      const footerEl = document.getElementById('modal-footer');
      const closeBtn = document.getElementById('modal-close');
      if (titleEl) titleEl.textContent = 'Resumen de Carga Masiva';
      if (closeBtn) {
        closeBtn.disabled = false;
        closeBtn.innerHTML = '<span aria-hidden="true">✕</span> Cerrar';
      }
      if (bodyEl) bodyEl.innerHTML = summaryHtml;
      if (footerEl) {
        footerEl.innerHTML = `
          <button type="button" class="btn btn-primary-cta" id="btn-accept-vpkg-summary" style="min-width:140px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; gap:8px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:17px;height:17px;"><polyline points="20 6 9 17 4 12"></polyline></svg>
            Aceptar
          </button>
        `;
        const acceptBtn = document.getElementById('btn-accept-vpkg-summary');
        if (acceptBtn) acceptBtn.onclick = () => App.closeModal(true);
      }
    };

    App.openModal('Agregar Nueva Ejecución Presupuestal', modalBody, [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
      { text: 'Guardar Ejecución', cls: 'btn-primary-cta', id: 'btn-save-vpkg', action: async () => {
        const nombre = document.getElementById('vpkg-nombre')?.value.trim();
        const anioVal = document.getElementById('vpkg-anio')?.value;
        const anio = lockedYear || parseInt(anioVal, 10);
        const descripcion = document.getElementById('vpkg-desc')?.value.trim();

        if (!nombre) {
          App.showToast('El nombre de la carpeta o ejecución es requerido.', 'warning');
          document.getElementById('vpkg-nombre')?.focus();
          return;
        }

        if (!anio || isNaN(anio) || anio < 2000 || anio > 2050) {
          App.showToast('El año de vigencia fiscal es obligatorio (entre 2000 y 2050).', 'warning');
          document.getElementById('vpkg-anio')?.focus();
          return;
        }

        const presupuestoVal = document.getElementById('vpkg-presupuesto')?.value;
        const presupuestoParsed = (presupuestoVal && presupuestoVal.trim() !== '') ? cleanMoneyNum(presupuestoVal) : null;
        const presupuestoInicial = (presupuestoParsed !== null && !isNaN(presupuestoParsed)) ? presupuestoParsed : null;

        const fileInputEl = document.getElementById('vpkg-file-input');
        if (!selectedPackageFiles.length && fileInputEl && fileInputEl.files && fileInputEl.files.length > 0) {
          selectedPackageFiles = Array.from(fileInputEl.files);
        }

        const btn = document.getElementById('btn-save-vpkg');
        if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

        try {
          // Si se seleccionaron múltiples archivos Excel, procesarlos secuencialmente
          if (selectedPackageFiles.length > 1) {
            const aggResumen = { totalFilas: 0, insertados: 0, actualizados: 0, duplicadosOmitidos: 0, omitidos: 0, totalValor: 0, hojasProcesadas: 0 };
            const allHojas = [];
            const allErrores = [];
            const allAdvertencias = [];

            for (let i = 0; i < selectedPackageFiles.length; i++) {
              const file = selectedPackageFiles[i];
              if (btn) btn.textContent = `Procesando ${i + 1}/${selectedPackageFiles.length}...`;
              const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
              const m = file.name.match(/\b(20\d\d)\b/);
              const pkgYear = lockedYear || ((m && m[1]) ? parseInt(m[1], 10) : anio);

              const newPkg = await API.createViaticosPaquete({
                nombre: cleanName,
                anio: pkgYear,
                archivoOrigen: file.name,
                descripcion: descripcion || `Importado vía carga masiva múltiple (${file.name})`,
                presupuestoInicial: null
              });

              if (typeof XLSX !== 'undefined') {
                const importRes = await processAndImportPackageExcel(file, newPkg.id_paquete, { silent: true });
                const r = importRes?.bulkRes?.resumen || {};
                aggResumen.totalFilas += Number(r.totalFilas ?? importRes?.count ?? 0);
                aggResumen.insertados += Number(r.insertados || 0);
                aggResumen.actualizados += Number(r.actualizados || 0);
                aggResumen.duplicadosOmitidos += Number(r.duplicadosOmitidos || 0);
                aggResumen.omitidos += Number(r.omitidos || 0);
                aggResumen.totalValor += Number(r.totalValor || 0);
                aggResumen.hojasProcesadas += Number(r.hojasProcesadas || importRes?.hojasProcesadas?.length || 0);
                if (Array.isArray(importRes?.hojasProcesadas)) allHojas.push(...importRes.hojasProcesadas);
                if (Array.isArray(importRes?.bulkRes?.errores)) allErrores.push(...importRes.bulkRes.errores);
                if (Array.isArray(importRes?.bulkRes?.advertencias)) allAdvertencias.push(...importRes.bulkRes.advertencias);
              }
            }

            await loadPackages();
            await renderCurrentView();
            loadStats();

            showPackageImportSummaryInModal(buildBulkImportSummaryHtml({
              fileName: `${selectedPackageFiles.length} archivos Excel`,
              resumen: aggResumen,
              hojasProcesadas: allHojas,
              errores: allErrores,
              advertencias: allAdvertencias,
              pkgYear: anio
            }));
            return;
          }

          // Flujo de 1 archivo o creación manual
          const selectedPackageFile = selectedPackageFiles[0] || null;
          const archivoOrigen = selectedPackageFile ? selectedPackageFile.name : `${nombre}.xlsx`;

          // 1. Crear el paquete en base de datos
          const newPkg = await API.createViaticosPaquete({
            nombre,
            anio,
            archivoOrigen,
            descripcion,
            presupuestoInicial
          });

          // 2. Si se adjuntó un archivo Excel, parsearlo e importar sus filas
          let importResult = null;
          if (selectedPackageFile && typeof XLSX !== 'undefined') {
            if (btn) btn.textContent = 'Importando Excel...';
            App.showToast('Procesando archivo Excel adjunto...', 'info');
            importResult = await processAndImportPackageExcel(selectedPackageFile, newPkg.id_paquete, { silent: true });
          }

          await loadPackages();
          if (state.activeView === 'year_packages') {
            if (state.selectedYear !== anio) {
              state.selectedYear = anio;
            }
          }
          await renderCurrentView();
          loadStats();

          if (importResult && selectedPackageFile) {
            showPackageImportSummaryInModal(buildBulkImportSummaryHtml({
              fileName: selectedPackageFile.name,
              resumen: importResult.bulkRes?.resumen || {},
              hojasProcesadas: importResult.hojasProcesadas || [],
              errores: importResult.bulkRes?.errores || [],
              advertencias: importResult.bulkRes?.advertencias || [],
              pkgName: nombre,
              pkgYear: anio
            }));
            return;
          }

          if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
          if (typeof App !== 'undefined' && App.markFormClean) App.markFormClean();
          App.closeModal(true);
          App.showToast(`Carpeta "${nombre}" (${anio}) creada exitosamente.`, 'success');
        } catch (err) {
          App.showToast(err.message || 'Error al crear paquete.', 'error');
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = 'Guardar Ejecución'; }
        }
      }},
    ], 'modal-package');

    // Inicializar UX de formulario y setup de drag and drop
    setTimeout(() => {
      const modalBodyEl = document.getElementById('modal-body');
      if (modalBodyEl && typeof App !== 'undefined') {
        if (App.initFormUX) App.initFormUX(modalBodyEl);
        if (App.refreshFloatingLabels) App.refreshFloatingLabels(modalBodyEl);
      }

      const dropzone = document.getElementById('vpkg-dropzone');
      const fileInput = document.getElementById('vpkg-file-input');
      const filePreview = document.getElementById('vpkg-file-preview');
      const nameEl = document.getElementById('vpkg-file-name');
      const sizeEl = document.getElementById('vpkg-file-size');
      const changeBtn = document.getElementById('vpkg-btn-change-file');
      const previewBox = document.getElementById('vpkg-sheets-preview');
      const nombreInput = document.getElementById('vpkg-nombre');
      const anioInput = document.getElementById('vpkg-anio');

      if (!dropzone || !fileInput) return;

      dropzone.onclick = () => fileInput.click();

      function resetFileSelection() {
        selectedPackageFiles = [];
        fileInput.value = '';
        dropzone.style.display = 'block';
        if (filePreview) filePreview.style.display = 'none';
        if (previewBox) {
          previewBox.style.display = 'none';
          previewBox.innerHTML = '';
        }
      }

      if (changeBtn) {
        changeBtn.onclick = (e) => {
          e.stopPropagation();
          resetFileSelection();
          fileInput.click();
        };
      }

      function previewSingleExcel(f) {
        if (typeof XLSX === 'undefined' || !previewBox) return;
        const reader = new FileReader();
        reader.onload = (re) => {
          try {
            const wb = XLSX.read(new Uint8Array(re.target.result), { type: 'array' });
            if (wb.SheetNames && wb.SheetNames.length) {
              const sheetsInfo = wb.SheetNames.map(sName => {
                const ws = wb.Sheets[sName];
                const rowsCount = ws ? Math.max(0, XLSX.utils.sheet_to_json(ws, { header: 1 }).length - 1) : 0;
                return { name: sName, rows: rowsCount };
              });
              previewBox.style.display = 'block';
              previewBox.innerHTML = renderExcelSheetsPreviewHtml(sheetsInfo);
            }
          } catch (err) {
            console.warn('Error previewing sheets:', err);
          }
        };
        reader.readAsArrayBuffer(f);
      }

      function handleFiles(files) {
        if (!files || !files.length) return;
        selectedPackageFiles = Array.from(files);
        dropzone.style.display = 'none';
        if (filePreview) filePreview.style.display = 'block';
        if (typeof App !== 'undefined' && App.markFormDirty) App.markFormDirty();

        if (selectedPackageFiles.length === 1) {
          const f = selectedPackageFiles[0];
          const sizeKb = f.size / 1024;
          const sizeLabel = sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(2)} MB` : `${sizeKb.toFixed(1)} KB`;
          if (nameEl) nameEl.textContent = f.name;
          if (sizeEl) sizeEl.textContent = sizeLabel;

          const m = f.name.match(/\b(20\d\d)\b/);
          if (!lockedYear && m && m[1] && anioInput && (!anioInput.value || anioInput.value === '')) {
            anioInput.value = m[1];
          }
          if (nombreInput && (!nombreInput.value || nombreInput.value === '')) {
            nombreInput.value = f.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
          }
          previewSingleExcel(f);
        } else {
          if (nameEl) nameEl.textContent = `${selectedPackageFiles.length} archivos Excel seleccionados`;
          const totalKb = selectedPackageFiles.reduce((acc, f) => acc + f.size, 0) / 1024;
          if (sizeEl) sizeEl.textContent = totalKb >= 1024 ? `${(totalKb / 1024).toFixed(2)} MB en total` : `${totalKb.toFixed(1)} KB en total`;

          if (nombreInput && (!nombreInput.value || nombreInput.value === '')) {
            nombreInput.value = `Lote (${selectedPackageFiles.length} ejecuciones)`;
          }
          if (previewBox) {
            previewBox.style.display = 'block';
            previewBox.innerHTML = `
              <div class="vit-sheets-summary-card">
                <div class="vit-sheets-summary-head">
                  <span class="vit-sheets-summary-title">ℹ️ Carga simultánea múltiple</span>
                  <span class="vit-sheets-summary-badge">${selectedPackageFiles.length} archivos</span>
                </div>
                <div class="vit-sheets-pills-grid">
                  ${selectedPackageFiles.map(f => `
                    <span class="vit-sheet-pill">
                      <span>📄 ${escHtml(f.name)}</span>
                      <span class="vit-sheet-pill-count">${(f.size / 1024).toFixed(0)} KB</span>
                    </span>
                  `).join('')}
                </div>
              </div>
            `;
          }
        }
        if (modalBodyEl && App.refreshFloatingLabels) App.refreshFloatingLabels(modalBodyEl);
      }

      fileInput.onchange = (e) => handleFiles(e.target.files);

      dropzone.ondragover = (e) => { e.preventDefault(); dropzone.classList.add('excel-dropzone-dragover'); };
      dropzone.ondragleave = (e) => { e.preventDefault(); dropzone.classList.remove('excel-dropzone-dragover'); };
      dropzone.ondrop = (e) => {
        e.preventDefault();
        dropzone.classList.remove('excel-dropzone-dragover');
        handleFiles(e.dataTransfer.files);
      };
    }, 50);
  }

  // ─── Modal para Editar Paquete Existente ──────────────────────────────────────
  function openEditPackageModal(id_paquete) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para editar paquetes.', 'warning');
      return;
    }
    const pkg = state.packages.find(p => p.id_paquete === id_paquete);
    if (!pkg) {
      App.showToast('Paquete no encontrado.', 'error');
      return;
    }

    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.modalOpen();

    let selectedEditFile = null;

    const modalBody = `
      <div class="vpkg-edit-modal-wrapper">
        <!-- Hero Card de la Carpeta -->
        <div class="vpkg-modal-hero">
          <div class="vpkg-modal-hero-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
          </div>
          <div class="vpkg-modal-hero-info">
            <div class="vpkg-modal-hero-title-row">
              <h3 class="vpkg-modal-hero-title">${escHtml(pkg.nombre)}</h3>
              <span class="viaticos-pkg-year-pill">${pkg.anio}</span>
            </div>
            <div class="vpkg-modal-hero-file">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:13px;height:13px;"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><polyline points="13 2 13 9 20 9"></polyline></svg>
              <span>${escHtml(pkg.archivo_origen || `${pkg.nombre}.xlsx`)}</span>
            </div>
            <div class="vpkg-modal-hero-badges">
              <span class="vpkg-badge-metric">📊 <strong>${(pkg.total_viaticos || 0).toLocaleString('es-CO')}</strong> viáticos</span>
              <span class="vpkg-badge-metric is-pending">⏳ <strong>${(pkg.pendientes || 0).toLocaleString('es-CO')}</strong> pendientes</span>
              <span class="vpkg-badge-metric is-approved">💰 <strong>${pkg.valor_aprobado_formatted || '$ 0'}</strong> aprobado</span>
              ${(pkg.presupuesto_inicial != null && Number(pkg.presupuesto_inicial) > 0) ? `
              <span class="vpkg-badge-metric" style="color:var(--color-primary);">🏦 <strong>${pkg.presupuesto_inicial_formatted || ('$ ' + Number(pkg.presupuesto_inicial).toLocaleString('es-CO'))}</strong> presupuesto</span>` : ''}
            </div>
          </div>
        </div>

        <!-- Formulario estilizado -->
        <form id="vit-pkg-edit-form" onsubmit="event.preventDefault();" style="display:flex; flex-direction:column; gap:16px;">
          <div class="form-group floating-group">
            <label class="form-label required" for="vedit-nombre">Nombre de la Carpeta o Vigencia</label>
            <input id="vedit-nombre" class="form-input" value="${escHtml(pkg.nombre)}" placeholder="Ej: Ejecución Presupuestal 2026" required />
          </div>

          <div class="form-grid" style="grid-template-columns: 140px 1fr; gap:16px;">
            <div class="form-group floating-group">
              <label class="form-label required" for="vedit-anio">Año de Vigencia Fiscal</label>
              <input id="vedit-anio" type="number" min="2000" max="2050" class="form-input font-mono" value="${pkg.anio || new Date().getFullYear()}" required />
            </div>

            <div class="form-group floating-group">
              <label class="form-label" for="vedit-archivo">Archivo Origen (.xlsx)</label>
              <input id="vedit-archivo" class="form-input font-mono" value="${escHtml(pkg.archivo_origen || '')}" placeholder="Ej: EJECUCION PRESUPUESTAL 2026.xlsx" />
            </div>
          </div>

          <div class="form-group floating-group">
            <label class="form-label" for="vedit-presupuesto">Presupuesto Inicial Asignado ($ COP) (Opcional)</label>
            <input id="vedit-presupuesto" type="text" inputmode="numeric" class="form-input font-mono" value="${pkg.presupuesto_inicial != null ? formatCOPInput(pkg.presupuesto_inicial) : ''}" placeholder="Ej: $50.000.000" autocomplete="off" oninput="ViaticosModule.onCurrencyInput(this)" />
          </div>

          <div class="form-group floating-group">
            <label class="form-label" for="vedit-desc">Descripción o Notas de la Vigencia</label>
            <textarea id="vedit-desc" class="form-input" rows="2" placeholder="Ej: Vigencia fiscal en curso para trámites departamentales">${escHtml(pkg.descripcion || '')}</textarea>
          </div>

          <!-- Sección para Actualizar o Re-cargar Archivo Excel -->
          <div style="background:var(--color-bg-secondary); border:1px solid var(--color-border); border-radius:12px; padding:16px; margin-top:2px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <span style="font-size:13px; font-weight:700; color:var(--text-primary); display:flex; align-items:center; gap:6px;">
                <svg viewBox="0 0 24 24" fill="none" stroke="#d97706" stroke-width="2.2" style="width:16px;height:16px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                Actualizar o Re-cargar Archivo Excel (Corte consolidado a fin de año)
              </span>
            </div>

            <div class="excel-dropzone" id="vedit-dropzone" style="padding:16px 14px; border-radius:10px; border:2px dashed rgba(217, 119, 6, 0.45); text-align:center; cursor:pointer; background:rgba(217, 119, 6, 0.03); transition:all 0.2s ease;">
              <input type="file" id="vedit-file-input" accept=".xlsx, .xls" style="display:none;" />
              <div style="font-size:12.5px; font-weight:600; color:var(--text-primary);">
                📎 Haz clic aquí para adjuntar una nueva versión del Excel (Opcional)
              </div>
              <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">
                Sube el archivo actualizado para sincronizar o reemplazar los registros de esta ejecución.
              </div>
            </div>

            <div id="vedit-file-preview" style="display:none; margin-top:4px;">
              <div class="excel-file-preview-card">
                <div class="excel-file-preview-left">
                  <div class="excel-file-preview-icon">📊</div>
                  <div class="excel-file-preview-info">
                    <div id="vedit-file-name" class="excel-file-preview-name"></div>
                    <div id="vedit-file-size" class="excel-file-preview-size"></div>
                  </div>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" id="vedit-btn-change-file" style="font-size:12px; padding:6px 14px; font-weight:600;">
                  Cambiar archivo
                </button>
              </div>
              <div id="vedit-sheets-preview" style="display:none; margin-top:12px;"></div>
            </div>

            <div id="vedit-mode-wrap" style="display:none; margin-top:12px; padding:10px 12px; border-radius:8px; background:rgba(255,255,255,0.03); border:1px solid var(--color-border);">
              <label style="font-size:12px; font-weight:700; color:var(--text-secondary); display:block; margin-bottom:6px;">
                Modo de Actualización de Registros:
              </label>
              <div style="display:flex; flex-direction:column; gap:6px; font-size:12px; color:var(--text-primary);">
                <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer;">
                  <input type="radio" name="vedit-sync-mode" value="actualizar" checked style="margin-top:2px;" />
                  <span><strong>Fusión y actualización:</strong> Conserva registros, actualiza montos/fechas/estados coincidentes e inserta las nuevas comisiones.</span>
                </label>
                <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer;">
                  <input type="radio" name="vedit-sync-mode" value="reemplazar" style="margin-top:2px;" />
                  <span><strong>Reemplazo integral:</strong> Reemplaza todos los registros del paquete con el nuevo corte a fin de año del Excel.</span>
                </label>
              </div>
            </div>
          </div>

          <div class="vpkg-modal-notice">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
            <span>Al modificar el año de vigencia, la carpeta se reubicará automáticamente en el año correspondiente.</span>
          </div>
        </form>
      </div>
    `;

    App.openModal('Editar Carpeta de Viáticos', modalBody, [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
      { text: 'Guardar Cambios', cls: 'btn-gold', id: 'btn-update-vpkg', action: async () => {
        const nombre = document.getElementById('vedit-nombre')?.value.trim();
        const anio = parseInt(document.getElementById('vedit-anio')?.value, 10) || pkg.anio;
        const archivoOrigen = document.getElementById('vedit-archivo')?.value.trim();
        const descripcion = document.getElementById('vedit-desc')?.value.trim();
        const presupuestoVal = document.getElementById('vedit-presupuesto')?.value;
        const presupuestoParsed = (presupuestoVal && presupuestoVal.trim() !== '') ? cleanMoneyNum(presupuestoVal) : null;
        const presupuestoInicial = (presupuestoParsed !== null && !isNaN(presupuestoParsed)) ? presupuestoParsed : null;

        if (!nombre) {
          App.showToast('El nombre es requerido.', 'warning');
          return;
        }

        const btn = document.getElementById('btn-update-vpkg');
        if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

        try {
          await API.updateViaticosPaquete(id_paquete, { nombre, anio, archivoOrigen, descripcion, presupuestoInicial });

          let importResult = null;
          if (selectedEditFile && typeof XLSX !== 'undefined') {
            const modeVal = document.querySelector('input[name="vedit-sync-mode"]:checked')?.value || 'actualizar';
            if (btn) btn.textContent = 'Actualizando Excel...';
            App.showToast('Procesando archivo Excel actualizado...', 'info');
            importResult = await processAndImportPackageExcel(selectedEditFile, id_paquete, { modo: modeVal, actualizarExistentes: true, silent: true });
          }

          await loadPackages();
          if (state.activePackage && state.activePackage.id_paquete === id_paquete) {
            state.activePackage = state.packages.find(p => p.id_paquete === id_paquete) || state.activePackage;
          }
          if (state.activeView === 'year_packages') {
            if (state.selectedYear !== anio) {
              state.selectedYear = anio;
            }
          }
          await renderCurrentView();
          loadStats();

          if (importResult && selectedEditFile) {
            if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
            if (typeof App !== 'undefined' && App.markFormClean) App.markFormClean();
            const titleEl = document.getElementById('modal-title');
            const bodyEl = document.getElementById('modal-body');
            const footerEl = document.getElementById('modal-footer');
            const closeBtn = document.getElementById('modal-close');
            if (titleEl) titleEl.textContent = 'Resumen de Actualización';
            if (closeBtn) {
              closeBtn.disabled = false;
              closeBtn.innerHTML = '<span aria-hidden="true">✕</span> Cerrar';
            }
            if (bodyEl) {
              bodyEl.innerHTML = buildBulkImportSummaryHtml({
                fileName: selectedEditFile.name,
                resumen: importResult.bulkRes?.resumen || {},
                hojasProcesadas: importResult.hojasProcesadas || [],
                errores: importResult.bulkRes?.errores || [],
                advertencias: importResult.bulkRes?.advertencias || [],
                pkgName: nombre,
                pkgYear: anio
              });
            }
            if (footerEl) {
              footerEl.innerHTML = `
                <button type="button" class="btn btn-primary-cta" id="btn-accept-vedit-summary" style="min-width:140px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; gap:8px;">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:17px;height:17px;"><polyline points="20 6 9 17 4 12"></polyline></svg>
                  Aceptar
                </button>
              `;
              const acceptBtn = document.getElementById('btn-accept-vedit-summary');
              if (acceptBtn) acceptBtn.onclick = () => App.closeModal(true);
            }
            return;
          }

          if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
          if (typeof App !== 'undefined' && App.markFormClean) App.markFormClean();
          App.closeModal(true);
          App.showToast('Carpeta de viáticos actualizada correctamente.', 'success');
        } catch (err) {
          App.showToast(err.message || 'Error al actualizar carpeta.', 'error');
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = 'Guardar Cambios'; }
        }
      }},
    ], 'modal-package');

    setTimeout(() => {
      const modalBodyEl = document.getElementById('modal-body');
      if (modalBodyEl && typeof App !== 'undefined') {
        if (App.initFormUX) App.initFormUX(modalBodyEl);
        if (App.refreshFloatingLabels) App.refreshFloatingLabels(modalBodyEl);
      }

      const editDropzone = document.getElementById('vedit-dropzone');
      const editFileInput = document.getElementById('vedit-file-input');
      const editFilePreview = document.getElementById('vedit-file-preview');
      const editFileName = document.getElementById('vedit-file-name');
      const editFileSize = document.getElementById('vedit-file-size');
      const editChangeBtn = document.getElementById('vedit-btn-change-file');
      const editSheetsPreview = document.getElementById('vedit-sheets-preview');
      const editModeWrap = document.getElementById('vedit-mode-wrap');
      const editArchivoInput = document.getElementById('vedit-archivo');

      if (editDropzone && editFileInput) {
        editDropzone.onclick = () => editFileInput.click();
        const resetEditFile = () => {
          selectedEditFile = null;
          editFileInput.value = '';
          editDropzone.style.display = 'block';
          if (editFilePreview) editFilePreview.style.display = 'none';
          if (editSheetsPreview) { editSheetsPreview.style.display = 'none'; editSheetsPreview.innerHTML = ''; }
          if (editModeWrap) editModeWrap.style.display = 'none';
        };
        if (editChangeBtn) {
          editChangeBtn.onclick = (e) => {
            e.stopPropagation();
            resetEditFile();
            editFileInput.click();
          };
        }
        const handleEditFile = (f) => {
          if (!f) return;
          selectedEditFile = f;
          editDropzone.style.display = 'none';
          if (editFilePreview) editFilePreview.style.display = 'block';
          if (editFileName) editFileName.textContent = f.name;
          if (editFileSize) {
            const kb = f.size / 1024;
            editFileSize.textContent = kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb.toFixed(1)} KB`;
          }
          if (editModeWrap) editModeWrap.style.display = 'block';
          if (editArchivoInput) editArchivoInput.value = f.name;
          if (typeof App !== 'undefined' && App.markFormDirty) App.markFormDirty();

          if (typeof XLSX !== 'undefined' && editSheetsPreview) {
            const reader = new FileReader();
            reader.onload = (re) => {
              try {
                const wb = XLSX.read(new Uint8Array(re.target.result), { type: 'array' });
                if (wb.SheetNames && wb.SheetNames.length) {
                  const sheetsInfo = wb.SheetNames.map(sName => {
                    const ws = wb.Sheets[sName];
                    const rowsCount = ws ? Math.max(0, XLSX.utils.sheet_to_json(ws, { header: 1 }).length - 1) : 0;
                    return { name: sName, rows: rowsCount };
                  });
                  editSheetsPreview.style.display = 'block';
                  editSheetsPreview.innerHTML = renderExcelSheetsPreviewHtml(sheetsInfo);
                }
              } catch (err) {
                console.warn('Error previewing edit Excel sheets:', err);
              }
            };
            reader.readAsArrayBuffer(f);
          }
        };
        editFileInput.onchange = (e) => handleEditFile(e.target.files[0]);
        editDropzone.ondragover = (e) => { e.preventDefault(); editDropzone.style.borderColor = '#d97706'; };
        editDropzone.ondragleave = (e) => { e.preventDefault(); editDropzone.style.borderColor = 'rgba(217, 119, 6, 0.45)'; };
        editDropzone.ondrop = (e) => {
          e.preventDefault();
          editDropzone.style.borderColor = 'rgba(217, 119, 6, 0.45)';
          handleEditFile(e.dataTransfer.files[0]);
        };
      }
    }, 50);
  }

  // ─── Confirmación de Eliminación de Ejecución Presupuestal (Paquete) ──────────
  function confirmDeletePackage(id_paquete, nombre) {
    if (!Auth.canEdit('viaticos')) {
      App.showToast('No tienes permisos para eliminar ejecuciones presupuestales.', 'warning');
      return;
    }

    const pkg = (state.packages || []).find(p => p.id_paquete === id_paquete);
    const countViaticos = pkg ? (parseInt(pkg.total_viaticos, 10) || 0) : 0;
    const fileName = pkg?.archivo_origen || pkg?.nombre || nombre;
    const anioPkg = pkg?.anio || state.selectedYear || '';
    const requiredConfirmation = 'ELIMINAR';

    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.danger();

    const html = `
      <div style="padding:10px 4px 6px; text-align:center;">
        <div style="width:58px;height:58px;margin:0 auto 16px;border-radius:50%;background:rgba(239,68,68,0.12);border:2px solid rgba(239,68,68,0.25);display:flex;align-items:center;justify-content:center;color:#dc2626;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" style="width:28px;height:28px;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
        </div>
        <h3 style="font-size:18px;font-weight:800;color:var(--text-primary);margin-bottom:8px;">¿Eliminar Ejecución Presupuestal?</h3>
        <p style="font-size:13.5px;color:var(--text-secondary);line-height:1.5;max-width:440px;margin:0 auto 16px;">
          ¿Estás seguro de que deseas eliminar la ejecución <strong style="color:var(--text-primary);">${escHtml(nombre)}</strong>${anioPkg ? ` (Vigencia Fiscal ${anioPkg})` : ''}?
        </p>

        <div style="background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.22);border-radius:12px;padding:14px 16px;margin-bottom:18px;text-align:left;">
          <div style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;color:#dc2626;margin-bottom:8px;">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            Detalle del Contenido y Motivo de Eliminación
          </div>
          <p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 8px 0;line-height:1.45;">
            ${countViaticos > 0 
              ? `Esta ejecución presupuestal contiene actualmente <strong style="color:var(--text-primary);">${countViaticos.toLocaleString('es-CO')} comisión(es) de viático registrada(s)</strong>${fileName ? ` correspondientes al archivo <code>${escHtml(fileName)}</code>` : ''}.`
              : `Esta ejecución presupuestal no contiene comisiones asociadas activas.`
            }
          </p>
          <p style="font-size:12px;color:var(--text-secondary);margin:0 0 8px 0;line-height:1.45;">
            ⚠️ <strong>¿Por qué se eliminará todo?:</strong> Si subiste este archivo por equivocación (por ejemplo, de una vigencia que no correspondía o con datos erróneos), al confirmar se eliminará de raíz la ejecución presupuestal y <strong>todos sus ${countViaticos.toLocaleString('es-CO')} viáticos asociados</strong> para que puedas corregir el error y volver a cargar el archivo correcto.
          </p>
          <p style="font-size:12px;color:#dc2626;margin:0;line-height:1.45;font-weight:700;">
            Esta acción es definitiva e irreversible. Para proceder con seguridad y evitar errores involuntarios, escribe exactamente <strong style="user-select:all;text-decoration:underline;">${requiredConfirmation}</strong> a continuación:
          </p>
        </div>

        <div style="margin-bottom:10px;">
          <input
            type="text"
            id="vit-confirm-delete-pkg-input"
            class="form-input"
            placeholder="Escribe ${requiredConfirmation}"
            autocomplete="off"
            style="text-align:center; font-weight:800; font-size:14.5px; letter-spacing:0.8px; text-transform:uppercase; border:1.5px solid var(--color-border); padding:10px 14px;"
            oninput="
              const val = this.value.trim().toUpperCase();
              const btn = document.getElementById('btn-confirm-delete-pkg-action');
              if (btn) {
                if (val === '${requiredConfirmation}') {
                  btn.disabled = false;
                  btn.style.opacity = '1';
                  btn.style.cursor = 'pointer';
                  btn.style.boxShadow = '0 4px 14px rgba(220, 38, 38, 0.4)';
                } else {
                  btn.disabled = true;
                  btn.style.opacity = '0.45';
                  btn.style.cursor = 'not-allowed';
                  btn.style.boxShadow = 'none';
                }
              }
            "
          />
        </div>
      </div>
    `;

    App.openModal('Confirmar Eliminación de Ejecución Presupuestal', html, [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
      {
        text: 'Sí, Eliminar Ejecución',
        cls: 'btn-danger',
        id: 'btn-confirm-delete-pkg-action',
        action: async () => {
          const inputEl = document.getElementById('vit-confirm-delete-pkg-input');
          const typedVal = inputEl ? inputEl.value.trim().toUpperCase() : '';
          if (typedVal !== requiredConfirmation) {
            App.showToast(`Debes escribir "${requiredConfirmation}" para confirmar la eliminación.`, 'warning');
            if (inputEl) inputEl.focus();
            return;
          }

          const btn = document.getElementById('btn-confirm-delete-pkg-action');
          if (btn) {
            btn.disabled = true;
            btn.textContent = 'Eliminando...';
          }

          try {
            const res = await API.deleteViaticosPaquete(id_paquete);
            if (typeof FX !== 'undefined' && FX.Sound && FX.Sound.danger) {
              FX.Sound.danger();
            } else if (typeof FX !== 'undefined' && FX.Sound && FX.Sound.confirm) {
              FX.Sound.confirm();
            }
            App.closeModal();
            const msg = (res && res.message) || `Ejecución presupuestal "${nombre}" eliminada exitosamente.`;
            App.showToast(msg, 'success');
            if (state.activePackage && state.activePackage.id_paquete === id_paquete) {
              state.activeView = state.selectedYear ? 'year_packages' : 'years';
              state.activePackage = null;
            }
            await loadPackages();
            await loadYears();
            await renderCurrentView();
            loadStats();
          } catch (err) {
            if (btn) {
              btn.disabled = false;
              btn.textContent = 'Sí, Eliminar Ejecución';
            }
            App.showToast(err.message || 'Error al eliminar la ejecución presupuestal.', 'error');
          }
        }
      }
    ]);

    setTimeout(() => {
      const btn = document.getElementById('btn-confirm-delete-pkg-action');
      if (btn) {
        btn.disabled = true;
        btn.style.opacity = '0.45';
        btn.style.cursor = 'not-allowed';
        btn.style.transition = 'all 0.2s ease';
      }
      const inp = document.getElementById('vit-confirm-delete-pkg-input');
      if (inp) inp.focus();
    }, 60);
  }

  // ─── Exportar Excel exclusivo de un Paquete / Carpeta ─────────────────────────
  async function exportExcelPackage(id_paquete = null) {
    const isInsideActive = !id_paquete || (state.activePackage && state.activePackage.id_paquete === id_paquete);
    const targetPkg = id_paquete 
      ? (state.packages.find(p => p.id_paquete === id_paquete) || state.activePackage)
      : state.activePackage;
    if (!targetPkg) return exportExcel();
    try {
      App.showToast(`Generando Excel para "${targetPkg.nombre}"...`, 'info');
      const filterParams = isInsideActive ? { ...state.filters, ...state.advancedFilters } : {};
      const res = await API.getViaticos({ id_paquete: targetPkg.id_paquete, ...filterParams, page: 1, limit: 20000 });
      const records = res.data || [];
      const cleanName = (targetPkg.archivo_origen || targetPkg.nombre || 'Viaticos').replace(/\.xlsx$/i, '').replace(/[^a-zA-Z0-9_\-]/g, '_');
      ExcelService.exportToExcel({
        filename: cleanName,
        sheetName: 'Viáticos',
        columns: EXCEL_COLUMNS,
        data: records
      });
      if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
      App.showToast(`Se exportaron ${records.length.toLocaleString('es-CO')} registros de "${targetPkg.nombre}" exitosamente.`, 'success');
    } catch (err) {
      App.showToast('Error al exportar: ' + err.message, 'error');
    }
  }

  // ─── Exportar Excel de todo un Año Fiscal (Descarga Carpeta ZIP con los Excels) ────
  async function exportExcelYear(year) {
    const yNum = parseInt(year, 10);
    try {
      App.showToast(`Preparando exportación completa para la Vigencia Fiscal ${yNum}...`, 'info');
      
      const yearPkgs = (state.packages || []).filter(p => parseInt(p.anio, 10) === yNum);
      
      if (typeof JSZip !== 'undefined') {
        const zip = new JSZip();
        const folderName = `Año ${yNum}`;
        const zipFolder = zip.folder(folderName);
        
        let allRecordsYear = [];
        
        // 1. Para cada carpeta de la vigencia, generar su archivo Excel individual e incluirlo en el ZIP
        for (const pkg of yearPkgs) {
          const res = await API.getViaticos({ id_paquete: pkg.id_paquete, page: 1, limit: 25000 });
          const pkgRecords = res.data || [];
          allRecordsYear = allRecordsYear.concat(pkgRecords);
          
          let cleanFileName = (pkg.archivo_origen || pkg.nombre || `Carpeta_${pkg.id_paquete}`)
            .replace(/\.xlsx$/i, '')
            .replace(/[/\\?%*:|"<>]/g, '_');
          if (!cleanFileName.toLowerCase().endsWith('.xlsx')) cleanFileName += '.xlsx';

          const buffer = ExcelService.buildWorkbookBuffer({
            sheetName: (pkg.nombre || 'Viáticos').substring(0, 31).replace(/[/\\?*:[\]]/g, '_'),
            columns: EXCEL_COLUMNS,
            data: pkgRecords
          });
          
          if (buffer) {
            zipFolder.file(cleanFileName, buffer);
          }
        }
        
        // 2. Si hay registros acumulados o directamente por año, generar también el Libro Consolidado
        if (allRecordsYear.length === 0) {
          const resYear = await API.getViaticos({ anio: yNum, page: 1, limit: 35000 });
          allRecordsYear = resYear.data || [];
        }
        
        if (allRecordsYear.length > 0) {
          const consolidatedBuffer = ExcelService.buildWorkbookBuffer({
            sheetName: `Consolidado ${yNum}`,
            columns: EXCEL_COLUMNS,
            data: allRecordsYear
          });
          if (consolidatedBuffer) {
            zipFolder.file(`CONSOLIDADO_GENERAL_VIATICOS_${yNum}.xlsx`, consolidatedBuffer);
          }
        }
        
        App.showToast(`Comprimiendo carpeta con ${yearPkgs.length} archivo(s) Excel...`, 'info');
        const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
        
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Año_${yNum}_Ejecuciones_Presupuestales.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
        App.showToast(`¡Carpeta ZIP de la Vigencia ${yNum} descargada exitosamente!`, 'success');
      } else {
        // Respaldo directo en caso de no disponer de JSZip
        const res = await API.getViaticos({ anio: yNum, page: 1, limit: 35000 });
        const records = res.data || [];
        ExcelService.exportToExcel({
          filename: `Viaticos_Vigencia_${yNum}`,
          sheetName: `Viáticos ${yNum}`,
          columns: EXCEL_COLUMNS,
          data: records
        });
        if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
        App.showToast(`Se exportó el reporte consolidado de la vigencia ${yNum}.`, 'success');
      }
    } catch (err) {
      console.error('[ViaticosModule.exportExcelYear] Error:', err);
      App.showToast('Error al exportar año: ' + err.message, 'error');
    }
  }

  // ─── Diccionario de equivalencias de Secretarías ──────────────────────────
  const SECRETARIA_MAP = {
    'DESPACHOGOBER': 'DESPACHO DEL GOBERNADOR',
    'DESPACHO GOBERNADOR': 'DESPACHO DEL GOBERNADOR',
    'HACIENDA': 'SECRETARÍA DE HACIENDA',
    'PLANEACION': 'SECRETARÍA DE PLANEACIÓN',
    'GENERAL': 'SECRETARÍA GENERAL',
    'INFRAESTRUCTURA': 'SECRETARÍA DE INFRAESTRUCTURA',
    'EDUCACION': 'SECRETARÍA DE EDUCACIÓN',
    'AGRICULTURA': 'SECRETARÍA DE AGRICULTURA',
    'INTEGRACION SOCIAL': 'SECRETARÍA DE INTEGRACIÓN SOCIAL',
    'CULTURA': 'SECRETARÍA DE CULTURA Y PATRIMONIO',
    'MINAS': 'SECRETARÍA DE MINAS Y ENERGÍA',
    'GOBIERNO': 'SECRETARÍA DE GOBIERNO Y ACCIÓN COMUNAL',
    'DESARROLLOEMP': 'SECRETARÍA DE DESARROLLO EMPRESARIAL',
    'CONTRATACION': 'SECRETARÍA DE CONTRATACIÓN',
    'AMBIENTE': 'SECRETARÍA DE AMBIENTE Y DESARROLLO SOSTENIBLE',
    'TURISMO': 'SECRETARÍA DE TURISMO',
    'TIC': 'SECRETARÍA TIC Y GOBIERNO ABIERTO',
    'SALUD': 'SECRETARÍA DE SALUD',
    'SECRETARIA DE SALUD': 'SECRETARÍA DE SALUD',
    '704': 'SECRETARÍA DE SALUD',
    '703': 'SECRETARÍA DE SALUD'
  };

  // ─── Conversor de número de serie de fecha de Excel ─────────────────────
  function excelSerialToDate(serial) {
    if (typeof serial !== 'number' || isNaN(serial) || serial <= 0) return null;
    const utcDays = Math.floor(serial - 25569);
    const date = new Date(utcDays * 86400 * 1000);
    const d = String(date.getUTCDate()).padStart(2, '0');
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const y = date.getUTCFullYear();
    return `${d}/${m}/${y}`;
  }

  // ─── Parser Ultra-Robusto de Fechas y Rangos Institucionales ─────────────
  function isValidCalendarDate(d, m, y) {
    const day = parseInt(d, 10);
    const month = parseInt(m, 10);
    const year = parseInt(y, 10);
    if (isNaN(day) || isNaN(month) || isNaN(year)) return false;
    if (year < 1900 || year > 2100) return false;
    if (month < 1 || month > 12) return false;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return day >= 1 && day <= daysInMonth;
  }

  function parseDateRobust(rawVal, resolucionStr, explicitDias) {
    let expD = null;
    if (explicitDias !== undefined && explicitDias !== null && String(explicitDias).trim() !== '') {
      const sExp = String(explicitDias).trim();
      if (/^\d+$/.test(sExp)) {
        const parsed = parseInt(sExp, 10);
        if (parsed > 0) expD = parsed;
      }
    }

    if (rawVal == null || String(rawVal).trim() === '') {
      return { start: null, end: null, dias: expD || 1, raw: null };
    }

    // Las fechas de comisión NO deben extraerse de textos de resoluciones ni actos administrativos
    const rawStr = String(rawVal).trim();

    // Si contiene formato combinado de resolución y fecha (ej: "2752/12/09/2023"), extraer la fecha real
    const comboMatch = rawStr.match(/^\d{3,5}\/(\d{1,2}\/\d{1,2}\/\d{4})$/);
    if (comboMatch) {
      const subD = comboMatch[1];
      const [d, m, y] = subD.split('/');
      if (isValidCalendarDate(d, m, y)) {
        return { start: subD, end: subD, dias: expD || 1, raw: rawVal };
      }
    }

    if (/(?:RES|RESOLUCI[OÓ]N|DECRETO|ACTO|OFICIO|MEMORANDO)/i.test(rawStr) || /^\d{3,5}\//.test(rawStr)) {
      return { start: null, end: null, dias: expD || 1, raw: rawVal, invalid: true };
    }

    if (typeof rawVal === 'number' && rawVal > 30000 && rawVal < 60000) {
      const sDate = excelSerialToDate(rawVal);
      if (sDate) {
        const [d, m, y] = sDate.split('/');
        if (isValidCalendarDate(d, m, y)) {
          return { start: sDate, end: sDate, dias: expD || 1, raw: rawVal };
        }
      }
    }

    if (rawVal instanceof Date) {
      const d = String(rawVal.getUTCDate()).padStart(2, '0');
      const m = String(rawVal.getUTCMonth() + 1).padStart(2, '0');
      const y = rawVal.getUTCFullYear();
      if (isValidCalendarDate(d, m, y)) {
        const dStr = `${d}/${m}/${y}`;
        return { start: dStr, end: dStr, dias: expD || 1, raw: rawVal };
      }
      return { start: null, end: null, dias: expD || 1, raw: rawVal, invalid: true };
    }

    let s = String(rawVal).trim().replace(/\s+/g, '');

    // Formato ISO YYYY-MM-DD
    const isoMatch = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (isoMatch) {
      const y = isoMatch[1];
      const m = isoMatch[2].padStart(2, '0');
      const d = isoMatch[3].padStart(2, '0');
      if (isValidCalendarDate(d, m, y)) {
        const dStr = `${d}/${m}/${y}`;
        return { start: dStr, end: dStr, dias: expD || 1, raw: rawVal };
      }
      return { start: null, end: null, dias: expD || 1, raw: rawVal, invalid: true };
    }

    // Corrección de erratas detectadas en archivos de la Gobernación de Boyacá
    s = s.replace(/\/203$/, '/2023');
    s = s.replace(/\/024$/, '/2024');
    s = s.replace(/\/204$/, '/2024');
    s = s.replace(/(\d{1,2}\/\d{1,2})\/(\d{4})$/, '$1/$2');
    s = s.replace(/,(\/\d{2}\/\d{4})$/, '$1');
    s = s.replace(/\/(\d{2})\/(\d{4})$/, '/$1/$2');
    s = s.replace(/\/096\/(\d{4})$/, '/06/$1');

    // Fechas sin barra entre día y mes o mes y año (ej: 07,08,0908/2023 -> 07,08,09/08/2023)
    s = s.replace(/^(\d{1,2}(?:,\d{1,2})*)(\d{2})\/(\d{4})$/, '$1/$2/$3');
    s = s.replace(/^(\d{1,2}(?:,\d{1,2})*)\/(\d{2})(\d{4})$/, '$1/$2/$3');
    s = s.replace(/^(\d{1,2})\/(\d{2})(\d{4})$/, '$1/$2/$3');
    s = s.replace(/^(\d{1,2})(\d{2})\/(\d{4})$/, '$1/$2/$3');

    const parts = s.split('/').filter(p => p.length > 0);

    if (parts.length === 3) {
      let dayPart = parts[0];
      let month = parts[1].padStart(2, '0');
      let year = parts[2];
      if (year.length === 2) year = '20' + year;
      if (month.length === 3 && month.startsWith('0')) month = month.substring(1);

      const days = dayPart.split(',').map(d => {
        let cl = d.trim().replace(/^0+/, '') || '0';
        if (cl.length === 3 && cl.startsWith('22')) cl = '22';
        return cl;
      }).filter(d => d.length > 0 && !isNaN(parseInt(d, 10)));

      if (days.length > 0) {
        const allDaysValid = days.every(d => isValidCalendarDate(d, month, year));
        if (!allDaysValid) {
          return { start: null, end: null, dias: expD || 1, raw: rawVal, invalid: true };
        }
        if (days.length > 1) {
          const start = `${days[0].padStart(2, '0')}/${month}/${year}`;
          const end = `${days[days.length - 1].padStart(2, '0')}/${month}/${year}`;
          return { start, end, dias: expD || days.length, raw: rawVal };
        }
        const single = `${days[0].padStart(2, '0')}/${month}/${year}`;
        return { start: single, end: single, dias: expD || 1, raw: rawVal };
      }
    } else if (parts.length === 4) {
      let day1Part = parts[0];
      let m1Part = parts[1];
      let day2Part = parts[2];
      let m2Part = parts[3];

      let year = '2023';
      let month2 = '01';

      if (m2Part.length === 4) {
        year = m2Part;
        month2 = day2Part.padStart(2, '0');
        const d1Tokens = day1Part.split(',').filter(Boolean);
        const d2Tokens = [m1Part];
        const startMonth = month2;
        const startValid = d1Tokens.every(d => isValidCalendarDate(d, startMonth, year));
        const endValid = d2Tokens.every(d => isValidCalendarDate(d, month2, year));
        if (startValid && endValid) {
          const start = `${d1Tokens[0].padStart(2, '0')}/${startMonth}/${year}`;
          const end = `${d2Tokens[d2Tokens.length - 1].padStart(2, '0')}/${month2}/${year}`;
          return { start, end, dias: expD || (d1Tokens.length + d2Tokens.length), raw: rawVal };
        }
      }
    } else if (parts.length >= 5) {
      let year = parts[parts.length - 1];
      if (year.length === 2) year = '20' + year;
      let endMonth = parts[parts.length - 2].padStart(2, '0');
      let endDays = parts[parts.length - 3].split(',').filter(Boolean);
      let startMonth = parts[1].padStart(2, '0');
      let startDays = parts[0].split(',').filter(Boolean);

      const startValid = startDays.every(d => isValidCalendarDate(d, startMonth, year));
      const endValid = endDays.every(d => isValidCalendarDate(d, endMonth, year));
      if (startValid && endValid) {
        const start = `${(startDays[0] || '01').padStart(2, '0')}/${startMonth}/${year}`;
        const end = `${(endDays[endDays.length - 1] || '01').padStart(2, '0')}/${endMonth}/${year}`;
        const dias = expD || ((startDays.length || 1) + (endDays.length || 1));
        return { start, end, dias, raw: rawVal };
      }
    }

    const mMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (mMatch) {
      let yr = mMatch[3];
      if (yr.length === 2) yr = '20' + yr;
      const d = mMatch[1].padStart(2, '0');
      const mo = mMatch[2].padStart(2, '0');
      if (isValidCalendarDate(d, mo, yr)) {
        const dStr = `${d}/${mo}/${yr}`;
        return { start: dStr, end: dStr, dias: expD || 1, raw: rawVal };
      }
      return { start: null, end: null, dias: expD || 1, raw: rawVal, invalid: true };
    }

    // Si el formato no corresponde a una fecha reconocible, no inventar fechas ni duración
    return { start: null, end: null, dias: expD || 1, raw: rawVal, invalid: true };
  }

  // ─── Procesar e Importar Excel vinculado a un Paquete ────────────────────────
  async function processAndImportPackageExcel(file, id_paquete, options = {}) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const allRows = [];
          for (const sheetName of workbook.SheetNames) {
            const sheet = workbook.Sheets[sheetName];
            const sheetData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
            if (!sheetData || sheetData.length < 2) continue;

            let headerIdx = -1;
            for (let i = 0; i < Math.min(sheetData.length, 12); i++) {
              const r = sheetData[i] || [];
              const str = r.map(c => String(c).toUpperCase()).join(' ');
              if (str.includes('NOMBRE') || str.includes('SERVIDOR') || str.includes('FECHA')) {
                headerIdx = i;
                break;
              }
            }
            if (headerIdx === -1) headerIdx = 0;
            const headerRow = sheetData[headerIdx] || [];
            let colNom = -1, colFecha = -1, colDest = -1, colVal = -1, colRes = -1, colSaldo = -1, colObs = -1, colDias = -1;
            headerRow.forEach((c, idx) => {
              const u = String(c).toUpperCase();
              if (u.includes('NOMBRE') || u.includes('SERVIDOR')) colNom = idx;
              else if (u.includes('FECHA')) colFecha = idx;
              else if (u.includes('DÍA') || u.includes('DIA') || u.includes('DURAC')) colDias = idx;
              else if (u.includes('LUGAR') || u.includes('DESTINO')) colDest = idx;
              else if (u.includes('VALOR') || u.includes('TOTAL')) colVal = idx;
              else if (u.includes('RESOL') || u.includes('ACTO')) colRes = idx;
              else if (u.includes('SALDO')) colSaldo = idx;
              else if (u.includes('OBS')) colObs = idx;
            });
            if (colNom === -1) colNom = 0;
            if (colFecha === -1) colFecha = colNom + 1;
            if (colDest === -1) colDest = colFecha + 1;
            if (colVal === -1) colVal = colDest + 1;
            if (colSaldo === -1 || colSaldo <= colVal) colSaldo = colVal + 1;
            if (colObs === -1 || colObs <= colVal) colObs = colVal + 2;

            for (let rIdx = headerIdx + 1; rIdx < sheetData.length; rIdx++) {
              const row = sheetData[rIdx] || [];
              const nom = row[colNom];
              if (!nom) continue;
              const nomStr = String(nom).trim();
              if (['TOTAL', 'SUBTOTAL', 'SALDO', 'FIRMA'].includes(nomStr.toUpperCase())) continue;
              const rawFecha = row[colFecha];
              const explicitDias = colDias !== -1 ? row[colDias] : null;
              const resolVal = colRes !== -1 && row[colRes] ? String(row[colRes]).trim() : '';
              const destVal = colDest !== -1 && row[colDest] ? String(row[colDest]).trim() : 'SIN ESPECIFICAR';
              const valNum = colVal !== -1 && row[colVal] != null ? cleanMoneyNum(row[colVal]) : null;
              const valor = valNum !== null ? valNum : 0;
              const saldoVal = colSaldo !== -1 && row[colSaldo] != null ? cleanMoneyNum(row[colSaldo]) : null;
              const obsVal = colObs !== -1 && row[colObs] ? String(row[colObs]).trim() : '';

              const dInfo = (typeof parseDateRobust === 'function') ? parseDateRobust(rawFecha, resolVal, explicitDias) : { start: null, end: null, dias: explicitDias ? parseInt(explicitDias, 10) : null };

              let detectedObs = obsVal;
              let hasSinViaticoText = isSinViaticoText(detectedObs) || isSinViaticoText(resolVal) || isSinViaticoText(destVal);
              if (!hasSinViaticoText) {
                for (let c = 0; c < row.length; c++) {
                  if (c !== colNom && isSinViaticoText(row[c])) {
                    hasSinViaticoText = true;
                    if (!detectedObs) detectedObs = String(row[c]).trim();
                    break;
                  }
                }
              }

              const esSinViatico = hasSinViaticoText || (valor === 0 && (detectedObs ? isSinViaticoText(detectedObs) : true));
              const finalEstado = esSinViatico ? 'Sin Viático' : 'Aprobada';
              const finalValor = esSinViatico ? 0 : valor;
              const finalValorDiario = (esSinViatico || !dInfo.dias || dInfo.dias <= 0) ? 0 : (finalValor > 0 ? parseFloat((finalValor / dInfo.dias).toFixed(2)) : 0);
              const finalObs = detectedObs || (esSinViatico ? 'SIN VIÁTICOS' : 'Carga masiva Excel');

              allRows.push({
                persona: nomStr,
                dependencia: (typeof SECRETARIA_MAP !== 'undefined' && SECRETARIA_MAP[sheetName.trim().toUpperCase()]) || sheetName,
                destino: destVal,
                motivo: 'Comisión institucional de servicios',
                fechaInicio: dInfo.start,
                fechaFin: dInfo.end,
                dias: dInfo.dias || 1,
                valorDiario: finalValorDiario,
                valorTotal: finalValor,
                estado: finalEstado,
                observaciones: finalObs,
                numeroResolucion: resolVal,
                saldo: saldoVal,
                id_paquete
              });
            }
          }

          let bulkRes = { resumen: { totalFilas: 0, insertados: 0, actualizados: 0, duplicadosOmitidos: 0, omitidos: 0, totalValor: 0, hojasProcesadas: (workbook.SheetNames || []).length }, errores: [], advertencias: [] };
          const hojasProcesadas = workbook.SheetNames ? [...workbook.SheetNames] : [];
          if (allRows.length > 0) {
            bulkRes = await API.bulkCreateViaticos({
              rows: allRows,
              hojasProcesadas,
              id_paquete,
              nombreArchivo: file?.name,
              actualizarExistentes: Boolean(options.actualizarExistentes || options.modo === 'actualizar'),
              modo: options.modo || 'insertar'
            });
            if (!options.silent) {
              const msg = (bulkRes && bulkRes.message) || `Se procesaron ${allRows.length.toLocaleString('es-CO')} viáticos en esta vigencia.`;
              App.showToast(msg, 'success');
            }
          }
          resolve({ count: allRows.length, hojasProcesadas, fileName: file?.name, bulkRes });
        } catch (parseErr) {
          console.error('[processAndImportPackageExcel] Error:', parseErr);
          reject(parseErr);
        }
      };
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  }



  const EXCEL_COLUMNS = [
    { header: 'Código Solicitud', key: 'radicado', width: 18, sample: 'VIT-2026-00012' },
    { header: 'No. Resolución', key: 'numeroResolucion', width: 20, sample: '1240/15/06/2024' },
    { header: 'Cédula', key: 'documento', width: 15, sample: '1049601234' },
    { header: 'Servidor Público', key: 'persona', width: 32, sample: 'GARCIA MARTINEZ LUIS FERNANDO' },
    { header: 'Dependencia', key: 'dependencia', width: 30, sample: 'SECRETARÍA DE HACIENDA' },
    { header: 'Cargo', key: 'cargo', width: 26, sample: 'PROFESIONAL UNIVERSITARIO' },
    { header: 'Destino', key: 'destino', width: 28, sample: 'BOGOTÁ D.C.' },
    { header: 'Fecha Salida', key: 'fechaInicio', width: 16, sample: '20/05/2026' },
    { header: 'Fecha Retorno', key: 'fechaFin', width: 16, sample: '22/05/2026' },
    { header: 'Días', key: 'dias', width: 10, sample: '3' },
    { header: 'Valor Diario', key: 'valorDiario', width: 16, sample: '120000', format: (v) => formatCOP(v) },
    { header: 'Total Viáticos', key: 'valorTotal', width: 18, sample: '360000', format: (v) => formatCOP(v) },
    { header: 'Saldo COP', key: 'saldo', width: 18, sample: '45000000', format: (v) => v != null ? formatCOP(v) : '' },
    { header: 'Objeto Comisión', key: 'motivo', width: 35, sample: 'Capacitación en gestión tributaria - DIAN' },
    { header: 'Estado', key: 'estado', width: 16, sample: 'Aprobada' },
  ];

  async function exportExcel() {
    try {
      App.showToast('Generando archivo Excel...', 'info');
      const res = await API.getViaticos({ ...state.filters, ...state.advancedFilters, page: 1, limit: 10000 });
      const records = res.data || state.data;
      ExcelService.exportToExcel({
        filename: 'Talento360_Viaticos_Institucionales',
        sheetName: 'Viáticos',
        columns: EXCEL_COLUMNS,
        data: records
      });
      if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
      App.showToast(`Se exportaron ${records.length} registros de viáticos exitosamente.`, 'success');
    } catch (err) {
      App.showToast('Error al exportar: ' + err.message, 'error');
    }
  }

  function openImportModal() {
    if (typeof XLSX === 'undefined') {
      App.showToast('La biblioteca de Excel (SheetJS) aún no se ha cargado. Recarga la página.', 'error');
      return;
    }

    if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.modalOpen();

    const existing = document.getElementById('excel-vit-modal-overlay');
    if (existing) existing.remove();

    let selectedFile = null;

    const overlay = document.createElement('div');
    overlay.id = 'excel-vit-modal-overlay';
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal-box excel-import-modal-box" style="max-width: 680px; width: 95%;">
        <div class="modal-header">
          <div class="modal-header-info">
            <h2 class="modal-title" style="display:flex; align-items:center; gap:8px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--color-green-bright)" stroke-width="2" style="width:24px; height:24px;">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10 9 9 9 8 9"></polyline>
              </svg>
              Carga Masiva de Viáticos Institucionales
            </h2>
            <p class="modal-desc">Cargue un archivo Excel (.xlsx o .xls) institucional para importar o actualizar comisiones y viáticos con soporte para múltiples secretarías/hojas.</p>
          </div>
          <button class="modal-close is-cancel-btn btn-wizard-cancel" id="btn-close-vit-import" title="Cancelar importación y salir" aria-label="Cancelar importación">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;flex-shrink:0;" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            <span>Cancelar</span>
          </button>
        </div>

        <div class="modal-body" style="padding: 20px 24px; max-height: 75vh; overflow-y: auto;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; background:var(--color-bg-secondary, rgba(255,255,255,0.04)); padding:8px 14px; border-radius:8px; border:1px solid var(--color-border); flex-wrap:wrap; gap:8px;">
            <span style="font-size:12px; color:var(--text-muted);">¿Necesitas la plantilla oficial para diligenciar?</span>
            <button type="button" class="btn btn-outline btn-sm" onclick="ViaticosModule.downloadOfficialTemplate()" style="font-size:12px; padding:4px 10px; display:inline-flex; align-items:center; gap:5px; font-weight:600;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:13px;height:13px;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
              Descargar Plantilla Oficial Excel
            </button>
          </div>

          <!-- Sección de Selección y Confirmación de Archivo -->
          <div id="vit-upload-section">
            <div class="excel-dropzone" id="vit-excel-dropzone">
              <input type="file" id="vit-excel-file-input" accept=".xlsx, .xls" style="display:none;" />
              <div class="excel-dropzone-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--color-green-bright)" stroke-width="2" style="width:48px;height:48px;">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="17 8 12 3 7 8"></polyline>
                  <line x1="12" y1="3" x2="12" y2="15"></line>
                </svg>
              </div>
              <p class="excel-dropzone-title" id="dropzone-vit-main-text">
                Haz clic para seleccionar o arrastra aquí tu archivo Excel
              </p>
              <p class="excel-dropzone-sub">
                Formatos soportados: archivos Excel (.xlsx, .xls)
              </p>
            </div>

            <!-- Previsualización del archivo seleccionado con opción de cancelar/cambiar -->
            <div id="vit-file-preview" style="display:none; margin-top: 16px;">
              <div class="excel-file-preview-card">
                <div class="excel-file-preview-left">
                  <div class="excel-file-preview-icon">
                    📊
                  </div>
                  <div class="excel-file-preview-info">
                    <div id="vit-file-name" class="excel-file-preview-name"></div>
                    <div id="vit-file-size" class="excel-file-preview-size"></div>
                  </div>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-change-file-vit" style="font-size: 12px; padding: 6px 14px; font-weight: 600;">
                  Cambiar archivo
                </button>
              </div>

              <!-- Cuadro Informativo de Confirmación Previa -->
              <div class="excel-notice-card">
                <div class="excel-notice-icon">📋</div>
                <div class="excel-notice-content">
                  <strong>Confirmación de Carga Masiva</strong>
                  <p>Al confirmar la importación, se procesarán todas las hojas de cálculo del archivo institucional correspondientes a cada secretaría para registrar o actualizar los viáticos en la base de datos institucional.</p>
                </div>
              </div>
            </div>
          </div>

          <!-- Mensaje de Aceptación y Resultados (Aparece tras procesar con éxito) -->
          <div id="vit-import-result" style="display:none;"></div>
        </div>

        <div class="modal-footer" id="vit-import-footer" style="padding: 16px 24px; display:flex; justify-content:flex-end; gap:12px; border-top: 1px solid var(--color-border);">
          <button type="button" class="btn btn-primary" id="btn-confirm-vit-import" disabled style="display:inline-flex; align-items:center; gap:8px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span id="btn-confirm-vit-text">Confirmar Importación</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const closeBtn = overlay.querySelector('#btn-close-vit-import');
    const cancelBtn = overlay.querySelector('#btn-cancel-vit-import') || closeBtn;
    const dropzone = overlay.querySelector('#vit-excel-dropzone');
    const fileInput = overlay.querySelector('#vit-excel-file-input');
    const filePreview = overlay.querySelector('#vit-file-preview');
    const fileNameEl = overlay.querySelector('#vit-file-name');
    const fileSizeEl = overlay.querySelector('#vit-file-size');
    const changeFileBtn = overlay.querySelector('#btn-change-file-vit');
    const confirmBtn = overlay.querySelector('#btn-confirm-vit-import');
    const confirmText = overlay.querySelector('#btn-confirm-vit-text');
    const uploadSection = overlay.querySelector('#vit-upload-section');
    const resultDiv = overlay.querySelector('#vit-import-result');
    const modalFooter = overlay.querySelector('#vit-import-footer');

    let importFinished = false;
    let isImportingNow = false;
    const attemptCloseModal = () => {
      if (isImportingNow) return;
      if (selectedFile && !importFinished) {
        const existingWarn = overlay.querySelector('#vit-import-discard-banner');
        if (existingWarn) {
          existingWarn.remove();
          return;
        }
        const warn = document.createElement('div');
        warn.id = 'vit-import-discard-banner';
        warn.style.cssText = 'position:fixed; inset:0; z-index:20; background:rgba(15,23,42,0.52); display:flex; align-items:center; justify-content:center; padding:16px;';
        warn.innerHTML = `
          <div style="background:var(--bg-card,#ffffff); border:1px solid rgba(239,68,68,0.3); border-radius:16px; max-width:410px; width:100%; padding:20px 22px; box-shadow:0 20px 48px rgba(0,0,0,0.22);">
            <div style="font-size:15px; font-weight:800; color:var(--text-primary); margin-bottom:6px;">¿Salir sin importar el archivo?</div>
            <p style="font-size:13px; color:var(--text-secondary); margin:0 0 16px; line-height:1.5;">
              Tienes seleccionado <strong>${escHtml(selectedFile.name)}</strong> listo para procesar. Si sales ahora, se perderá la carga pendiente.
            </p>
            <div style="display:flex; justify-content:flex-end; gap:10px;">
              <button type="button" class="btn btn-secondary btn-sm" id="vit-discard-stay">Continuar aquí</button>
              <button type="button" class="btn btn-danger btn-sm" id="vit-discard-leave" style="background:#dc2626; color:#fff; border:none;">Salir y descartar</button>
            </div>
          </div>
        `;
        overlay.appendChild(warn);
        warn.querySelector('#vit-discard-stay')?.addEventListener('click', () => warn.remove());
        warn.querySelector('#vit-discard-leave')?.addEventListener('click', () => overlay.remove());
        return;
      }
      overlay.remove();
    };
    closeBtn?.addEventListener('click', attemptCloseModal);
    if (cancelBtn && cancelBtn !== closeBtn) cancelBtn.addEventListener('click', attemptCloseModal);

    const resetSelection = () => {
      selectedFile = null;
      fileInput.value = '';
      dropzone.style.display = 'block';
      filePreview.style.display = 'none';
      confirmBtn.disabled = true;
      confirmText.textContent = 'Confirmar Importación';
      const sc = overlay.querySelector('#vit-import-sheets-chips'); if (sc) sc.remove();
    };

    changeFileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      resetSelection();
      fileInput.click();
    });

    const selectFile = (file) => {
      if (!file) return;
      if (file.name.startsWith('~$')) {
        App.showToast('Archivo temporal de bloqueo (~$). Cierra Excel y selecciona el original.', 'error');
        fileInput.value = '';
        return;
      }
      if (!file.name.match(/\.(xlsx|xls)$/i)) {
        App.showToast('Por favor selecciona un archivo Excel (.xlsx o .xls).', 'error');
        fileInput.value = '';
        return;
      }
      selectedFile = file;

      fileNameEl.textContent = file.name;
      const sizeKb = (file.size / 1024);
      fileSizeEl.textContent = sizeKb >= 1024
        ? `${(sizeKb / 1024).toFixed(2)} MB`
        : `${sizeKb.toFixed(1)} KB`;

      dropzone.style.display = 'none';
      filePreview.style.display = 'block';
      confirmBtn.disabled = false;
      confirmText.textContent = 'Confirmar Importación';

      // Inspección y vista previa en tiempo real de las hojas y dependencias del Excel
      if (typeof XLSX !== 'undefined') {
        const reader = new FileReader();
        reader.onload = (re) => {
          try {
            const wb = XLSX.read(new Uint8Array(re.target.result), { type: 'array' });
            let sheetChips = overlay.querySelector('#vit-import-sheets-chips');
            if (!sheetChips) {
              const noticeCard = overlay.querySelector('.excel-notice-card');
              if (noticeCard) {
                const previewWrap = document.createElement('div');
                previewWrap.id = 'vit-import-sheets-chips';
                previewWrap.style.marginTop = '12px';
                noticeCard.parentNode.insertBefore(previewWrap, noticeCard);
                sheetChips = previewWrap;
              }
            }
            if (sheetChips && wb.SheetNames && wb.SheetNames.length) {
              const sheetsInfo = wb.SheetNames.map(sName => {
                const ws = wb.Sheets[sName];
                const rowsCount = ws ? Math.max(0, XLSX.utils.sheet_to_json(ws, { header: 1 }).length - 1) : 0;
                return { name: sName, rows: rowsCount };
              });
              sheetChips.innerHTML = renderExcelSheetsPreviewHtml(sheetsInfo);
            }
          } catch (err) {
            console.warn('Error previewing sheets in import modal:', err);
          }
        };
        reader.readAsArrayBuffer(file);
      }
    };

    dropzone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length) selectFile(e.target.files[0]);
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('excel-dropzone-dragover');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('excel-dropzone-dragover');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('excel-dropzone-dragover');
      if (e.dataTransfer.files && e.dataTransfer.files.length) selectFile(e.dataTransfer.files[0]);
    });

    // ─── Confirmación y procesamiento masivo con SheetJS ────────────────────
    confirmBtn.addEventListener('click', async () => {
      if (!selectedFile) return;

      isImportingNow = true;
      confirmBtn.disabled = true;
      if (cancelBtn) cancelBtn.disabled = true;
      confirmText.innerHTML = `
        <span class="btn-progress-pulse" aria-hidden="true"></span>
        Procesando Carga Masiva...
      `;
      App.showToast('Leyendo archivo y hojas de cálculo... Por favor espere.', 'info');

      try {
        const fileBuffer = await selectedFile.arrayBuffer();
        const workbook = XLSX.read(new Uint8Array(fileBuffer), { type: 'array', cellDates: true });

        if (!workbook.SheetNames || !workbook.SheetNames.length) {
          throw new Error('El archivo no contiene hojas de cálculo disponibles.');
        }

        const allRows = [];
        const hojasProcesadas = [];

        for (const sheetName of workbook.SheetNames) {
          const ws = workbook.Sheets[sheetName];
          if (!ws) continue;
          hojasProcesadas.push(sheetName);

          const sheetData = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
          if (!sheetData || !sheetData.length) continue;

          // Detectar nombre oficial de la secretaría desde celdas de encabezado B2/B3
          let secName = SECRETARIA_MAP[sheetName.trim().toUpperCase()] || sheetName.trim();
          for (let rIdx = 0; rIdx < Math.min(4, sheetData.length); rIdx++) {
            const rRow = sheetData[rIdx] || [];
            for (let cIdx = 0; cIdx < Math.min(5, rRow.length); cIdx++) {
              const cVal = String(rRow[cIdx] || '').trim().toUpperCase();
              if (cVal.includes('SECRETARIA') || cVal.includes('DESPACHO')) {
                secName = String(rRow[cIdx]).trim().toUpperCase();
                break;
              }
            }
          }

          // Buscar fila de encabezado
          let headerIdx = -1;
          for (let rIdx = 0; rIdx < Math.min(8, sheetData.length); rIdx++) {
            const rRow = sheetData[rIdx] || [];
            if (rRow.some(cell => {
              const sCell = String(cell || '').trim().toUpperCase();
              return sCell.includes('NOMBRE') || sCell.includes('FUNCIONARIO') || sCell.includes('SERVIDOR');
            })) {
              headerIdx = rIdx;
              break;
            }
          }

          if (headerIdx === -1) {
            // Intento de formato plano estándar (con Cédula / Documento)
            const jsonRows = XLSX.utils.sheet_to_json(ws);
            if (jsonRows && jsonRows.length) {
              jsonRows.forEach(jr => {
                const persona = (jr['Servidor Público'] || jr['Nombre Completo'] || jr.persona || jr.nombre || '').toString().trim();
                if (persona) {
                  allRows.push({
                    persona,
                    documento: (jr['Cédula'] || jr.documento || jr.cedula || '').toString().trim(),
                    dependencia: (jr['Dependencia'] || jr.dependencia || secName).toString().trim(),
                    cargo: (jr['Cargo'] || jr.cargo || '').toString().trim(),
                    destino: (jr['Destino'] || jr.destino || 'SIN ESPECIFICAR').toString().trim(),
                    fechaInicio: (jr['Fecha Salida'] || jr['Fecha Inicio'] || jr.fechaInicio || '').toString().trim(),
                    fechaFin: (jr['Fecha Retorno'] || jr['Fecha Fin'] || jr.fechaFin || '').toString().trim(),
                    dias: (jr['Días'] !== undefined && jr['Días'] !== null && String(jr['Días']).trim() !== '') ? parseInt(jr['Días'], 10) : ((jr.dias !== undefined && jr.dias !== null && String(jr.dias).trim() !== '') ? parseInt(jr.dias, 10) : null),
                    valorDiario: parseFloat(jr['Valor Diario'] || jr.valorDiario || 0) || 0,
                    valorTotal: parseFloat(jr['Valor Total'] || jr.valorTotal || 0) || 0,
                    estado: (jr['Estado'] || jr.estado || 'Aprobada').toString().trim(),
                    observaciones: (jr['Observaciones'] || jr.observaciones || 'Carga masiva Excel').toString().trim(),
                    numeroResolucion: (jr['No. Resolución'] || jr.numeroResolucion || '').toString().trim(),
                    saldo: jr['Saldo COP'] != null ? parseFloat(jr['Saldo COP']) : null,
                    hoja: sheetName
                  });
                }
              });
            }
            continue;
          }

          // Mapear columnas según el encabezado de la hoja
          const headerRow = sheetData[headerIdx] || [];
          let colNombre = -1;
          let colFecha = -1;
          let colDias = -1;
          let colDestino = -1;
          let colResolucion = -1;
          let colValor = -1;
          let colSaldo = -1;
          let colObs = -1;

          headerRow.forEach((cell, idx) => {
            const hStr = String(cell || '').trim().toUpperCase();
            if (hStr.includes('NOMBRE') || hStr.includes('FUNCIONARIO') || hStr.includes('SERVIDOR')) colNombre = idx;
            else if (hStr.includes('FECHA')) colFecha = idx;
            else if (hStr.includes('DÍA') || hStr.includes('DIA') || hStr.includes('DURAC')) colDias = idx;
            else if (hStr.includes('LUGAR') || hStr.includes('DESTINO') || hStr.includes('COMISION')) colDestino = idx;
            else if (hStr.includes('RESOLUCION') || hStr.includes('RESOL') || hStr.includes('ACTO')) colResolucion = idx;
            else if (hStr.includes('VALOR') || hStr.includes('TOTAL') || hStr.includes('COSTO')) colValor = idx;
            else if (hStr.includes('SALDO')) colSaldo = idx;
            else if (hStr.includes('OBSERVACION') || hStr.includes('OBS')) colObs = idx;
          });

          if (colNombre === -1) colNombre = 0;
          if (colFecha === -1) colFecha = colNombre + 1;
          if (colDestino === -1) colDestino = colFecha + 1;
          if (colResolucion === -1) colResolucion = colDestino + 1;
          if (colValor === -1) colValor = colResolucion + 1;
          if (colSaldo === -1 || colSaldo <= colValor) colSaldo = colValor + 1;
          if (colObs === -1 || colObs <= colValor) colObs = colValor + 2;

          // Iterar filas de datos
          for (let rIdx = headerIdx + 1; rIdx < sheetData.length; rIdx++) {
            const row = sheetData[rIdx] || [];
            const nomVal = row[colNombre];
            if (!nomVal) continue;

            const nomStr = String(nomVal).trim();
            const nomUpper = nomStr.toUpperCase();
            if (['TOTAL', 'SUBTOTAL', 'SALDO', 'FIRMA', 'RESUMEN'].includes(nomUpper)) continue;

            const rawFecha = row[colFecha];
            const explicitDias = colDias !== -1 ? row[colDias] : null;
            const resolVal = row[colResolucion] ? String(row[colResolucion]).trim() : '';
            const destinoVal = row[colDestino] ? String(row[colDestino]).trim().toUpperCase() : 'SIN ESPECIFICAR';
            const valNum = colValor !== -1 && row[colValor] != null ? cleanMoneyNum(row[colValor]) : null;
            const valor = valNum !== null ? valNum : 0;
            const saldoVal = colSaldo !== -1 && row[colSaldo] != null ? cleanMoneyNum(row[colSaldo]) : null;
            const obsVal = row[colObs] ? String(row[colObs]).trim() : '';

            const dInfo = parseDateRobust(rawFecha, resolVal, explicitDias);
            const dias = dInfo.dias || 1;

            let detectedObs = obsVal;
            let hasSinViaticoText = isSinViaticoText(detectedObs) || isSinViaticoText(resolVal) || isSinViaticoText(destinoVal);
            if (!hasSinViaticoText) {
              for (let c = 0; c < row.length; c++) {
                if (c !== colNombre && isSinViaticoText(row[c])) {
                  hasSinViaticoText = true;
                  if (!detectedObs) detectedObs = String(row[c]).trim();
                  break;
                }
              }
            }

            const esSinViatico = hasSinViaticoText || (valor === 0 && (detectedObs ? isSinViaticoText(detectedObs) : true));
            const finalEstado = esSinViatico ? 'Sin Viático' : 'Aprobada';
            const finalValor = esSinViatico ? 0 : valor;
            const finalValorDiario = (esSinViatico || !dias || dias <= 0) ? 0 : (finalValor > 0 ? parseFloat((finalValor / dias).toFixed(2)) : 0);
            const finalObs = detectedObs || (esSinViatico ? 'SIN VIÁTICOS' : 'Carga masiva Excel');

            allRows.push({
              persona: nomStr,
              dependencia: secName,
              destino: destinoVal,
              motivo: 'Comisión institucional de servicios',
              fechaInicio: dInfo.start,
              fechaFin: dInfo.end,
              dias: dias || 1,
              valorDiario: finalValorDiario,
              valorTotal: finalValor,
              estado: finalEstado,
              observaciones: finalObs,
              numeroResolucion: resolVal,
              saldo: saldoVal,
              hoja: sheetName
            });
          }
        }

        if (!allRows.length) {
          throw new Error('No se detectaron registros válidos de viáticos en el archivo.');
        }

        App.showToast(`Importando ${allRows.length.toLocaleString('es-CO')} viáticos en ${hojasProcesadas.length} secretarías...`, 'info');

        const res = await API.bulkCreateViaticos({ rows: allRows, hojasProcesadas, nombreArchivo: selectedFile?.name });
        if (typeof Fx !== 'undefined' && Fx.play) Fx.play('success');

        const { resumen = {}, errores = [] } = res;

        // Ocultar sección de carga y mostrar resultados exactos
        importFinished = true;
        isImportingNow = false;
        if (closeBtn) {
          closeBtn.disabled = false;
          closeBtn.innerHTML = '<span aria-hidden="true">✕</span> Cerrar';
        }
        if (cancelBtn && cancelBtn !== closeBtn) {
          cancelBtn.disabled = false;
          cancelBtn.innerHTML = '<span aria-hidden="true">✕</span> Cerrar';
        }
        uploadSection.style.display = 'none';
        resultDiv.style.display = 'block';
        resultDiv.innerHTML = buildBulkImportSummaryHtml({
          fileName: selectedFile.name,
          resumen: {
            ...resumen,
            totalFilas: resumen.totalFilas ?? allRows.length
          },
          hojasProcesadas,
          errores,
          advertencias: res.advertencias || []
        });

        modalFooter.innerHTML = `
          <button type="button" class="btn btn-primary" id="btn-accept-vit-import" style="min-width: 140px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; gap: 8px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:17px;height:17px;">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            Aceptar
          </button>
        `;

        const acceptBtn = modalFooter.querySelector('#btn-accept-vit-import');
        acceptBtn.addEventListener('click', async () => {
          overlay.remove();
          App.showToast(`Carga masiva finalizada: ${resumen.insertados || 0} creados, ${resumen.actualizados || 0} actualizados.`, 'success');
          await load();
          loadStats();
        });

      } catch (err) {
        isImportingNow = false;
        App.showToast('Error al importar: ' + err.message, 'error');
        confirmBtn.disabled = false;
        confirmText.textContent = 'Reintentar Importación';
        if (cancelBtn) cancelBtn.disabled = false;
      }
    });
  }

  async function downloadOfficialTemplate() {
    try {
      const url = 'plantillas/PLANTILLA_VIATICOS.xlsx';
      const filename = 'PLANTILLA_VIATICOS.xlsx';
      if (typeof ExcelService !== 'undefined' && ExcelService.downloadStaticTemplate) {
        await ExcelService.downloadStaticTemplate(url, filename);
      } else {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      }
      if (typeof FX !== 'undefined' && FX.Sound) FX.Sound.confirm();
      if (typeof Fx !== 'undefined' && Fx.play) Fx.play('success');
      App.showToast('Plantilla oficial institucional de Viáticos descargada exitosamente.', 'success');
    } catch (err) {
      console.error('[ViaticosModule] Error al descargar plantilla oficial:', err);
      const a = document.createElement('a');
      a.href = 'plantillas/PLANTILLA_VIATICOS.xlsx';
      a.download = 'PLANTILLA_VIATICOS.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      App.showToast('Descargando plantilla oficial de Viáticos...', 'info');
    }
  }

  return {
    render,
    enterYear,
    backToYears,
    enterPackage,
    backToYearPackages,
    backToPackages,
    openCreateYearModal,
    openEditYearModal,
    confirmDeleteYear,
    openCreatePackageModal,
    openEditPackageModal,
    confirmDeletePackage,
    exportExcelPackage,
    exportExcelYear,
    openCreate,
    openView,
    openEdit,
    openStatusPicker,
    selectQuickStatus,
    confirmDelete,
    applyFilters,
    onSearchInput,
    clearFilters,
    openAdvancedFiltersModal,
    goPage,
    calcTotal,
    onValorTotalManualChange,
    initSaldoPresupuestal,
    updateCalculatedSaldo,
    onSaldoManualInput,
    resetSaldoPresupuestal,
    onNombreInput,
    onDocInput,
    selectEmployee,
    clearSelectedEmployee,
    onAprobadoInput,
    selectAprobador,
    onTipoDestinoChange,
    onDeptoChange,
    updateDestinoFinal,
    onDestinoManualInput,
    onDatesChange,
    onEstadoChange,
    onFileSelected,
    removeUploadedFile,
    openUploadSoporteModal,
    viewSoporte,
    downloadSoporte,
    onCurrencyInput,
    formatCOPInput,
    exportExcel,
    openImportModal,
    downloadOfficialTemplate,
    downloadTemplate: downloadOfficialTemplate,
    toggleActionsDropdown,
    closeActionsDropdown,
    handleDropdownKeydown,
    switchFichaTab,
    switchFormTab,
    copyFichaText,
    saveCreate,
    saveEdit,
    onRankingSearchInput,
    onRankingFilterChange,
    clearRankingFilters,
    loadRanking,
    changeRankingLimit,
    exportRankingExcel,
    renderSkeletonTable,
    load,
  };
})();
window.ViaticosModule = ViaticosModule;
