/* ═══════════════════════════════════════════════════════════════════════════
   horarios.js — Módulo de Horarios y Modalidades de Trabajo (Talento 360)
   Gestión de esquemas laborales: Presencial, Teletrabajo, Trabajo en casa y Horario flexible.
   ═══════════════════════════════════════════════════════════════════════════ */

const HorariosModule = (() => {
  let mainContainer = null;
  const MODALIDADES = ['Todas', 'Teletrabajo', 'Trabajo en casa', 'Horario flexible'];
  const ESTADOS = ['Todos', 'Activa', 'Pendiente', 'En revisión', 'Caducada', 'Finalizada'];
  const INSTITUTIONAL_DEPENDENCIAS = [
    'CONTROL INTERNO DE GESTION',
    'DESPACHO GOBERNADOR',
    'DIRECCIÓN DE GESTIÓN DE TALENTO HUMANO',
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
  let dependenciasCatalog = [...INSTITUTIONAL_DEPENDENCIAS];

  let state = {
    data: [],
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1,
    filters: { q: '', modalidad: 'Todas', estado: '', dependencia: '' },
    advancedFilters: {},
    sort: 'consecutivo',
    order: 'asc',
    stats: {},
  };

  let employeeSearchTimeout = null;
  let currentMinConsecutivo = 1;

  // ─── Badges de Modalidad y Estado ──────────────────────────────────────────
  function badgeClass(estado) {
    const e = (estado || '').toLowerCase();
    if (e.includes('activa') || e.includes('aprobad')) return 'badge--aprobada';
    if (e.includes('caducad') || e.includes('finaliz')) return 'badge--finalizada';
    if (e.includes('revis')) return 'badge--revision';
    if (e.includes('rechazad')) return 'badge--rechazada';
    return 'badge--pendiente';
  }

  function estadoBadge(estado) {
    return `<span class="badge ${badgeClass(estado)}">${escHtml(estado || 'Activa')}</span>`;
  }

  function modalidadBadge(modalidad) {
    const m = (modalidad || '').toLowerCase();
    if (m.includes('teletrabajo')) {
      return `<span class="badge badge--teletrabajo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg> Teletrabajo</span>`;
    }
    if (m.includes('casa')) {
      return `<span class="badge badge--trabajo-casa"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg> Trabajo en casa</span>`;
    }
    if (m.includes('flexible')) {
      return `<span class="badge badge--horario-flex"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> Horario flexible</span>`;
    }
    return `<span class="badge badge--presencial"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-3"/></svg> Presencial</span>`;
  }

  // ─── Formateo de Fechas y Cédula ───────────────────────────────────────────
  function formatDate(dStr) {
    if (!dStr) return '<span class="text-muted">Sin definir</span>';
    try {
      const parts = dStr.split('T')[0].split('-');
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      return dStr;
    } catch {
      return dStr;
    }
  }

  function formatCedulaDots(val) {
    if (!val) return '';
    const clean = String(val).replace(/\D/g, '');
    if (!clean) return String(val);
    return clean.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function switchFichaTab(tabId) {
    const container = document.querySelector('.ficha-wrapper');
    if (!container) return;
    container.querySelectorAll('.ficha-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });
    container.querySelectorAll('.ficha-tab-pane').forEach(pane => {
      pane.classList.toggle('active', pane.id === tabId);
    });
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

  // ─── Dropdown de Opciones Secundarias (Ley de Hick & WCAG 2.1 AA) ──────────
  function toggleActionsDropdown(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('horarios-dropdown-menu');
    const toggleBtn = document.getElementById('horarios-dropdown-toggle');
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
    const menu = document.getElementById('horarios-dropdown-menu');
    const toggleBtn = document.getElementById('horarios-dropdown-toggle');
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
      const menu = document.getElementById('horarios-dropdown-menu');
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
      const menu = document.getElementById('horarios-dropdown-menu');
      if (menu && !menu.hasAttribute('hidden') && wrap && !wrap.contains(e.target)) {
        menu.setAttribute('hidden', '');
        const toggleBtn = document.getElementById('horarios-dropdown-toggle');
        if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const menu = document.getElementById('horarios-dropdown-menu');
        if (menu && !menu.hasAttribute('hidden')) {
          closeActionsDropdown();
        }
      }
    });
  }

  // ─── Renderizado Principal ────────────────────────────────────────────────
  async function render(container) {
    if (container) mainContainer = container;
    const canManage = Auth.canEdit('horarios');

    container.innerHTML = `
      <div class="module-enter">
        <!-- Encabezado Institucional Estandarizado Gobernación de Boyacá -->
        <div class="module-header-card">
          <div class="module-header-info">
            <div class="module-header-brand">
              <img src="imgs/logoCondor.png" alt="Escudo Gobernación de Boyacá" class="module-header-logo logo-light-theme" />
              <img src="imgs/logoCondorBlanco.png" alt="Escudo Gobernación de Boyacá" class="module-header-logo logo-dark-theme" />
              <span class="module-header-brand-text">Gobernación de Boyacá</span>
            </div>
            <h1 class="module-hero-title">Horarios</h1>
            <p class="module-hero-desc">
              Gestión, control y seguimiento de horarios laborales y modalidades de la Gobernación de Boyacá.
            </p>
          </div>
          <div class="module-header-actions">
            <!-- Dropdown de Acciones de Excel (Cargas, Descargas y Plantillas) -->
            <div class="actions-dropdown-wrap">
              <button
                type="button"
                class="btn-action-icon-menu"
                id="horarios-dropdown-toggle"
                aria-haspopup="true"
                aria-expanded="false"
                aria-controls="horarios-dropdown-menu"
                onclick="HorariosModule.toggleActionsDropdown(event)"
                onkeydown="HorariosModule.handleDropdownKeydown(event)"
                title="Acciones de Excel (Cargas, descargas y plantillas)"
                aria-label="Acciones de Excel"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="5" r="1.5"></circle>
                  <circle cx="12" cy="12" r="1.5"></circle>
                  <circle cx="12" cy="19" r="1.5"></circle>
                </svg>
              </button>
              <div
                class="actions-dropdown-menu"
                id="horarios-dropdown-menu"
                role="menu"
                aria-labelledby="horarios-dropdown-toggle"
                hidden
              >
                ${canManage
        ? `<button
                        type="button"
                        class="actions-dropdown-item"
                        role="menuitem"
                        tabindex="-1"
                        onclick="HorariosModule.closeActionsDropdown(); HorariosModule.openImportModal();"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                        <div>
                          <strong>Carga Masiva Excel</strong>
                          <small>Importar registros desde plantilla institucional</small>
                        </div>
                      </button>`
        : ''
      }
                <button
                  type="button"
                  class="actions-dropdown-item"
                  role="menuitem"
                  tabindex="-1"
                  onclick="HorariosModule.closeActionsDropdown(); HorariosModule.exportExcel();"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                  <div>
                    <strong>Descargar Registros</strong>
                    <small>Descargar listado en Excel (.xlsx)</small>
                  </div>
                </button>
                <button
                  type="button"
                  class="actions-dropdown-item"
                  role="menuitem"
                  tabindex="-1"
                  onclick="HorariosModule.closeActionsDropdown(); HorariosModule.downloadTemplate();"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
                  <div>
                    <strong>Descargar Plantilla Oficial</strong>
                    <small>Formato oficial institucional en blanco (.xlsx)</small>
                  </div>
                </button>
                <button
                  type="button"
                  class="actions-dropdown-item"
                  role="menuitem"
                  tabindex="-1"
                  onclick="HorariosModule.closeActionsDropdown(); if (typeof DashboardPDF !== 'undefined') DashboardPDF.confirmExportPDF('horarios');"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                  <div>
                    <strong>Exportar Informe en PDF</strong>
                    <small>Generar informe oficial de horarios en PDF</small>
                  </div>
                </button>
              </div>
            </div>

            <!-- Botón Agregar Horario (+) -->
            ${canManage
        ? `<button
                     type="button"
                     class="btn-action-icon-add"
                     onclick="HorariosModule.openCreate()"
                     id="btn-nuevo-horario"
                     title="Agregar nuevo horario o modalidad"
                     aria-label="Agregar nuevo horario o modalidad"
                   >
                     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                       <line x1="12" y1="5" x2="12" y2="19"></line>
                       <line x1="5" y1="12" x2="19" y2="12"></line>
                     </svg>
                     <span class="btn-action-add-label">Nuevo Horario</span>
                   </button>`
        : ''
      }
          </div>
        </div>

        <!-- Tarjetas de Métricas Líquidas (4 tarjetas interactivas con toggle) -->
        <div class="stats-grid stats-grid--4" id="horarios-stats-grid" style="margin-bottom:var(--space-5);">
          ${renderStatsSkeletons()}
        </div>

        <!-- Barra de Búsqueda y Filtros -->
        <div class="filters-card">
          <div class="filters-row" style="display:flex; flex-wrap:wrap; gap:12px; align-items:flex-end;">
            <div class="filter-group" style="flex:3; min-width:240px;">
              <input id="horarios-search" class="filter-input" placeholder=" " value="${escHtml(
        state.filters.q || ''
      )}" onkeypress="if(event.key==='Enter')HorariosModule.applyFilters()" oninput="HorariosModule.onSearchInput(this.value)" />
              <label class="filter-label" for="horarios-search">Buscar por nombre, cédula, cargo o resolución...</label>
            </div>
            <div class="filter-group" style="flex:1; min-width:160px;">
              <select id="filter-estado" class="filter-select" onchange="HorariosModule.applyFilters()" aria-label="Filtrar por estado">
                <option value="">TODOS</option>
                ${ESTADOS.filter(e => e !== 'Todos').map(
        (e) =>
          `<option value="${e}" ${state.filters.estado === e ? 'selected' : ''
          }>${e}</option>`
      ).join('')}
              </select>
              <label class="filter-label" for="filter-estado">Estado</label>
            </div>
            <div class="filters-actions-wrap" style="display:flex; gap:8px; align-items:flex-end;">
              <button type="button" id="hor-btn-adv-filter" class="btn-filter-adv ${getActiveFiltersCount() > 0 ? 'btn-filter-active' : ''}" onclick="HorariosModule.openAdvancedFiltersModal()" title="Abrir panel de filtros avanzados" aria-label="Filtros avanzados">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="width:15px;height:15px;flex-shrink:0;">
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
                </svg>
                <span>Filtros</span>
                <span class="filter-count-badge" id="hor-adv-filter-count" style="${getActiveFiltersCount() > 0 ? '' : 'display:none;'}">${getActiveFiltersCount()}</span>
              </button>
              <button type="button" class="btn-filter-clear" onclick="HorariosModule.clearFilters()" title="Restablecer todos los filtros" aria-label="Limpiar filtros">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;flex-shrink:0;">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                  <path d="M3 3v5h5"/>
                </svg>
                <span>Limpiar</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Contenedor de Tabla -->
        <div class="table-card">
          <div class="table-header table-header--horarios">
            <span class="table-title">Registro de Horarios y Modalidades</span>
            <button type="button" class="btn-check-vencimientos" onclick="HorariosModule.checkExpirations()" title="Verificar esquemas próximos a vencer o vencidos">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
              <span>Verificar Vencimientos</span>
            </button>
            <span class="table-count" id="horarios-count">
              <span class="skeleton" style="width:110px;height:14px;border-radius:4px;" aria-hidden="true"></span>
            </span>
          </div>
          <div class="table-wrap">
            <table aria-label="Registro de Horarios y Modalidades">
              <thead>
                <tr>
                  <th scope="col" class="th-sortable" onclick="HorariosModule.toggleSortConsecutivo()" title="Ordenar por número consecutivo (#)" style="width: 80px; text-align: center; cursor: pointer; user-select: none;">
                    <span class="sort-header-pill" style="display:inline-flex; align-items:center; justify-content:center; gap:5px; padding:3px 8px; border-radius:12px; background:var(--color-bg-secondary, rgba(0,0,0,0.04)); border:1px solid var(--color-border); font-size:11px; font-weight:700; color:var(--text-primary); transition:all 0.15s ease;">
                      <span>No.</span>
                      <span id="horarios-sort-indicator" style="display:inline-flex; align-items:center;">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color:var(--color-primary, #0284c7);"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
                      </span>
                    </span>
                  </th>
                  <th scope="col">Servidor Público</th>
                  <th scope="col">Cargo & Clasificación</th>
                  <th scope="col">Dependencia & Secretaría</th>
                  <th scope="col">Situación & Horario</th>
                  <th scope="col">Vigencia & Duración</th>
                  <th scope="col">Estado</th>
                  <th scope="col" style="text-align: center; min-width: 145px; width: 155px;">Acciones</th>
                </tr>
              </thead>
              <tbody id="horarios-tbody" aria-busy="true" role="progressbar" aria-label="Cargando esquemas de horarios...">
                ${renderSkeletonRows()}
              </tbody>
            </table>
          </div>
          <div class="pagination" id="horarios-pagination"></div>
        </div>
      </div>
    `;

    bindDropdownOutsideClick();
    loadDependenciasCatalog();
    loadStats();
    await loadData();
    if (typeof App !== 'undefined') {
      if (App.initFormUX) App.initFormUX(container);
      if (App.refreshFloatingLabels) App.refreshFloatingLabels(container);
    }
  }

  async function loadDependenciasCatalog() {
    try {
      if (typeof API.getEmployeeCatalogs === 'function') {
        const cats = await API.getEmployeeCatalogs();
        if (cats && Array.isArray(cats.dependencias) && cats.dependencias.length) {
          const combined = Array.from(new Set([...INSTITUTIONAL_DEPENDENCIAS, ...cats.dependencias])).sort();
          dependenciasCatalog = combined;
          const sel = document.getElementById('filter-dependencia');
          if (sel) {
            const currentVal = state.filters.dependencia || '';
            sel.innerHTML = `<option value="">TODAS</option>` + dependenciasCatalog.map(d => `<option value="${escHtml(d)}" ${currentVal === d ? 'selected' : ''}>${escHtml(d)}</option>`).join('');
          }
        }
      }
    } catch (e) {
      // Usar catálogo institucional por defecto
    }
  }

  function renderStatsSkeletons() {
    return Array(4).fill(0).map(() => `
      <div class="stat-card" aria-busy="true" role="progressbar">
        <div class="stat-icon skeleton" style="width:36px;height:36px;border-radius:8px;"></div>
        <div class="stat-info" style="display:flex;flex-direction:column;gap:6px;flex:1;">
          <span class="skeleton skeleton-line" style="width:50px;height:24px;border-radius:4px;margin-bottom:0;"></span>
          <span class="skeleton skeleton-line" style="width:90px;height:12px;border-radius:4px;margin-bottom:0;"></span>
        </div>
      </div>
    `).join('');
  }

  function renderSkeletonRows(count) {
    const numRows = count || ((typeof Settings !== 'undefined' && Settings.getTablePageSize)
      ? Settings.getTablePageSize(10)
      : (state.limit || 10));
    return Array.from({ length: numRows }).map((_, i) => `
      <tr class="skeleton-row" style="animation-delay: ${i * 0.05}s" aria-hidden="true">
        <td style="text-align:center;"><div class="skeleton" style="width:32px; height:20px; border-radius:4px; margin:0 auto;"></div></td>
        <td>
          <div class="skeleton-user-cell">
            <div class="skeleton skeleton-avatar" aria-hidden="true"></div>
            <div class="skeleton-text-group">
              <div class="skeleton skeleton-line skeleton-line--title" style="width:${i % 2 === 0 ? '80%' : '70%'}; height:14px;"></div>
              <div class="skeleton skeleton-line" style="width:55%; height:11px;"></div>
            </div>
          </div>
        </td>
        <td>
          <div class="skeleton-text-group">
            <div class="skeleton skeleton-line" style="width:${i % 3 === 0 ? '85%' : '75%'}; height:13px;"></div>
            <div class="skeleton skeleton-line" style="width:45%; height:11px;"></div>
          </div>
        </td>
        <td>
          <div class="skeleton-text-group">
            <div class="skeleton skeleton-line" style="width:80%; height:13px;"></div>
            <div class="skeleton skeleton-line" style="width:50%; height:11px;"></div>
          </div>
        </td>
        <td style="text-align:center;"><div class="skeleton skeleton-badge" style="width:95px; height:22px; margin:0 auto;"></div></td>
        <td>
          <div class="skeleton-text-group">
            <div class="skeleton skeleton-line" style="width:110px; height:13px;"></div>
            <div class="skeleton skeleton-line" style="width:65px; height:11px;"></div>
          </div>
        </td>
        <td style="text-align:center;"><div class="skeleton skeleton-badge" style="width:75px; height:22px; margin:0 auto;"></div></td>
        <td class="td-actions" style="text-align:center;">
          <div class="skeleton-actions-wrap" style="justify-content:center; gap:6px;">
            <div class="skeleton skeleton-btn" style="border-radius:8px;"></div>
            <div class="skeleton skeleton-btn" style="border-radius:8px;"></div>
            <div class="skeleton skeleton-btn" style="border-radius:8px;"></div>
          </div>
        </td>
      </tr>
    `).join('');
  }

  function renderSkeletonTable() {
    const countEl = document.getElementById('horarios-count');
    if (countEl) {
      countEl.innerHTML = `<span class="skeleton" style="width:110px;height:14px;border-radius:4px;" aria-hidden="true"></span>`;
    }
    const tbody = document.getElementById('horarios-tbody');
    if (!tbody) return;
    tbody.setAttribute('aria-busy', 'true');
    tbody.setAttribute('role', 'progressbar');
    tbody.setAttribute('aria-label', 'Cargando esquemas de horarios...');
    tbody.innerHTML = renderSkeletonRows();
  }

  // ─── Carga y Renderizado Interactivo de Estadísticas (4 Tarjetas) ─────────
  function renderStatsCards() {
    const grid = document.getElementById('horarios-stats-grid');
    if (!grid) return;
    const stats = state.stats || {};
    const currentMod = (state.filters.modalidad || 'Todas').toLowerCase();

    const isTotal = currentMod === 'todas' || currentMod === '' || currentMod === 'todos';
    const isTele = currentMod.includes('teletrabajo');
    const isCasa = currentMod.includes('casa');
    const isFlex = currentMod.includes('flex');

    grid.className = 'stats-grid stats-grid--4';
    grid.innerHTML = `
      <div class="stat-card clickable stat-card--active-green ${isTotal ? 'active' : ''}" onclick="HorariosModule.toggleModalidadFilter('Todas')" role="button" tabindex="0" title="Ver todos los esquemas" onkeydown="if(event.key==='Enter'||event.key===' ')HorariosModule.toggleModalidadFilter('Todas')">
        <div class="stat-icon stat-icon--green">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        </div>
        <div class="stat-info">
          <span class="stat-value">${parseInt(stats.total) || 0}</span>
          <span class="stat-label">Total Esquemas</span>
        </div>
      </div>

      <div class="stat-card clickable stat-card--active-purple ${isTele ? 'active' : ''}" onclick="HorariosModule.toggleModalidadFilter('Teletrabajo')" role="button" tabindex="0" title="Filtrar por Teletrabajo (clic de nuevo para desfiltrar)" onkeydown="if(event.key==='Enter'||event.key===' ')HorariosModule.toggleModalidadFilter('Teletrabajo')">
        <div class="stat-icon stat-icon--purple">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
        </div>
        <div class="stat-info">
          <span class="stat-value">${parseInt(stats.teletrabajo) || 0}</span>
          <span class="stat-label">Teletrabajo</span>
        </div>
      </div>

      <div class="stat-card clickable stat-card--active-orange ${isCasa ? 'active' : ''}" onclick="HorariosModule.toggleModalidadFilter('Trabajo en casa')" role="button" tabindex="0" title="Filtrar por Trabajo en Casa (clic de nuevo para desfiltrar)" onkeydown="if(event.key==='Enter'||event.key===' ')HorariosModule.toggleModalidadFilter('Trabajo en casa')">
        <div class="stat-icon stat-icon--orange">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
        </div>
        <div class="stat-info">
          <span class="stat-value">${parseInt(stats.trabajoEnCasa) || 0}</span>
          <span class="stat-label">Trabajo en Casa</span>
        </div>
      </div>

      <div class="stat-card clickable stat-card--active-teal ${isFlex ? 'active' : ''}" onclick="HorariosModule.toggleModalidadFilter('Horario flexible')" role="button" tabindex="0" title="Filtrar por Horario Flexible (clic de nuevo para desfiltrar)" onkeydown="if(event.key==='Enter'||event.key===' ')HorariosModule.toggleModalidadFilter('Horario flexible')">
        <div class="stat-icon stat-icon--teal">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        </div>
        <div class="stat-info">
          <span class="stat-value">${parseInt(stats.horarioFlexible) || 0}</span>
          <span class="stat-label">Horario Flexible</span>
        </div>
      </div>
    `;
  }

  function loadStats() {
    API.getHorariosStats().then(stats => {
      state.stats = stats;
      renderStatsCards();
    }).catch(e => console.error('[HorariosModule] Error cargando stats:', e));
  }

  function toggleModalidadFilter(targetMod) {
    if (targetMod === 'Todas') {
      state.filters.modalidad = 'Todas';
    } else if (state.filters.modalidad === targetMod) {
      state.filters.modalidad = 'Todas'; // Toggle off / desfiltrar
    } else {
      state.filters.modalidad = targetMod;
    }
    state.page = 1;
    renderStatsCards();
    loadData();
  }

  // ─── Carga de Datos y Tabla ────────────────────────────────────────────────

  function getActiveFiltersCount() {
    return Object.values(state.advancedFilters || {}).filter(v => v !== null && v !== undefined && String(v).trim() !== '').length;
  }

  function updateAdvFilterBadge() {
    const badge = document.getElementById('hor-adv-filter-count');
    const btn = document.getElementById('hor-btn-adv-filter');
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

  const HORARIOS_CARGOS = [
    'PROFESIONAL UNIVERSITARIO',
    'AUXILIAR ADMINISTRATIVO',
    'PROFESIONAL ESPECIALIZADO',
    'TECNICO ADMINISTRATIVO',
    'OPERARIO',
    'SECRETARIA EJECUTIVA',
    'TECNICO OPERATIVO',
    'GOBERNADOR',
    'ASESOR',
    'SECRETARIO DE DESPACHO',
    'DIRECTOR TECNICO',
    'SUBDIRECTOR TECNICO',
    'JEFE DE OFICINA'
  ];

  function openAdvancedFiltersModal() {
    const current = state.advancedFilters || {};
    const depList = dependenciasCatalog || INSTITUTIONAL_DEPENDENCIAS || [];
    const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

    const isCustomCargo = current.cargo && !HORARIOS_CARGOS.some(c => norm(c) === norm(current.cargo));
    const isCustomGrado = current.grado && (isNaN(parseInt(current.grado, 10)) || parseInt(current.grado, 10) < 1 || parseInt(current.grado, 10) > 20);
    const standardDays = [
      'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado',
      'Martes y Jueves', 'Lunes y Viernes', 'Miércoles y Viernes', 'Jueves y Viernes',
      'Lunes y Martes', 'Martes y Viernes', 'Miércoles, Jueves y Viernes',
      'Lunes, Miércoles y Viernes', 'Lunes, Jueves y Viernes', 'Martes, Miércoles y Jueves'
    ];
    const isCustomDias = current.diasSemana && !standardDays.some(d => norm(d) === norm(current.diasSemana));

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
              <label>Ordenar registros por</label>
              <select id="hor-filter-sort-by" class="filter-select">
                <option value="" ${!current.sortBy ? 'selected' : ''}>Consecutivo Oficial (# Ascendente)</option>
                <option value="consecutivo_desc" ${current.sortBy === 'consecutivo_desc' ? 'selected' : ''}>Consecutivo Oficial (# Descendente)</option>
                <option value="fecha_inicio_desc" ${current.sortBy === 'fecha_inicio_desc' ? 'selected' : ''}>Fecha Inicio Vigencia (Más recientes primero)</option>
                <option value="fecha_inicio_asc" ${current.sortBy === 'fecha_inicio_asc' ? 'selected' : ''}>Fecha Inicio Vigencia (Más antiguas primero)</option>
                <option value="fecha_fin_asc" ${current.sortBy === 'fecha_fin_asc' ? 'selected' : ''}>Fecha Fin (Próximos a vencer)</option>
                <option value="fecha_fin_desc" ${current.sortBy === 'fecha_fin_desc' ? 'selected' : ''}>Fecha Fin (Más lejanos)</option>
                <option value="nombre_asc" ${current.sortBy === 'nombre_asc' ? 'selected' : ''}>Servidor Público (A - Z)</option>
                <option value="nombre_desc" ${current.sortBy === 'nombre_desc' ? 'selected' : ''}>Servidor Público (Z - A)</option>
                <option value="cedula_asc" ${current.sortBy === 'cedula_asc' ? 'selected' : ''}>Cédula / Documento (Ascendente)</option>
                <option value="cedula_desc" ${current.sortBy === 'cedula_desc' ? 'selected' : ''}>Cédula / Documento (Descendente)</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Tarjeta 2: Fechas de Vigencia y Acto Administrativo -->
        <div class="adv-filter-card">
          <div class="adv-filter-card-header">
            <span class="adv-filter-emoji">📅</span>
            <span>Fechas de Vigencia y Acto Administrativo</span>
          </div>
          <div class="adv-filter-grid">
            <div class="adv-filter-field">
              <label>Fecha Inicio Vigencia Desde</label>
              <input type="text" id="hor-filter-inicio-desde" class="filter-datepicker" placeholder="AAAA-MM-DD" value="${escHtml(current.fechaInicioDesde || '')}">
            </div>
            <div class="adv-filter-field">
              <label>Fecha Inicio Vigencia Hasta</label>
              <input type="text" id="hor-filter-inicio-hasta" class="filter-datepicker" placeholder="AAAA-MM-DD" value="${escHtml(current.fechaInicioHasta || '')}">
            </div>
            <div class="adv-filter-field">
              <label>Fecha Fin Vigencia Desde</label>
              <input type="text" id="hor-filter-fin-desde" class="filter-datepicker" placeholder="AAAA-MM-DD" value="${escHtml(current.fechaFinDesde || '')}">
            </div>
            <div class="adv-filter-field">
              <label>Fecha Fin Vigencia Hasta</label>
              <input type="text" id="hor-filter-fin-hasta" class="filter-datepicker" placeholder="AAAA-MM-DD" value="${escHtml(current.fechaFinHasta || '')}">
            </div>
            <div class="adv-filter-field">
              <label>Número de Resolución / Acto</label>
              <input type="text" id="hor-filter-resolucion" placeholder="Ej: 0045, Res-2026..." value="${escHtml(current.numeroResolucion || '')}">
            </div>
          </div>
        </div>

        <!-- Tarjeta 3: Dependencia y Clasificación del Cargo -->
        <div class="adv-filter-card">
          <div class="adv-filter-card-header">
            <span class="adv-filter-emoji">🏢</span>
            <span>Dependencia y Clasificación del Cargo</span>
          </div>
          <div class="adv-filter-grid">
            <div class="adv-filter-field" style="grid-column: 1 / -1;">
              <label>Dependencia / Secretaría</label>
              <select id="hor-filter-dependencia" class="filter-select">
                <option value="">TODAS LAS DEPENDENCIAS</option>
                ${depList.filter(d => d && d !== 'Todas').map(d => `<option value="${escHtml(d)}" ${norm(current.dependencia) === norm(d) ? 'selected' : ''}>${escHtml(d)}</option>`).join('')}
              </select>
            </div>
            <div class="adv-filter-field">
              <label>Denominación del Cargo</label>
              <select id="hor-filter-cargo" class="filter-select">
                <option value="">TODOS LOS CARGOS</option>
                ${HORARIOS_CARGOS.map(c => `<option value="${escHtml(c)}" ${norm(current.cargo) === norm(c) ? 'selected' : ''}>${escHtml(c)}</option>`).join('')}
                <option value="__custom__" ${isCustomCargo ? 'selected' : ''}>-- Escribir otro cargo manualmente... --</option>
              </select>
              <div id="hor-filter-cargo-custom-wrap" style="${isCustomCargo ? 'display:block;' : 'display:none;'} margin-top:8px;">
                <input type="text" id="hor-filter-cargo-custom" placeholder="Escriba la denominación del cargo..." value="${escHtml(current.cargo || '')}">
              </div>
            </div>
            <div class="adv-filter-field">
              <label>Código del Cargo</label>
              <input type="text" id="hor-filter-codigo" placeholder="Ej: 219" value="${escHtml(current.codigo || '')}">
            </div>
            <div class="adv-filter-field">
              <label>Grado del Cargo</label>
              <select id="hor-filter-grado" class="filter-select">
                <option value="">TODOS LOS GRADOS</option>
                ${Array.from({ length: 20 }, (_, i) => {
      const val = String(i + 1).padStart(2, '0');
      const isSel = String(current.grado || '').trim() === val || String(current.grado || '').trim() === String(i + 1);
      return `<option value="${val}" ${isSel ? 'selected' : ''}>Grado ${val}</option>`;
    }).join('')}
                <option value="__custom__" ${isCustomGrado ? 'selected' : ''}>-- Escribir otro grado... --</option>
              </select>
              <div id="hor-filter-grado-custom-wrap" style="${isCustomGrado ? 'display:block;' : 'display:none;'} margin-top:8px;">
                <input type="text" id="hor-filter-grado-custom" placeholder="Escriba el grado..." value="${escHtml(current.grado || '')}">
              </div>
            </div>
          </div>
        </div>

        <!-- Tarjeta 4: Modalidad, Esquema y Parámetros -->
        <div class="adv-filter-card">
          <div class="adv-filter-card-header">
            <span class="adv-filter-emoji">💻</span>
            <span>Modalidad, Esquema y Parámetros</span>
          </div>
          <div class="adv-filter-grid">
            <div class="adv-filter-field">
              <label>Modalidad de Trabajo</label>
              <select id="hor-filter-modalidad" class="filter-select">
                <option value="">TODAS LAS MODALIDADES</option>
                <option value="Presencial" ${current.modalidad === 'Presencial' ? 'selected' : ''}>Presencial</option>
                <option value="Teletrabajo" ${current.modalidad === 'Teletrabajo' ? 'selected' : ''}>Teletrabajo</option>
                <option value="Trabajo en casa" ${current.modalidad === 'Trabajo en casa' ? 'selected' : ''}>Trabajo en casa</option>
                <option value="Horario flexible" ${current.modalidad === 'Horario flexible' ? 'selected' : ''}>Horario flexible</option>
              </select>
            </div>
            <div class="adv-filter-field">
              <label>Subtipo de Teletrabajo</label>
              <select id="hor-filter-subtipo" class="filter-select">
                <option value="">TODOS LOS SUBTIPOS</option>
                <option value="Suplementario (Híbrido)" ${current.subtipoTeletrabajo === 'Suplementario (Híbrido)' ? 'selected' : ''}>Suplementario (Híbrido)</option>
                <option value="Suplementario" ${current.subtipoTeletrabajo === 'Suplementario' ? 'selected' : ''}>Suplementario</option>
                <option value="Autónomo" ${current.subtipoTeletrabajo === 'Autónomo' ? 'selected' : ''}>Autónomo</option>
                <option value="Móvil" ${current.subtipoTeletrabajo === 'Móvil' ? 'selected' : ''}>Móvil</option>
              </select>
            </div>
            <div class="adv-filter-field">
              <label>Día Aplicable de la Semana</label>
              <select id="hor-filter-dias-semana" class="filter-select">
                <option value="">TODOS LOS DÍAS</option>
                <optgroup label="★ Días Individuales">
                  <option value="Lunes" ${norm(current.diasSemana) === 'lunes' ? 'selected' : ''}>Lunes (cualquier esquema con Lunes)</option>
                  <option value="Martes" ${norm(current.diasSemana) === 'martes' ? 'selected' : ''}>Martes (cualquier esquema con Martes)</option>
                  <option value="Miércoles" ${norm(current.diasSemana) === 'miercoles' ? 'selected' : ''}>Miércoles (cualquier esquema con Miércoles)</option>
                  <option value="Jueves" ${norm(current.diasSemana) === 'jueves' ? 'selected' : ''}>Jueves (cualquier esquema con Jueves)</option>
                  <option value="Viernes" ${norm(current.diasSemana) === 'viernes' ? 'selected' : ''}>Viernes (cualquier esquema con Viernes)</option>
                  <option value="Sábado" ${norm(current.diasSemana) === 'sabado' ? 'selected' : ''}>Sábado</option>
                </optgroup>
                <optgroup label="★ Esquemas y Combinaciones Frecuentes">
                  <option value="Martes y Jueves" ${current.diasSemana === 'Martes y Jueves' ? 'selected' : ''}>Martes y Jueves</option>
                  <option value="Lunes y Viernes" ${current.diasSemana === 'Lunes y Viernes' ? 'selected' : ''}>Lunes y Viernes</option>
                  <option value="Miércoles y Viernes" ${current.diasSemana === 'Miércoles y Viernes' ? 'selected' : ''}>Miércoles y Viernes</option>
                  <option value="Jueves y Viernes" ${current.diasSemana === 'Jueves y Viernes' ? 'selected' : ''}>Jueves y Viernes</option>
                  <option value="Lunes y Martes" ${current.diasSemana === 'Lunes y Martes' ? 'selected' : ''}>Lunes y Martes</option>
                  <option value="Martes y Viernes" ${current.diasSemana === 'Martes y Viernes' ? 'selected' : ''}>Martes y Viernes</option>
                  <option value="Miércoles, Jueves y Viernes" ${current.diasSemana === 'Miércoles, Jueves y Viernes' ? 'selected' : ''}>Miércoles, Jueves y Viernes</option>
                  <option value="Lunes, Miércoles y Viernes" ${current.diasSemana === 'Lunes, Miércoles y Viernes' ? 'selected' : ''}>Lunes, Miércoles y Viernes</option>
                  <option value="Lunes, Jueves y Viernes" ${current.diasSemana === 'Lunes, Jueves y Viernes' ? 'selected' : ''}>Lunes, Jueves y Viernes</option>
                  <option value="Martes, Miércoles y Jueves" ${current.diasSemana === 'Martes, Miércoles y Jueves' ? 'selected' : ''}>Martes, Miércoles y Jueves</option>
                </optgroup>
                <option value="__custom__" ${isCustomDias ? 'selected' : ''}>-- Escribir otro día o esquema manual... --</option>
              </select>
              <div id="hor-filter-dias-custom-wrap" style="${isCustomDias ? 'display:block;' : 'display:none;'} margin-top:8px;">
                <input type="text" id="hor-filter-dias-custom" placeholder="Escriba los días del esquema..." value="${escHtml(current.diasSemana || '')}">
              </div>
            </div>
            <div class="adv-filter-field">
              <label>Notificación / Reporte ARL</label>
              <select id="hor-filter-arl" class="filter-select">
                <option value="">TODOS</option>
                <option value="si" ${current.notificacionArl === 'si' ? 'selected' : ''}>Reportado a ARL (Sí)</option>
                <option value="no" ${current.notificacionArl === 'no' ? 'selected' : ''}>Pendiente Reporte ARL (No)</option>
              </select>
            </div>
            <div class="adv-filter-field">
              <label>¿Es Prórroga?</label>
              <select id="hor-filter-prorroga" class="filter-select">
                <option value="">TODOS</option>
                <option value="si" ${current.prorroga === 'si' ? 'selected' : ''}>Sí (Es prórroga)</option>
                <option value="no" ${current.prorroga === 'no' ? 'selected' : ''}>No (Inicial)</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    `;

    App.openModal('Filtros Avanzados para Horarios y Modalidades', html, [
      {
        text: 'Limpiar Filtros',
        cls: 'btn-secondary',
        id: 'btn-clear-adv-filters',
        action: () => {
          state.advancedFilters = {};
          updateAdvFilterBadge();
          App.closeModal();
          state.page = 1;
          loadData();
          App.showToast('Filtros avanzados restablecidos', 'info');
        }
      },
      {
        text: 'Aplicar Filtros',
        cls: 'btn-purple',
        id: 'btn-apply-adv-filters',
        action: () => {
          const newFilters = {};
          const fInicioDesde = document.getElementById('hor-filter-inicio-desde')?.value.trim();
          const fInicioHasta = document.getElementById('hor-filter-inicio-hasta')?.value.trim();
          const fFinDesde = document.getElementById('hor-filter-fin-desde')?.value.trim();
          const fFinHasta = document.getElementById('hor-filter-fin-hasta')?.value.trim();
          const resolucion = document.getElementById('hor-filter-resolucion')?.value.trim();
          const dependencia = document.getElementById('hor-filter-dependencia')?.value;

          let cargo = document.getElementById('hor-filter-cargo')?.value;
          if (cargo === '__custom__') {
            cargo = document.getElementById('hor-filter-cargo-custom')?.value.trim() || '';
          }

          const codigo = document.getElementById('hor-filter-codigo')?.value.trim();

          let grado = document.getElementById('hor-filter-grado')?.value;
          if (grado === '__custom__') {
            grado = document.getElementById('hor-filter-grado-custom')?.value.trim() || '';
          }

          const modalidad = document.getElementById('hor-filter-modalidad')?.value;
          const subtipo = document.getElementById('hor-filter-subtipo')?.value;

          let diasSemana = document.getElementById('hor-filter-dias-semana')?.value;
          if (diasSemana === '__custom__') {
            diasSemana = document.getElementById('hor-filter-dias-custom')?.value.trim() || '';
          }

          const arl = document.getElementById('hor-filter-arl')?.value;
          const prorroga = document.getElementById('hor-filter-prorroga')?.value;
          const sortBy = document.getElementById('hor-filter-sort-by')?.value;

          if (fInicioDesde) newFilters.fechaInicioDesde = fInicioDesde;
          if (fInicioHasta) newFilters.fechaInicioHasta = fInicioHasta;
          if (fFinDesde) newFilters.fechaFinDesde = fFinDesde;
          if (fFinHasta) newFilters.fechaFinHasta = fFinHasta;
          if (resolucion) newFilters.numeroResolucion = resolucion;
          if (dependencia) newFilters.dependencia = dependencia;
          if (cargo) newFilters.cargo = cargo;
          if (codigo) newFilters.codigo = codigo;
          if (grado) newFilters.grado = grado;
          if (modalidad) newFilters.modalidad = modalidad;
          if (subtipo) newFilters.subtipoTeletrabajo = subtipo;
          if (diasSemana) newFilters.diasSemana = diasSemana;
          if (arl) newFilters.notificacionArl = arl;
          if (prorroga) newFilters.prorroga = prorroga;
          if (sortBy) newFilters.sortBy = sortBy;

          state.advancedFilters = newFilters;
          updateAdvFilterBadge();
          App.closeModal();
          state.page = 1;
          loadData();
          const count = getActiveFiltersCount();
          App.showToast(count > 0 ? `Se aplicaron ${count} filtros avanzados a horarios` : 'Filtros aplicados', 'success');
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

      // Configurar toggles para campos custom
      const bindCustomToggle = (selId, wrapId, inputId) => {
        const sel = modalEl.querySelector(selId);
        const wrap = modalEl.querySelector(wrapId);
        const inp = modalEl.querySelector(inputId);
        if (sel && wrap) {
          sel.addEventListener('change', () => {
            if (sel.value === '__custom__') {
              wrap.style.display = 'block';
              if (inp) inp.focus();
            } else {
              wrap.style.display = 'none';
            }
          });
        }
      };

      bindCustomToggle('#hor-filter-cargo', '#hor-filter-cargo-custom-wrap', '#hor-filter-cargo-custom');
      bindCustomToggle('#hor-filter-grado', '#hor-filter-grado-custom-wrap', '#hor-filter-grado-custom');
      bindCustomToggle('#hor-filter-dias-semana', '#hor-filter-dias-custom-wrap', '#hor-filter-dias-custom');
    }, 50);
  }

  async function loadData() {
    renderSkeletonTable();
    const tbody = document.getElementById('horarios-tbody');
    if (!tbody) return;

    try {
      const pageSize = (typeof Settings !== 'undefined' && Settings.getTablePageSize)
        ? Settings.getTablePageSize(10)
        : (state.limit || 10);
      state.limit = pageSize;
      const params = {
        page: state.page,
        limit: pageSize,
        q: state.filters.q,
        modalidad: state.filters.modalidad,
        estado: state.filters.estado,
        dependencia: state.filters.dependencia,
        sort: state.sort || 'consecutivo',
        order: state.order || 'asc',
        ...(state.advancedFilters || {}),
      };

      const res = await API.getHorarios(params);
      state.data = res.data || [];
      state.total = res.total || 0;
      state.totalPages = res.totalPages || 1;

      renderTable();
      renderPagination();
      updateSortIndicator();
      updateAdvFilterBadge();
      const countEl = document.getElementById('horarios-count');
      if (countEl) countEl.textContent = `${state.total.toLocaleString('es-CO')} esquemas`;
    } catch (err) {
      tbody.removeAttribute('role');
      tbody.setAttribute('aria-busy', 'false');
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><span class="empty-state-title">Error al cargar</span><span class="empty-state-desc">${escHtml(err.message)}</span></div></td></tr>`;
    }
  }

  function abbreviateDays(str) {
    if (!str) return '';
    return str
      .replace(/\blunes\b/gi, 'Lun')
      .replace(/\bmartes\b/gi, 'Mar')
      .replace(/\bmi[eé]rcoles\b/gi, 'Mie')
      .replace(/\bjueves\b/gi, 'Jue')
      .replace(/\bviernes\b/gi, 'Vie')
      .replace(/\bs[aá]bados?\b/gi, 'Sab')
      .replace(/\bdomingos?\b/gi, 'Dom');
  }

  function renderHorarioDetalle(horarioDias) {
    if (!horarioDias) return '';
    const cleanRaw = String(horarioDias).trim();
    const clean = abbreviateDays(cleanRaw);
    // Separar si contiene varias franjas horarias (ej: "8 AM A 12 M, 1 A 5 PM." o separadas por coma antes de una hora/dígito)
    const franjas = clean.split(/,\s*(?=\d)/).map(s => s.trim()).filter(Boolean);

    if (franjas.length <= 1) {
      return `<span class="user-table-sub font-bold" style="color:var(--color-primary-light, #60a5fa); margin-top:3px; display:inline-flex; align-items:center; gap:4px; font-size:11px;" title="${escHtml(cleanRaw)}">⏰ ${escHtml(clean)}</span>`;
    }

    return `
      <div class="user-table-sub font-bold" style="color:var(--color-primary-light, #60a5fa); margin-top:3px; display:flex; flex-direction:column; gap:2px; font-size:11px; line-height:1.25;" title="${escHtml(cleanRaw)}">
        <span style="display:inline-flex; align-items:center; gap:4px;">⏰ ${escHtml(franjas[0])}</span>
        ${franjas.slice(1).map(f => `<span style="display:inline-flex; align-items:center; padding-left:18px;">${escHtml(f)}</span>`).join('')}
      </div>
    `;
  }

  function renderTable() {
    const tbody = document.getElementById('horarios-tbody');
    if (!tbody) return;
    tbody.removeAttribute('role');
    tbody.setAttribute('aria-busy', 'false');

    if (state.data.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        <span class="empty-state-title">No hay esquemas registrados</span>
        <span class="empty-state-desc">No se encontraron esquemas de horarios con los filtros aplicados.</span>
        </div></td></tr>`;
      return;
    }

    const canManage = Auth.canEdit('horarios');

    tbody.innerHTML = state.data.map((item, idx) => {
      const tipoCalculoTag = item.tipo_calculo === 'Hábiles'
        ? `<span class="tag-calc-pill tag-habiles">Hábiles</span>`
        : `<span class="tag-calc-pill tag-calendario">Calendario</span>`;
      const vigenciaFin = item.fecha_fin ? formatDate(item.fecha_fin) : 'Indefinida';
      const consecutivo = item.numero_consecutivo != null ? item.numero_consecutivo : (idx + 1);
      const codGrado = (item.codigo || item.grado)
        ? `<span class="font-mono" style="font-size:11px; color:var(--text-muted); display:block; margin-top:2px;">Cód. ${escHtml(item.codigo || '—')} &bull; Grd. ${escHtml(item.grado || '—')}</span>`
        : '';
      const secr = item.secretaria
        ? `<span class="user-table-sub" title="${escHtml(item.secretaria)}" style="color:var(--text-muted); font-size:11px;">Sec: ${escHtml(truncate(item.secretaria, 26))}</span>`
        : '';
      const horarioDias = item.dias_teletrabajo || item.franja_ingreso || '';
      const tieneSoporte = Boolean(item.soporte_acto);

      return `
        <tr>
          <td style="text-align:center;">
            <span class="badge-consecutivo font-mono font-bold" style="background:var(--color-bg-secondary, rgba(255,255,255,0.06)); padding:4px 8px; border-radius:6px; border:1px solid var(--color-border); font-size:12px;" title="Consecutivo Oficial #${consecutivo}">
              #${consecutivo}
            </span>
          </td>

          <td>
            <div class="user-table-cell">
              <span class="td-primary" title="${escHtml(item.apellidos_nombres)}">${escHtml(truncate(item.apellidos_nombres, 28))}</span>
              <span class="user-table-cc font-mono">C.C. ${escHtml(item.documento)}</span>
            </div>
          </td>

          <td>
            <div class="user-table-cell">
              <span class="user-table-title" title="${escHtml(item.cargo)}">${escHtml(truncate(item.cargo, 28))}</span>
              ${codGrado}
            </div>
          </td>

          <td>
            <div class="user-table-cell">
              <span class="user-table-title" title="${escHtml(item.dependencia)}">${escHtml(truncate(item.dependencia, 28))}</span>
              ${secr}
            </div>
          </td>

          <td>
            <div class="user-table-cell">
              <div style="display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap;">
                ${modalidadBadge(item.modalidad)}
              </div>
              ${renderHorarioDetalle(horarioDias)}
            </div>
          </td>

          <td>
            <div class="vigencia-cell">
              ${(item.fecha_inicio || item.fecha_fin) ? `
                <div class="vigencia-fechas" style="font-size:11px; color:var(--text-secondary); margin-bottom:2px;">
                  ${item.fecha_inicio ? `<span>${formatDate(item.fecha_inicio)}</span>` : ''}
                  ${(item.fecha_inicio && item.fecha_fin) ? `<span class="fecha-arrow">→</span>` : ''}
                  ${item.fecha_fin ? `<span>${formatDate(item.fecha_fin)}</span>` : ''}
                </div>
              ` : ''}
              <div class="duracion-row">
                <span class="duracion-badge" style="font-size:11px; font-weight:700;">${escHtml(item.duracion_texto || (item.modalidad === 'Trabajo en casa' ? 'No aplica' : item.modalidad === 'Horario flexible' ? '8 horas / día' : item.modalidad === 'Teletrabajo' ? '2 días / semana' : 'Jornada ordinaria'))}</span>
              </div>
              ${item.numero_resolucion ? `
                <div style="margin-top:3px; font-size:11px; color:var(--text-muted); font-family:var(--font-mono, monospace);" title="Resolución: ${escHtml(item.numero_resolucion)}">
                  Res: <strong style="color:var(--text-secondary);">${escHtml(item.numero_resolucion)}</strong>
                </div>
              ` : ''}
            </div>
          </td>

          <td>
            ${canManage ? `
            <button type="button" class="badge badge--interactive ${badgeClass(item.estado)}" onclick="HorariosModule.openStatusPicker(${item.id_horario})" title="Clic para cambiar estado de este horario" aria-label="Cambiar estado: ${item.estado}">
              <span>${item.estado}</span>
              <svg class="badge-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
            </button>` : `
            <span class="badge ${badgeClass(item.estado)}">
              <span>${item.estado}</span>
            </span>`}
          </td>

          <td class="td-actions" style="text-align: center;">
            <div class="td-actions-wrap" style="justify-content: center;">
              <button class="btn-action-view" onclick="HorariosModule.openView(${item.id_horario})" title="Ver Detalles y Trazabilidad">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
              ${tieneSoporte ? `
              <button class="btn-action-soporte btn-action-soporte--has-file" onclick="HorariosModule.viewSoporte(${item.id_horario})" title="Ver Hoja de Soporte Firmada">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
              </button>` : (canManage ? `
              <button class="btn-action-soporte" onclick="HorariosModule.openUploadSoporteModal(${item.id_horario})" title="Adjuntar Hoja de Soporte Firmada">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
              </button>` : '')}
              ${canManage ? `
              <button class="btn-action-edit" onclick="HorariosModule.openEdit(${item.id_horario})" title="Editar Esquema">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="btn-action-delete" onclick="HorariosModule.confirmDelete(${item.id_horario}, '${escHtml(item.apellidos_nombres)}')" title="Eliminar Esquema">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
              </button>` : ''}
            </div>
          </td>
        </tr>`;
    }).join('');
  }

  function renderPagination() {
    const el = document.getElementById('horarios-pagination');
    if (!el) return;
    el.innerHTML = `
      <span class="pagination-info">Mostrando ${state.data.length} de ${state.total.toLocaleString('es-CO')} esquemas</span>
      <div class="pagination-btns">
        <button class="page-btn" onclick="HorariosModule.goPage(${state.page - 1})" ${state.page <= 1 ? 'disabled' : ''}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span class="page-btn active">${state.page}</span>
        <span style="color:var(--text-muted);font-size:var(--text-sm)">/ ${state.totalPages}</span>
        <button class="page-btn" onclick="HorariosModule.goPage(${state.page + 1})" ${state.page >= state.totalPages ? 'disabled' : ''}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>`;
  }


  // ─── Modal de Creación / Edición Dinámico ──────────────────────────────────
  const HORARIOS_FORM_TABS = ['tab-hor-servidor', 'tab-hor-esquema', 'tab-hor-acto'];
  let currentScheduleModalItem = null;

  function checkRequiredHorarioFields() {
    const docVal = (document.getElementById('horario-documento')?.value || '').trim();
    const nomVal = (document.getElementById('horario-nombre')?.value || '').trim();
    if (!docVal || !nomVal) return false;

    const modRadio = document.querySelector('input[name="modalidad_radio"]:checked');
    if (!modRadio) return false;
    const mod = modRadio.value;

    if (mod === 'Teletrabajo') {
      const dias = (document.getElementById('dias-teletrabajo')?.value || '').trim();
      if (!dias) return false;
    } else if (mod === 'Horario flexible') {
      const franja = (document.getElementById('franja-ingreso')?.value || '').trim();
      if (!franja) return false;
    }

    const fi = (document.getElementById('horario-fecha-inicio')?.value || '').trim();
    if (!fi) return false;

    return true;
  }

  function refreshHorarioSubmitButtonState() {
    const btn = document.getElementById('btn-save-horario');
    if (!btn || currentScheduleModalItem) return;
    const curActiveTab = document.querySelector('.form-tab-btn.active')?.getAttribute('data-tab');
    const isLast = (curActiveTab === HORARIOS_FORM_TABS[HORARIOS_FORM_TABS.length - 1]);
    const isReady = isLast || checkRequiredHorarioFields();
    if (isReady) {
      btn.disabled = false;
      btn.classList.remove('is-disabled', 'btn-wizard-submit');
      btn.classList.add('btn-primary', 'btn-wizard-submit-ready');
      btn.removeAttribute('disabled');
      btn.removeAttribute('title');
      btn.onclick = () => HorariosModule.submitScheduleForm();
    } else {
      btn.disabled = true;
      btn.classList.remove('btn-primary', 'btn-wizard-submit-ready');
      btn.classList.add('btn-wizard-submit', 'is-disabled');
      btn.setAttribute('disabled', 'disabled');
      btn.setAttribute('title', 'Complete servidor, modalidad y vigencia o avance a la última pestaña para crear el esquema');
      btn.onclick = null;
    }
  }

  function updateHorariosWizardFooter(tabId) {
    const footer = document.getElementById('modal-footer');
    if (!footer) return;

    const curIdx = HORARIOS_FORM_TABS.indexOf(tabId);
    const prevTab = curIdx > 0 ? HORARIOS_FORM_TABS[curIdx - 1] : null;
    const nextTab = curIdx < HORARIOS_FORM_TABS.length - 1 ? HORARIOS_FORM_TABS[curIdx + 1] : null;
    const isEdit = Boolean(currentScheduleModalItem);
    const isLast = (curIdx === HORARIOS_FORM_TABS.length - 1);

    const arrowNextSvg = `<svg class="wizard-arrow-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:14px;height:14px;margin-left:4px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>`;
    const arrowPrevSvg = `<svg class="wizard-prev-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:14px;height:14px;margin-right:4px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>`;
    const saveCheckSvg = `<svg class="wizard-save-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:14px;height:14px;margin-right:4px;"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

    let buttonsHtml = '';

    if (prevTab) {
      buttonsHtml += `<button type="button" class="btn btn-wizard-prev" id="btn-wizard-prev" onclick="HorariosModule.switchFormTab('${prevTab}')">${arrowPrevSvg}<span>Anterior</span></button>`;
    }

    const isComplete = checkRequiredHorarioFields();
    const canSubmit = isLast || isComplete;

    if (isEdit) {
      buttonsHtml += `<button type="button" class="btn btn-gold" id="btn-save-horario" onclick="HorariosModule.submitScheduleForm(${currentScheduleModalItem.id_horario})">${saveCheckSvg}<span>Guardar Cambios</span></button>`;
    } else {
      buttonsHtml += `<button type="button" class="btn ${canSubmit ? 'btn-primary btn-wizard-submit-ready' : 'btn-wizard-submit is-disabled'}" id="btn-save-horario" ${canSubmit ? 'onclick="HorariosModule.submitScheduleForm()"' : 'disabled title="Complete servidor, modalidad y vigencia o avance a la última pestaña para crear el esquema"'}>${saveCheckSvg}<span>Crear Esquema</span></button>`;
    }

    if (nextTab) {
      buttonsHtml += `<button type="button" class="btn btn-wizard-next" onclick="HorariosModule.switchFormTab('${nextTab}')"><span>Continuar</span>${arrowNextSvg}</button>`;
    }

    footer.innerHTML = buttonsHtml;
  }

  function switchFormTab(tabId) {
    const modalBody = document.getElementById('modal-body');
    if (!modalBody) return;
    modalBody.querySelectorAll('.form-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });
    modalBody.querySelectorAll('.form-tab-pane').forEach(pane => {
      pane.classList.toggle('active', pane.id === tabId);
    });
    updateHorariosWizardFooter(tabId);
    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels(modalBody);
    }
  }

  function openScheduleModal(item = null) {
    if (!Auth.canEdit('horarios')) {
      App.showToast('No tienes permisos para ' + (item ? 'editar' : 'crear') + ' esquemas de horarios.', 'warning');
      return;
    }
    currentScheduleModalItem = item;
    const isEdit = Boolean(item);
    const title = isEdit ? 'Editar Esquema de Horario' : 'Registrar Nuevo Esquema de Horario';

    const curModalidad = isEdit ? (item?.modalidad || 'Teletrabajo') : '';
    const curTipoCalc = isEdit ? (item?.tipo_calculo || 'Hábiles') : (item?.tipo_calculo || '');

    const initialDaysLower = isEdit ? (item?.dias_teletrabajo || '').toLowerCase() : '';
    const hasLun = isEdit ? initialDaysLower.includes('lun') : false;
    const hasMar = isEdit ? initialDaysLower.includes('mar') : false;
    const hasMie = isEdit ? (initialDaysLower.includes('mie') || initialDaysLower.includes('mié')) : false;
    const hasJue = isEdit ? initialDaysLower.includes('jue') : false;
    const hasVie = isEdit ? initialDaysLower.includes('vie') : false;

    let defaultDuracion = item?.duracion_texto || '';
    if (!defaultDuracion && isEdit) {
      if (curModalidad === 'Teletrabajo') {
        const count = [hasLun, hasMar, hasMie, hasJue, hasVie].filter(Boolean).length || 2;
        defaultDuracion = `${count} días / semana`;
      } else if (curModalidad === 'Horario flexible') {
        defaultDuracion = '8 horas / día';
      } else if (curModalidad === 'Trabajo en casa') {
        defaultDuracion = 'No aplica';
      } else {
        defaultDuracion = 'Jornada ordinaria';
      }
    }

    let maxFound = 0;
    if (Array.isArray(state.data) && state.data.length > 0) {
      state.data.forEach((d) => {
        const val = parseInt(d.numero_consecutivo, 10);
        if (!isNaN(val) && val > maxFound) maxFound = val;
      });
    }
    if (typeof state.total === 'number' && state.total > maxFound) {
      maxFound = state.total;
    }
    currentMinConsecutivo = maxFound + 1;

    let consecutivoVal = item?.numero_consecutivo || '';
    if (!consecutivoVal && !isEdit) {
      consecutivoVal = currentMinConsecutivo;
    }

    const bodyHtml = `
      <div class="emp-form-wrapper">
        <!-- Pestañas de Navegación del Asistente -->
        <div class="emp-form-tabs-container" style="margin-bottom: 16px;">
          <div class="form-tabs">
            <button type="button" class="form-tab-btn active" data-tab="tab-hor-servidor" onclick="HorariosModule.switchFormTab('tab-hor-servidor')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              <span>Servidor & Ubicación</span>
            </button>
            <button type="button" class="form-tab-btn" data-tab="tab-hor-esquema" onclick="HorariosModule.switchFormTab('tab-hor-esquema')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              <span>Esquema & Horario</span>
            </button>
            <button type="button" class="form-tab-btn" data-tab="tab-hor-acto" onclick="HorariosModule.switchFormTab('tab-hor-acto')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
              <span>Acto & Vigencia</span>
            </button>
          </div>
        </div>

        <form id="form-horario" onsubmit="return false;">
          <!-- ─── PESTAÑA 1: SERVIDOR & UBICACIÓN ─── -->
          <div id="tab-hor-servidor" class="form-tab-pane active">
            <!-- Tarjeta de Servidor Oficial Vinculado -->
            <div id="horario-servidor-loaded-card" class="servidor-loaded-card" style="${(item?.apellidos_nombres || item?.persona) ? 'display:block;' : 'display:none;'} margin-bottom:14px;">
              ${(item?.apellidos_nombres || item?.persona) ? renderHorarioServidorCardHtml(item) : ''}
            </div>

            <div class="form-group span-2 autocomplete-wrapper" id="horario-search-wrapper" style="margin-bottom:14px; ${(item?.apellidos_nombres || item?.persona) ? 'display:none;' : ''}">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <label for="horario-search-emp" class="form-label" style="font-weight:700; text-transform:uppercase; letter-spacing:0.3px; margin:0;">BUSCAR SERVIDOR EN NÓMINA (NOMBRE O CÉDULA)</label>
              </div>
              <div class="form-group floating-group">
                <input type="text" id="horario-search-emp" class="form-input" placeholder=" " autocomplete="off" enterkeyhint="search" />
                <label for="horario-search-emp" class="form-label">Escriba nombre o cédula para autocompletar...</label>
              </div>
              <div id="horario-emp-results" class="autocomplete-dropdown" style="display:none;"></div>
            </div>

            <div class="form-grid">
              <div class="form-group floating-group ${item?.apellidos_nombres ? 'is-floated' : ''}">
                <input type="text" id="horario-nombre" class="form-input font-bold" placeholder=" " enterkeyhint="next" value="${escHtml(item?.apellidos_nombres || '')}" />
                <label for="horario-nombre" class="form-label">Nombres y Apellidos</label>
              </div>

              <div class="form-group floating-group ${item?.documento ? 'is-floated' : ''}">
                <input type="text" id="horario-documento" class="form-input font-mono font-bold" placeholder=" " inputmode="numeric" enterkeyhint="next" value="${escHtml(item?.documento || '')}" />
                <label for="horario-documento" class="form-label">Documento de Identidad (C.C.)</label>
              </div>

              <div class="form-group floating-group ${item?.cargo ? 'is-floated' : ''}">
                <input type="text" id="horario-cargo" class="form-input" placeholder=" " enterkeyhint="next" value="${escHtml(item?.cargo || '')}" />
                <label for="horario-cargo" class="form-label">Cargo Institucional</label>
              </div>

              <div style="display:flex; gap:10px;">
                <div class="form-group floating-group ${item?.codigo ? 'is-floated' : ''}" style="flex:1;">
                  <input type="text" id="horario-codigo" class="form-input font-mono" placeholder=" " enterkeyhint="next" value="${escHtml(item?.codigo || '')}" />
                  <label for="horario-codigo" class="form-label">Código</label>
                </div>
                <div class="form-group floating-group ${item?.grado ? 'is-floated' : ''}" style="flex:1;">
                  <input type="text" id="horario-grado" class="form-input font-mono" placeholder=" " inputmode="numeric" enterkeyhint="next" value="${escHtml(item?.grado || '')}" />
                  <label for="horario-grado" class="form-label">Grado</label>
                </div>
              </div>

              <div class="form-group floating-group ${item?.dependencia ? 'is-floated' : ''}">
                <input type="text" id="horario-dependencia" class="form-input" placeholder=" " enterkeyhint="next" value="${escHtml(item?.dependencia || '')}" />
                <label for="horario-dependencia" class="form-label">Dependencia</label>
              </div>

              <div class="form-group floating-group ${item?.secretaria ? 'is-floated' : ''}">
                <input type="text" id="horario-secretaria" class="form-input" placeholder=" " enterkeyhint="next" value="${escHtml(item?.secretaria || '')}" />
                <label for="horario-secretaria" class="form-label">Secretaría</label>
              </div>

              <div class="form-group floating-group span-2 ${item?.telefono ? 'is-floated' : ''}">
                <input type="text" id="horario-telefono" class="form-input font-mono" placeholder=" " enterkeyhint="next" value="${escHtml(item?.telefono || '')}" />
                <label for="horario-telefono" class="form-label">Teléfono de Contacto (Opcional)</label>
              </div>
            </div>
          </div>

          <!-- ─── PESTAÑA 2: ESQUEMA & HORARIO ─── -->
          <div id="tab-hor-esquema" class="form-tab-pane">
            <div class="form-group span-2" style="margin-bottom:14px;">
              <label class="form-label" style="font-weight:700; text-transform:uppercase; letter-spacing:0.3px; margin-bottom:8px; display:block;">SELECCIONE LA SITUACIÓN ADMINISTRATIVA / MODALIDAD</label>
              <div class="modalidad-cards-selector">
                <label class="modalidad-card-option ${curModalidad === 'Teletrabajo' ? 'selected' : ''}">
                  <input type="radio" name="modalidad_radio" value="Teletrabajo" ${curModalidad === 'Teletrabajo' ? 'checked' : ''} />
                  <div class="mcard-icon">💻</div>
                  <div class="mcard-info">
                    <strong>Teletrabajo</strong>
                    <span>Alternancia de días en casa y oficina</span>
                  </div>
                </label>

                <label class="modalidad-card-option ${curModalidad === 'Horario flexible' ? 'selected' : ''}">
                  <input type="radio" name="modalidad_radio" value="Horario flexible" ${curModalidad === 'Horario flexible' ? 'checked' : ''} />
                  <div class="mcard-icon">⏰</div>
                  <div class="mcard-info">
                    <strong>Horario Flexible</strong>
                    <span>Franjas horarias concertadas</span>
                  </div>
                </label>

                <label class="modalidad-card-option ${curModalidad === 'Trabajo en casa' ? 'selected' : ''}">
                  <input type="radio" name="modalidad_radio" value="Trabajo en casa" ${curModalidad === 'Trabajo en casa' ? 'checked' : ''} />
                  <div class="mcard-icon">🏠</div>
                  <div class="mcard-info">
                    <strong>Trabajo en Casa</strong>
                    <span>Modalidad transitoria y excepcional</span>
                  </div>
                </label>

                <label class="modalidad-card-option ${curModalidad === 'Presencial' ? 'selected' : ''}">
                  <input type="radio" name="modalidad_radio" value="Presencial" ${curModalidad === 'Presencial' ? 'checked' : ''} />
                  <div class="mcard-icon">🏢</div>
                  <div class="mcard-info">
                    <strong>Presencial</strong>
                    <span>Jornada ordinaria en sede física</span>
                  </div>
                </label>
              </div>
            </div>

            <!-- Subsección Dinámica: Teletrabajo -->
            <div id="dynamic-section-teletrabajo" class="dynamic-subform" style="display:${curModalidad === 'Teletrabajo' ? 'block' : 'none'}; margin-bottom:14px;">
              <div class="subform-banner subform-banner--purple" style="margin-bottom:12px;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
                  <line x1="8" y1="21" x2="16" y2="21"/>
                  <line x1="12" y1="17" x2="12" y2="21"/>
                </svg>
                <span>Días de Teletrabajo / Alternancia Semanal</span>
              </div>

              <div style="margin-bottom:12px;">
                <label class="form-label" style="margin-bottom:6px;">Selección de Días en Casa / Remotos (Clic para alternar):</label>
                <div class="day-chips-group" id="teletrabajo-day-chips" style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="chip-day ${hasLun ? 'active' : ''}" data-day="Lunes" data-abbr="Lun" style="padding:6px 14px; border-radius:20px; font-weight:700; font-size:12px; cursor:pointer; border:1.5px solid var(--color-border); background:var(--color-bg-secondary); color:var(--text-secondary);">Lun</button>
                  <button type="button" class="chip-day ${hasMar ? 'active' : ''}" data-day="Martes" data-abbr="Mar" style="padding:6px 14px; border-radius:20px; font-weight:700; font-size:12px; cursor:pointer; border:1.5px solid var(--color-border); background:var(--color-bg-secondary); color:var(--text-secondary);">Mar</button>
                  <button type="button" class="chip-day ${hasMie ? 'active' : ''}" data-day="Miércoles" data-abbr="Mie" style="padding:6px 14px; border-radius:20px; font-weight:700; font-size:12px; cursor:pointer; border:1.5px solid var(--color-border); background:var(--color-bg-secondary); color:var(--text-secondary);">Mié</button>
                  <button type="button" class="chip-day ${hasJue ? 'active' : ''}" data-day="Jueves" data-abbr="Jue" style="padding:6px 14px; border-radius:20px; font-weight:700; font-size:12px; cursor:pointer; border:1.5px solid var(--color-border); background:var(--color-bg-secondary); color:var(--text-secondary);">Jue</button>
                  <button type="button" class="chip-day ${hasVie ? 'active' : ''}" data-day="Viernes" data-abbr="Vie" style="padding:6px 14px; border-radius:20px; font-weight:700; font-size:12px; cursor:pointer; border:1.5px solid var(--color-border); background:var(--color-bg-secondary); color:var(--text-secondary);">Vie</button>
                </div>
              </div>

              <div class="form-grid">
                <div class="form-group floating-group ${item?.dias_teletrabajo ? 'is-floated' : ''}">
                  <input type="text" id="dias-teletrabajo" class="form-input font-bold" placeholder=" " enterkeyhint="next" value="${escHtml(item?.dias_teletrabajo || '')}" />
                  <label for="dias-teletrabajo" class="form-label">Días de Teletrabajo (Texto)</label>
                </div>
                <div class="form-group floating-group ${item?.subtipo_teletrabajo ? 'is-floated' : ''}">
                  <select id="subtipo-teletrabajo" class="filter-select">
                    <option value="" disabled ${!item?.subtipo_teletrabajo ? 'selected' : ''}>Seleccione subtipo...</option>
                    <option value="Suplementario (Híbrido)" ${item?.subtipo_teletrabajo === 'Suplementario (Híbrido)' ? 'selected' : ''}>Suplementario (Híbrido)</option>
                    <option value="Autónomo" ${item?.subtipo_teletrabajo === 'Autónomo' ? 'selected' : ''}>Autónomo (100% Remoto)</option>
                    <option value="Móvil" ${item?.subtipo_teletrabajo === 'Móvil' ? 'selected' : ''}>Móvil (Itinerante)</option>
                  </select>
                  <label for="subtipo-teletrabajo" class="form-label">Subtipo de Teletrabajo</label>
                </div>
              </div>
            </div>

            <!-- Subsección Dinámica: Horario Flexible -->
            <div id="dynamic-section-horario-flexible" class="dynamic-subform" style="display:${curModalidad === 'Horario flexible' ? 'block' : 'none'}; margin-bottom:14px;">
              <div class="subform-banner subform-banner--cyan" style="margin-bottom:12px;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                </svg>
                <span>Franjas Horarias de Jornada Concertada con Selección y Cálculo Automático</span>
              </div>

              <!-- Selector de Franjas Predefinidas -->
              <div class="form-group floating-group is-floated" style="margin-bottom:10px;">
                <select id="select-franja-preset" class="filter-select form-select font-bold" aria-label="Franja Horaria Predefinida">
                  <option value="" disabled ${!item?.franja_ingreso ? 'selected' : ''}>-- Seleccione una Franja Concertada --</option>
                  <option value="8:00 AM a 12:00 M y 1:00 PM a 5:00 PM" data-dur="8 horas / día (40h semanales)">8:00 AM - 12:00 M / 1:00 PM - 5:00 PM (8h/día, 40h semanales)</option>
                  <option value="7:00 AM a 12:00 M y 1:30 PM a 4:30 PM" data-dur="8 horas / día (40h semanales)">7:00 AM - 12:00 M / 1:30 PM - 4:30 PM (8h/día, 40h semanales)</option>
                  <option value="7:30 AM a 12:30 PM y 1:30 PM a 4:30 PM" data-dur="8 horas / día (40h semanales)">7:30 AM - 12:30 PM / 1:30 PM - 4:30 PM (8h/día, 40h semanales)</option>
                  <option value="7:00 AM a 1:00 PM y 2:00 PM a 4:00 PM" data-dur="8 horas / día (40h semanales)">7:00 AM - 1:00 PM / 2:00 PM - 4:00 PM (8h/día, 40h semanales)</option>
                  <option value="8:00 AM a 1:00 PM y 2:00 PM a 5:00 PM" data-dur="8 horas / día (40h semanales)">8:00 AM - 1:00 PM / 2:00 PM - 5:00 PM (8h/día, 40h semanales)</option>
                  <option value="__custom__">Otra franja personalizada (Calculadora automática de horas)</option>
                </select>
                <label for="select-franja-preset" class="form-label">Franja Horaria Predefinida (Desplegable)</label>
              </div>

              <div style="margin-bottom:12px;">
                <label class="form-label" style="margin-bottom:6px; font-size:11.5px; color:var(--text-secondary);">Accesos rápidos directos (clic para aplicar):</label>
                <div class="franja-quick-buttons" style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="btn btn-outline btn-sm chip-franja" data-franja="8:00 AM a 12:00 M y 1:00 PM a 5:00 PM" data-dur="8 horas / día (40h semanales)" style="font-size:11px; padding:4px 10px;">8:00 AM - 12:00 M / 1:00 PM - 5:00 PM (8h)</button>
                  <button type="button" class="btn btn-outline btn-sm chip-franja" data-franja="7:00 AM a 12:00 M y 1:30 PM a 4:30 PM" data-dur="8 horas / día (40h semanales)" style="font-size:11px; padding:4px 10px;">7:00 AM - 12:00 M / 1:30 PM - 4:30 PM (8h)</button>
                  <button type="button" class="btn btn-outline btn-sm chip-franja" data-franja="7:30 AM a 12:30 PM y 1:30 PM a 4:30 PM" data-dur="8 horas / día (40h semanales)" style="font-size:11px; padding:4px 10px;">7:30 AM - 12:30 PM / 1:30 PM - 4:30 PM (8h)</button>
                </div>
              </div>

              <!-- Calculadora personalizada de horas con identidad institucional Boyacá -->
              <div id="custom-franja-builder" class="t360-franja-builder" style="display:none;">
                <div class="t360-franja-builder-header">
                  <div class="t360-franja-builder-title">
                    <span class="t360-franja-builder-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="9"></circle>
                        <polyline points="12 7 12 12 15.5 14"></polyline>
                      </svg>
                    </span>
                    <span>Configurar Horario Personalizado</span>
                  </div>
                  <span id="t360-franja-live-pill" class="t360-franja-live-pill">8h / día · 40h / sem</span>
                </div>

                <div class="t360-franja-blocks">
                  <!-- Bloque Mañana -->
                  <div class="t360-franja-block">
                    <div class="t360-franja-block-head t360-franja-block-head--am">
                      <span class="t360-franja-block-head-left">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M17 18a5 5 0 0 0-10 0"></path>
                          <line x1="12" y1="9" x2="12" y2="2"></line>
                          <line x1="4.22" y1="10.22" x2="5.64" y2="11.64"></line>
                          <line x1="1" y1="18" x2="3" y2="18"></line>
                          <line x1="21" y1="18" x2="23" y2="18"></line>
                          <line x1="18.36" y1="11.64" x2="19.78" y2="10.22"></line>
                          <line x1="23" y1="22" x2="1" y2="22"></line>
                        </svg>
                        Jornada Mañana
                      </span>
                      <span id="t360-subtotal-am" class="t360-franja-block-subtotal">4h</span>
                    </div>
                    <div class="t360-franja-pair">
                      <div class="t360-time-field">
                        <span class="t360-time-field-label">Entrada</span>
                        <input type="hidden" id="custom-franja-m-in" value="08:00" />
                        <button type="button" class="t360-time-trigger" data-time-target="custom-franja-m-in" data-time-label="Mañana · Entrada" aria-haspopup="dialog" aria-expanded="false">
                          <span class="t360-time-trigger-left">
                            <span class="t360-time-clock-badge" aria-hidden="true">
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 13.5"></polyline></svg>
                            </span>
                            <span class="t360-time-value-wrap">
                              <span class="t360-time-digits">08:00</span>
                              <span class="t360-time-period">a. m.</span>
                            </span>
                          </span>
                          <svg class="t360-time-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
                        </button>
                      </div>
                      <span class="t360-franja-arrow" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                      </span>
                      <div class="t360-time-field">
                        <span class="t360-time-field-label">Salida</span>
                        <input type="hidden" id="custom-franja-m-out" value="12:00" />
                        <button type="button" class="t360-time-trigger" data-time-target="custom-franja-m-out" data-time-label="Mañana · Salida" aria-haspopup="dialog" aria-expanded="false">
                          <span class="t360-time-trigger-left">
                            <span class="t360-time-clock-badge" aria-hidden="true">
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 13.5"></polyline></svg>
                            </span>
                            <span class="t360-time-value-wrap">
                              <span class="t360-time-digits">12:00</span>
                              <span class="t360-time-period">m.</span>
                            </span>
                          </span>
                          <svg class="t360-time-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
                        </button>
                      </div>
                    </div>
                  </div>

                  <!-- Bloque Tarde -->
                  <div class="t360-franja-block">
                    <div class="t360-franja-block-head t360-franja-block-head--pm">
                      <span class="t360-franja-block-head-left">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="5"></circle>
                          <line x1="12" y1="1" x2="12" y2="3"></line>
                          <line x1="12" y1="21" x2="12" y2="23"></line>
                          <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
                          <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
                          <line x1="1" y1="12" x2="3" y2="12"></line>
                          <line x1="21" y1="12" x2="23" y2="12"></line>
                          <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
                          <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
                        </svg>
                        Jornada Tarde
                      </span>
                      <span id="t360-subtotal-pm" class="t360-franja-block-subtotal">4h</span>
                    </div>
                    <div class="t360-franja-pair">
                      <div class="t360-time-field">
                        <span class="t360-time-field-label">Entrada</span>
                        <input type="hidden" id="custom-franja-t-in" value="13:00" />
                        <button type="button" class="t360-time-trigger" data-time-target="custom-franja-t-in" data-time-label="Tarde · Entrada" aria-haspopup="dialog" aria-expanded="false">
                          <span class="t360-time-trigger-left">
                            <span class="t360-time-clock-badge" aria-hidden="true">
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 13.5"></polyline></svg>
                            </span>
                            <span class="t360-time-value-wrap">
                              <span class="t360-time-digits">01:00</span>
                              <span class="t360-time-period">p. m.</span>
                            </span>
                          </span>
                          <svg class="t360-time-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
                        </button>
                      </div>
                      <span class="t360-franja-arrow" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                      </span>
                      <div class="t360-time-field">
                        <span class="t360-time-field-label">Salida</span>
                        <input type="hidden" id="custom-franja-t-out" value="17:00" />
                        <button type="button" class="t360-time-trigger" data-time-target="custom-franja-t-out" data-time-label="Tarde · Salida" aria-haspopup="dialog" aria-expanded="false">
                          <span class="t360-time-trigger-left">
                            <span class="t360-time-clock-badge" aria-hidden="true">
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 13.5"></polyline></svg>
                            </span>
                            <span class="t360-time-value-wrap">
                              <span class="t360-time-digits">05:00</span>
                              <span class="t360-time-period">p. m.</span>
                            </span>
                          </span>
                          <svg class="t360-time-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="form-group floating-group ${item?.franja_ingreso || (isEdit && item?.dias_teletrabajo) ? 'is-floated' : ''}" style="margin-bottom:6px;">
                <input type="text" id="franja-ingreso" class="form-input font-bold" placeholder=" " enterkeyhint="next" value="${escHtml(item?.franja_ingreso || (isEdit ? (item?.dias_teletrabajo || '') : ''))}" />
                <label for="franja-ingreso" class="form-label">Franja Horaria Concertada (Detalle Oficial)</label>
              </div>
              <div style="font-size:11px; color:#16a34a; font-weight:600; display:flex; align-items:center; gap:5px; margin-bottom:12px;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:13px;height:13px;"><polyline points="20 6 9 17 4 12"></polyline></svg>
                <span>Duración y vigencia calculadas automáticamente según la selección</span>
              </div>
            </div>

            <!-- Subsección Dinámica: Trabajo en casa -->
            <div id="dynamic-section-trabajo-casa" class="dynamic-subform" style="display:${curModalidad === 'Trabajo en casa' ? 'block' : 'none'}; margin-bottom:14px;">
              <div class="subform-banner subform-banner--amber" style="margin-bottom:12px;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                  <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
                <span>Situación transitoria y excepcional. En los registros oficiales no tiene vigencia ni fechas fijas. Duración: No aplica.</span>
              </div>

              <div class="form-group floating-group ${item?.motivo_trabajo_casa ? 'is-floated' : ''}">
                <input type="text" id="motivo-trabajo-casa" class="form-input" placeholder=" " enterkeyhint="next" value="${escHtml(item?.motivo_trabajo_casa || '')}" />
                <label for="motivo-trabajo-casa" class="form-label">Justificación o Motivo Transitorio (Opcional)</label>
              </div>
            </div>

            <!-- Subsección Dinámica: Presencial -->
            <div id="dynamic-section-presencial" class="dynamic-subform" style="display:${curModalidad === 'Presencial' ? 'block' : 'none'}; margin-bottom:14px;">
              <div class="subform-banner" style="background:rgba(59, 130, 246, 0.12); color:#2563eb; border:1px solid rgba(59, 130, 246, 0.25);">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
                </svg>
                <span>Jornada ordinaria en sede física institucional (44 horas semanales, Lunes a Viernes).</span>
              </div>
            </div>

            <div class="form-group floating-group ${defaultDuracion ? 'is-floated' : ''}">
              <input type="text" id="horario-duracion-texto" class="form-input font-bold" value="${escHtml(defaultDuracion)}" placeholder=" " enterkeyhint="next" />
              <label for="horario-duracion-texto" class="form-label">Vigencia y Duración Estipulada (Calculada Automáticamente)</label>
            </div>
          </div>

          <!-- ─── PESTAÑA 3: ACTO & VIGENCIA ─── -->
          <div id="tab-hor-acto" class="form-tab-pane">
            <!-- Tarjeta Ejecutiva de Consecutivo Oficial -->
            <div class="consecutivo-card">
              <div class="consecutivo-card-left">
                <div class="consecutivo-card-icon">#</div>
                <div class="consecutivo-card-info">
                  <div class="consecutivo-card-title-row">
                    <h4 class="consecutivo-card-title">Número Consecutivo Oficial</h4>
                    <span class="consecutivo-card-badge">Correlativo Oficial</span>
                  </div>
                  <p class="consecutivo-card-desc" id="lbl-min-consecutivo">
                    ${!isEdit ? `Consecutivo correlativo institucional en la relación administrativa (Mínimo requerido: #${currentMinConsecutivo})` : 'Consecutivo oficial asignado a este esquema laboral'}
                  </p>
                </div>
              </div>

              <div class="consecutivo-stepper-wrap">
                <div class="consecutivo-stepper">
                  <button type="button" class="consecutivo-step-btn" id="btn-consecutivo-minus" title="Disminuir consecutivo" aria-label="Disminuir consecutivo" ${!isEdit && (parseInt(consecutivoVal, 10) <= currentMinConsecutivo) ? 'disabled' : ''}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  </button>
                  <div class="consecutivo-input-wrap">
                    <span class="consecutivo-hash-label">#</span>
                    <input type="number" id="horario-consecutivo" class="consecutivo-num-input" min="${!isEdit ? currentMinConsecutivo : 1}" value="${consecutivoVal}" autocomplete="off" />
                  </div>
                  <button type="button" class="consecutivo-step-btn" id="btn-consecutivo-plus" title="Incrementar consecutivo" aria-label="Incrementar consecutivo">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  </button>
                </div>
                <span class="consecutivo-min-tag" id="tag-min-consecutivo">Mín. oficial: #${!isEdit ? currentMinConsecutivo : 1}</span>
              </div>
            </div>

            <div class="form-grid">
              <div class="form-group floating-group ${item?.numero_resolucion ? 'is-floated' : ''}">
                <input type="text" id="horario-resolucion" class="form-input font-mono font-bold" placeholder=" " enterkeyhint="next" value="${escHtml(item?.numero_resolucion || '')}" />
                <label for="horario-resolucion" class="form-label">Número de Resolución / Acto (Opcional)</label>
              </div>

              <div class="form-group floating-group ${(item?.fecha_aprobacion || item?.fecha_resolucion) ? 'is-floated' : ''}">
                <input type="date" id="horario-fecha-aprobacion" class="form-input" value="${item?.fecha_aprobacion ? item.fecha_aprobacion.split('T')[0] : (item?.fecha_resolucion ? item.fecha_resolucion.split('T')[0] : '')
      }" />
                <label for="horario-fecha-aprobacion" class="form-label">Fecha del Acto / Aprobación (Opcional)</label>
              </div>

              <div class="form-group floating-group ${item?.fecha_inicio ? 'is-floated' : ''}">
                <input type="date" id="horario-fecha-inicio" class="form-input" value="${item?.fecha_inicio ? item.fecha_inicio.split('T')[0] : ''
      }" />
                <label for="horario-fecha-inicio" class="form-label">Fecha de Inicio del Esquema</label>
              </div>

              <div class="form-group floating-group ${item?.fecha_fin ? 'is-floated' : ''}">
                <input type="date" id="horario-fecha-fin" class="form-input" value="${item?.fecha_fin ? item.fecha_fin.split('T')[0] : ''
      }" />
                <label for="horario-fecha-fin" class="form-label">Fecha de Terminación (Opcional)</label>
              </div>

              <div class="form-group floating-group ${isEdit && curTipoCalc ? 'is-floated' : ''}">
                <select id="horario-tipo-calculo" class="filter-select">
                  <option value="" disabled ${!curTipoCalc ? 'selected' : ''}>Seleccione tipo de cómputo...</option>
                  <option value="Hábiles" ${curTipoCalc === 'Hábiles' ? 'selected' : ''}>Días Hábiles (L-V)</option>
                  <option value="Calendario" ${curTipoCalc === 'Calendario' ? 'selected' : ''}>Días Calendario</option>
                </select>
                <label for="horario-tipo-calculo" class="form-label">Tipo de Cómputo</label>
              </div>

              <div class="form-group floating-group ${isEdit && item?.estado ? 'is-floated' : ''}">
                <select id="horario-estado" class="filter-select">
                  <option value="" disabled ${!item?.estado ? 'selected' : ''}>Seleccione estado...</option>
                  <option value="Activa" ${(isEdit && item?.estado === 'Activa') ? 'selected' : ''}>Activa (En vigencia)</option>
                  <option value="Pendiente" ${(isEdit && item?.estado === 'Pendiente') ? 'selected' : ''}>Pendiente de inicio</option>
                  <option value="En revisión" ${(isEdit && item?.estado === 'En revisión') ? 'selected' : ''}>En revisión técnica</option>
                  <option value="Caducada" ${(isEdit && item?.estado === 'Caducada') ? 'selected' : ''}>Caducada (Finalizada)</option>
                </select>
                <label for="horario-estado" class="form-label">Estado del Esquema</label>
              </div>

              <!-- Carga de Archivo Soporte (PDF o Imagen) -->
              <div class="form-group span-2">
                <label class="form-label" style="font-weight:700; text-transform:uppercase; letter-spacing:0.3px; margin-bottom:6px; display:block;">DOCUMENTO SOPORTE / HOJA FIRMADA (OPCIONAL)</label>
                <div class="excel-dropzone" id="horario-soporte-dropzone" style="padding: 16px; margin: 0; background: var(--color-bg-secondary, rgba(255,255,255,0.02)); border: 2px dashed var(--color-border); cursor: pointer;">
                  <input type="file" id="horario-soporte-file" accept=".pdf, image/*" style="display:none;" />
                  <div class="excel-dropzone-icon" style="margin-bottom: 6px;">
                    <svg viewBox="0 0 24 24" fill="none" stroke="var(--color-primary, #3b82f6)" stroke-width="2" style="width:28px;height:28px;">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="17 8 12 3 7 8"></polyline>
                      <line x1="12" y1="3" x2="12" y2="15"></line>
                    </svg>
                  </div>
                  <p class="excel-dropzone-title" style="font-size:13px; margin-bottom:2px;">Haz clic o arrastra la resolución o documento firmado (PDF o Imagen)</p>
                  <p class="excel-dropzone-sub" style="font-size:11px;">Formatos: PDF, JPG, PNG (hasta 20MB)</p>
                  
                  <div id="horario-soporte-preview-wrap" style="display:${item?.soporte_acto ? 'block' : 'none'}; margin-top: 10px;">
                    <div class="excel-file-preview-card" style="padding: 8px 12px; margin: 0; background: rgba(59, 130, 246, 0.08); border-color: rgba(59, 130, 246, 0.3);">
                      <div class="excel-file-preview-left">
                        <div class="excel-file-preview-icon" style="font-size:16px;">📄</div>
                        <div class="excel-file-preview-info">
                          <div id="horario-soporte-preview-text" class="excel-file-preview-name" style="font-size:12px;">${item?.soporte_acto ? 'Documento firmado cargado' : ''}</div>
                        </div>
                      </div>
                      <div style="display:flex; gap:6px;">
                        ${item?.soporte_acto ? `<button type="button" class="btn btn-secondary btn-sm" onclick="event.stopPropagation(); HorariosModule.viewSoporte(${item.id_horario})" style="font-size:11px; padding:3px 8px;">Ver</button>` : ''}
                        <button type="button" id="btn-remove-horario-soporte" class="btn btn-danger btn-sm" style="font-size:11px; padding:3px 8px;" title="Remover soporte">Remover</button>
                      </div>
                    </div>
                  </div>
                  <input type="hidden" id="horario-soporte-val" value="${escHtml(item?.soporte_acto || '')}" />
                </div>
              </div>

              <div class="form-group floating-group span-2 ${item?.observaciones ? 'is-floated' : ''}">
                <textarea id="horario-observaciones" class="form-input" rows="2" style="min-height:56px; resize:none; line-height:1.45;" placeholder=" ">${escHtml(item?.observaciones || '')}</textarea>
                <label for="horario-observaciones" class="form-label">Observaciones Generales</label>
              </div>
            </div>
          </div>
        </form>
      </div>
    `;

    App.openModal(title, bodyHtml, [], 'modal-schedule modal-lg');
    updateHorariosWizardFooter('tab-hor-servidor');

    // Si es un nuevo registro, consultar siempre a la API el consecutivo oficial exacto de la BD
    if (!isEdit) {
      API.getNextHorarioConsecutivo()
        .then((res) => {
          if (res && res.nextConsecutivo != null) {
            const apiNext = parseInt(res.nextConsecutivo, 10);
            if (!isNaN(apiNext) && apiNext > 0) {
              currentMinConsecutivo = apiNext;
              const inp = document.getElementById('horario-consecutivo');
              if (inp) {
                inp.min = currentMinConsecutivo;
                inp.placeholder = `Ej: ${currentMinConsecutivo}`;
                const curVal = parseInt(inp.value, 10);
                if (isNaN(curVal) || curVal < currentMinConsecutivo) {
                  inp.value = currentMinConsecutivo;
                }
                inp.setAttribute('title', `El consecutivo oficial no puede ser menor a ${currentMinConsecutivo}`);
              }
              const lbl = document.getElementById('lbl-min-consecutivo');
              if (lbl) {
                lbl.textContent = `Consecutivo correlativo institucional en la relación administrativa (Mínimo requerido: #${currentMinConsecutivo})`;
              }
              const tag = document.getElementById('tag-min-consecutivo');
              if (tag) {
                tag.textContent = `Mín. oficial: #${currentMinConsecutivo}`;
              }
              const minusBtn = document.getElementById('btn-consecutivo-minus');
              if (minusBtn && inp) {
                minusBtn.disabled = (parseInt(inp.value, 10) <= currentMinConsecutivo);
              }
            }
          }
        })
        .catch(() => { });
    }

    bindModalFormEvents(item);

    if (typeof App !== 'undefined') {
      const modalBody = document.getElementById('modal-body');
      if (App.initFormUX) App.initFormUX(modalBody);
      if (App.refreshFloatingLabels) {
        setTimeout(() => App.refreshFloatingLabels(modalBody), 50);
      }
    }
  }

  // ─── Tarjeta Informativa de Servidor Vinculado en Horarios (Lectura & Integridad) ────
  function renderHorarioServidorCardHtml(emp) {
    if (!emp) return '';
    const name = emp.nombre_completo || emp.nombreCompleto || emp.persona || emp.apellidos_nombres || '';
    const doc = emp.cedula || emp.documento || '';
    const initial = name.trim().charAt(0).toUpperCase() || 'S';

    return `
      <div class="servidor-loaded-header">
        <div class="servidor-loaded-avatar">${initial}</div>
        <div class="servidor-loaded-main">
          <div class="servidor-loaded-tag">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            <span>Servidor Institucional de Planta Vinculado</span>
          </div>
          <h4 class="servidor-loaded-name">${escHtml(name)}</h4>
          <div class="servidor-loaded-doc">Cédula: <strong>${escHtml(doc)}</strong></div>
        </div>
        <button type="button" class="btn-servidor-cambiar" id="btn-hor-cambiar-servidor" title="Buscar y vincular otro servidor de planta">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
          Cambiar Servidor
        </button>
      </div>
    `;
  }

  // ─── Lógica Dinámica del Formulario (Autocomplete y Días) ─────────────────
  function bindModalFormEvents(item) {
    const isEdit = Boolean(item);

    // 1. Selector de Modalidad dinámico
    const modalidadRadios = document.querySelectorAll('input[name="modalidad_radio"]');
    modalidadRadios.forEach((radio) => {
      radio.addEventListener('change', () => {
        document.querySelectorAll('.modalidad-card-option').forEach((card) => card.classList.remove('selected'));
        radio.closest('.modalidad-card-option')?.classList.add('selected');

        const val = radio.value;
        const secTele = document.getElementById('dynamic-section-teletrabajo');
        const secFlex = document.getElementById('dynamic-section-horario-flexible');
        const secCasa = document.getElementById('dynamic-section-trabajo-casa');
        const secPres = document.getElementById('dynamic-section-presencial');

        if (secTele) secTele.style.display = val === 'Teletrabajo' ? 'block' : 'none';
        if (secFlex) secFlex.style.display = val === 'Horario flexible' ? 'block' : 'none';
        if (secCasa) secCasa.style.display = val === 'Trabajo en casa' ? 'block' : 'none';
        if (secPres) secPres.style.display = val === 'Presencial' ? 'block' : 'none';

        const durInput = document.getElementById('horario-duracion-texto');
        if (durInput) {
          if (val === 'Teletrabajo') {
            const activeDays = Array.from(document.querySelectorAll('#teletrabajo-day-chips .chip-day.active'));
            durInput.value = `${activeDays.length || 2} días / semana`;
          } else if (val === 'Horario flexible') {
            durInput.value = '8 horas / día';
          } else if (val === 'Trabajo en casa') {
            durInput.value = 'No aplica';
          } else if (val === 'Presencial') {
            durInput.value = 'Jornada ordinaria';
          }
        }
        if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
          App.refreshFloatingLabels(document.getElementById('modal-body'));
        }
      });
    });

    // 2. Chips interactivos de días para Teletrabajo
    const dayChips = document.querySelectorAll('#teletrabajo-day-chips .chip-day');
    dayChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        chip.classList.toggle('active');
        if (chip.classList.contains('active')) {
          chip.style.background = 'var(--color-primary, #287522)';
          chip.style.borderColor = 'var(--color-primary, #287522)';
          chip.style.color = '#ffffff';
        } else {
          chip.style.background = 'var(--color-bg-secondary)';
          chip.style.borderColor = 'var(--color-border)';
          chip.style.color = 'var(--text-secondary)';
        }

        const activeChips = Array.from(document.querySelectorAll('#teletrabajo-day-chips .chip-day.active'));
        const activeNames = activeChips.map((c) => c.getAttribute('data-day'));

        let daysText = '';
        if (activeNames.length === 0) {
          daysText = '';
        } else if (activeNames.length === 1) {
          daysText = activeNames[0];
        } else if (activeNames.length === 2) {
          daysText = `${activeNames[0]} y ${activeNames[1]}`;
        } else {
          daysText = `${activeNames.slice(0, -1).join(', ')} y ${activeNames[activeNames.length - 1]}`;
        }

        const diasInput = document.getElementById('dias-teletrabajo');
        if (diasInput) diasInput.value = daysText;

        const durInput = document.getElementById('horario-duracion-texto');
        if (durInput) {
          durInput.value = activeNames.length > 0 ? `${activeNames.length} días / semana` : '2 días / semana';
        }

        if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
          App.refreshFloatingLabels(document.getElementById('modal-body'));
        }
      });

      // Estilo inicial
      if (chip.classList.contains('active')) {
        chip.style.background = 'var(--color-primary, #287522)';
        chip.style.borderColor = 'var(--color-primary, #287522)';
        chip.style.color = '#ffffff';
      }
    });

    // 3. Selección y Cálculo Automático de Franja Horaria para Horario Flexible
    //    con Selector de Hora Institucional Boyacá (reemplaza el input[type="time"] nativo)
    const selectFranja = document.getElementById('select-franja-preset');
    const franjaInput = document.getElementById('franja-ingreso');
    const durInput = document.getElementById('horario-duracion-texto');
    const customBuilder = document.getElementById('custom-franja-builder');
    const franjaButtons = document.querySelectorAll('.chip-franja');
    const timeTriggers = document.querySelectorAll('.t360-time-trigger');

    let activeTimePopover = null;
    let activeTimeTrigger = null;
    let cleanupTimePopoverListeners = null;

    function closeT360TimePicker() {
      if (activeTimePopover) {
        activeTimePopover.remove();
        activeTimePopover = null;
      }
      if (activeTimeTrigger) {
        activeTimeTrigger.classList.remove('is-open');
        activeTimeTrigger.setAttribute('aria-expanded', 'false');
        activeTimeTrigger = null;
      }
      if (typeof cleanupTimePopoverListeners === 'function') {
        cleanupTimePopoverListeners();
        cleanupTimePopoverListeners = null;
      }
    }

    function parse24ToParts(val24) {
      const parts = String(val24 || '08:00').split(':').map(Number);
      const h24 = Number.isFinite(parts[0]) ? Math.max(0, Math.min(23, parts[0])) : 8;
      const m = Number.isFinite(parts[1]) ? Math.max(0, Math.min(59, parts[1])) : 0;
      const period = h24 >= 12 ? 'PM' : 'AM';
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      return { h24, h12, m, period };
    }

    function partsTo24(h12, m, period) {
      let h24 = h12 % 12;
      if (period === 'PM') h24 += 12;
      return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }

    function formatTriggerDisplay(val24) {
      const { h24, h12, m, period } = parse24ToParts(val24);
      const digits = `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      const periodLabel = (h24 === 12 && m === 0) ? 'm.' : (period === 'PM' ? 'p. m.' : 'a. m.');
      return { digits, periodLabel };
    }

    function formatOfficial12(val24) {
      const { h24, h12, m, period } = parse24ToParts(val24);
      const ampm = (h24 === 12 && m === 0) ? 'M' : period;
      return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
    }

    function syncTriggerVisual(inputId) {
      const hiddenEl = document.getElementById(inputId);
      const triggerEl = document.querySelector(`.t360-time-trigger[data-time-target="${inputId}"]`);
      if (!hiddenEl || !triggerEl) return;
      const { digits, periodLabel } = formatTriggerDisplay(hiddenEl.value);
      const digitsEl = triggerEl.querySelector('.t360-time-digits');
      const periodEl = triggerEl.querySelector('.t360-time-period');
      if (digitsEl) digitsEl.textContent = digits;
      if (periodEl) periodEl.textContent = periodLabel;
    }

    function formatHoursShort(totalMinutes) {
      if (totalMinutes <= 0) return '0h';
      const h = Math.floor(totalMinutes / 60);
      const m = totalMinutes % 60;
      if (m === 0) return `${h}h`;
      return `${h}h ${m}m`;
    }

    function applyFranjaSelection(franjaVal, durVal) {
      if (franjaInput && franjaVal) franjaInput.value = franjaVal;
      if (durInput && durVal) durInput.value = durVal;
      if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
        App.refreshFloatingLabels(document.getElementById('modal-body'));
      }
    }

    function recalcCustomFranja() {
      const mIn = document.getElementById('custom-franja-m-in')?.value || '08:00';
      const mOut = document.getElementById('custom-franja-m-out')?.value || '12:00';
      const tIn = document.getElementById('custom-franja-t-in')?.value || '13:00';
      const tOut = document.getElementById('custom-franja-t-out')?.value || '17:00';

      ['custom-franja-m-in', 'custom-franja-m-out', 'custom-franja-t-in', 'custom-franja-t-out'].forEach(syncTriggerVisual);

      const parseMin = (tStr) => {
        const parts = (tStr || '0:0').split(':').map(Number);
        return (parts[0] || 0) * 60 + (parts[1] || 0);
      };

      const diffM = parseMin(mOut) - parseMin(mIn);
      const diffT = parseMin(tOut) - parseMin(tIn);
      const hasInvalidRange = diffM <= 0 || diffT <= 0;

      const minM = Math.max(0, diffM);
      const minT = Math.max(0, diffT);
      const totalMin = minM + minT;
      const hours = (totalMin / 60).toFixed(1).replace('.0', '');
      const weeklyHours = ((totalMin * 5) / 60).toFixed(1).replace('.0', '');

      const subAm = document.getElementById('t360-subtotal-am');
      const subPm = document.getElementById('t360-subtotal-pm');
      const livePill = document.getElementById('t360-franja-live-pill');
      if (subAm) subAm.textContent = diffM > 0 ? formatHoursShort(minM) : 'Revisar rango';
      if (subPm) subPm.textContent = diffT > 0 ? formatHoursShort(minT) : 'Revisar rango';
      if (livePill) {
        if (hasInvalidRange) {
          livePill.classList.add('is-warning');
          livePill.textContent = `⚠ Salida debe ser mayor a entrada (${hours}h)`;
        } else {
          livePill.classList.remove('is-warning');
          livePill.textContent = `✓ ${hours}h / día · ${weeklyHours}h / sem`;
        }
      }

      const textFranja = `${formatOfficial12(mIn)} a ${formatOfficial12(mOut)} y ${formatOfficial12(tIn)} a ${formatOfficial12(tOut)}`;
      const textDur = `${hours} horas / día (${weeklyHours}h semanales)`;
      applyFranjaSelection(textFranja, textDur);
    }

    function openT360TimePicker(triggerBtn) {
      const targetId = triggerBtn.getAttribute('data-time-target');
      const contextLabel = triggerBtn.getAttribute('data-time-label') || 'Seleccionar Hora';
      const hiddenInput = document.getElementById(targetId);
      if (!hiddenInput) return;

      // Si ya está abierto para este mismo botón, cerrar (toggle)
      if (activeTimeTrigger === triggerBtn && activeTimePopover) {
        closeT360TimePicker();
        return;
      }
      closeT360TimePicker();

      let stateTime = parse24ToParts(hiddenInput.value);

      const popover = document.createElement('div');
      popover.className = 't360-time-popover';
      popover.setAttribute('role', 'dialog');
      popover.setAttribute('aria-label', contextLabel);

      const hoursHtml = Array.from({ length: 12 }, (_, idx) => {
        const hVal = idx + 1;
        const hStr = String(hVal).padStart(2, '0');
        return `<button type="button" class="t360-tp-item ${stateTime.h12 === hVal ? 'is-selected' : ''}" data-tp-hour="${hVal}">${hStr}</button>`;
      }).join('');

      const minsHtml = Array.from({ length: 60 }, (_, mVal) => {
        const mStr = String(mVal).padStart(2, '0');
        const isQuarter = mVal % 15 === 0;
        return `<button type="button" class="t360-tp-item ${isQuarter ? 'is-quarter' : ''} ${stateTime.m === mVal ? 'is-selected' : ''}" data-tp-min="${mVal}">${mStr}</button>`;
      }).join('');

      const quickMins = [0, 15, 30, 45];
      const quickHtml = quickMins.map((qm) => {
        const qStr = String(qm).padStart(2, '0');
        return `<button type="button" class="t360-tp-quick-pill ${stateTime.m === qm ? 'is-active' : ''}" data-tp-qmin="${qm}">:${qStr}</button>`;
      }).join('');

      popover.innerHTML = `
        <div class="t360-tp-header">
          <div class="t360-tp-header-top">
            <span class="t360-tp-context">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 13.5"></polyline></svg>
              ${escHtml(contextLabel)}
            </span>
            <button type="button" class="t360-tp-close" aria-label="Cerrar selector de hora">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>
          <div class="t360-tp-readout">
            <span class="t360-tp-readout-time"></span>
            <span class="t360-tp-readout-period"></span>
          </div>
        </div>

        <div class="t360-tp-quickbar">
          <span class="t360-tp-quickbar-label">Minutos:</span>
          <div class="t360-tp-quickbar-pills">${quickHtml}</div>
        </div>

        <div class="t360-tp-columns-head">
          <span>Hora</span>
          <span>Min</span>
          <span>Periodo</span>
        </div>

        <div class="t360-tp-columns">
          <div class="t360-tp-col" data-tp-col="hour">${hoursHtml}</div>
          <div class="t360-tp-col" data-tp-col="min">${minsHtml}</div>
          <div class="t360-tp-period-col">
            <button type="button" class="t360-tp-period-btn ${stateTime.period === 'AM' ? 'is-selected' : ''}" data-tp-period="AM">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 18a5 5 0 0 0-10 0"></path><line x1="12" y1="9" x2="12" y2="2"></line><line x1="4.22" y1="10.22" x2="5.64" y2="11.64"></line><line x1="1" y1="18" x2="3" y2="18"></line><line x1="21" y1="18" x2="23" y2="18"></line><line x1="18.36" y1="11.64" x2="19.78" y2="10.22"></line></svg>
              <span class="t360-tp-period-main">a. m.</span>
              <span class="t360-tp-period-sub">Mañana</span>
            </button>
            <button type="button" class="t360-tp-period-btn ${stateTime.period === 'PM' ? 'is-selected' : ''}" data-tp-period="PM">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line></svg>
              <span class="t360-tp-period-main">p. m.</span>
              <span class="t360-tp-period-sub">Tarde</span>
            </button>
          </div>
        </div>

        <div class="t360-tp-footer">
          <span class="t360-tp-hint">Cálculo automático activo</span>
          <button type="button" class="t360-tp-apply-btn">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
            Aplicar
          </button>
        </div>
      `;

      document.body.appendChild(popover);
      activeTimePopover = popover;
      activeTimeTrigger = triggerBtn;
      triggerBtn.classList.add('is-open');
      triggerBtn.setAttribute('aria-expanded', 'true');

      const positionPopover = () => {
        if (!document.body.contains(triggerBtn)) {
          closeT360TimePicker();
          return;
        }
        const rect = triggerBtn.getBoundingClientRect();
        const popW = popover.offsetWidth || 316;
        const popH = popover.offsetHeight || 410;

        // Auto-calibración ante html { zoom: var(--page-zoom, 0.90) } en Chromium moderno
        const popRectVisual = popover.getBoundingClientRect();
        const scale = (popW > 0 && popRectVisual.width > 0)
          ? (popRectVisual.width / popW)
          : (parseFloat(getComputedStyle(document.documentElement).zoom) || 1);

        const triggerTop = rect.top / scale;
        const triggerBottom = rect.bottom / scale;
        const triggerLeft = rect.left / scale;
        const vw = window.innerWidth / scale;
        const vh = window.innerHeight / scale;
        const margin = 12;

        let top = triggerBottom + 8;
        if (top + popH > vh - margin && triggerTop - popH - 8 >= margin) {
          top = triggerTop - popH - 8;
        } else if (top + popH > vh - margin) {
          top = Math.max(margin, vh - popH - margin);
        }

        let left = triggerLeft;
        if (left + popW > vw - margin) {
          left = Math.max(margin, vw - popW - margin);
        }
        left = Math.max(margin, left);

        popover.style.top = `${Math.round(top)}px`;
        popover.style.left = `${Math.round(left)}px`;
      };

      const updatePopoverUI = (scrollToSelected = false) => {
        const val24 = partsTo24(stateTime.h12, stateTime.m, stateTime.period);
        hiddenInput.value = val24;
        const { digits, periodLabel } = formatTriggerDisplay(val24);

        const readoutTime = popover.querySelector('.t360-tp-readout-time');
        const readoutPeriod = popover.querySelector('.t360-tp-readout-period');
        if (readoutTime) readoutTime.textContent = digits;
        if (readoutPeriod) readoutPeriod.textContent = periodLabel;

        popover.querySelectorAll('[data-tp-hour]').forEach((b) => {
          b.classList.toggle('is-selected', Number(b.getAttribute('data-tp-hour')) === stateTime.h12);
        });
        popover.querySelectorAll('[data-tp-min]').forEach((b) => {
          b.classList.toggle('is-selected', Number(b.getAttribute('data-tp-min')) === stateTime.m);
        });
        popover.querySelectorAll('[data-tp-qmin]').forEach((b) => {
          b.classList.toggle('is-active', Number(b.getAttribute('data-tp-qmin')) === stateTime.m);
        });
        popover.querySelectorAll('[data-tp-period]').forEach((b) => {
          b.classList.toggle('is-selected', b.getAttribute('data-tp-period') === stateTime.period);
        });

        recalcCustomFranja();

        if (scrollToSelected) {
          const scrollColCenter = (colSel, itemSel) => {
            const col = popover.querySelector(colSel);
            const active = col?.querySelector(itemSel);
            if (col && active) {
              col.scrollTop = Math.max(0, active.offsetTop - col.clientHeight / 2 + active.clientHeight / 2);
            }
          };
          scrollColCenter('[data-tp-col="hour"]', '.is-selected');
          scrollColCenter('[data-tp-col="min"]', '.is-selected');
        }
      };

      popover.addEventListener('click', (e) => {
        const hourBtn = e.target.closest('[data-tp-hour]');
        if (hourBtn) {
          stateTime.h12 = Number(hourBtn.getAttribute('data-tp-hour'));
          updatePopoverUI(false);
          return;
        }
        const minBtn = e.target.closest('[data-tp-min]');
        if (minBtn) {
          stateTime.m = Number(minBtn.getAttribute('data-tp-min'));
          updatePopoverUI(false);
          return;
        }
        const qMinBtn = e.target.closest('[data-tp-qmin]');
        if (qMinBtn) {
          stateTime.m = Number(qMinBtn.getAttribute('data-tp-qmin'));
          updatePopoverUI(true);
          return;
        }
        const periodBtn = e.target.closest('[data-tp-period]');
        if (periodBtn) {
          stateTime.period = periodBtn.getAttribute('data-tp-period');
          updatePopoverUI(false);
          return;
        }
        if (e.target.closest('.t360-tp-close') || e.target.closest('.t360-tp-apply-btn')) {
          closeT360TimePicker();
        }
      });

      updatePopoverUI(true);
      positionPopover();

      const onOutsideMouseDown = (ev) => {
        if (!popover.contains(ev.target) && !triggerBtn.contains(ev.target)) {
          closeT360TimePicker();
        }
      };
      const onKeyDown = (ev) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          closeT360TimePicker();
          triggerBtn.focus();
        }
      };
      const onViewportChange = () => positionPopover();
      const modalBodyEl = document.getElementById('modal-body');

      setTimeout(() => {
        document.addEventListener('mousedown', onOutsideMouseDown, true);
        document.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('resize', onViewportChange);
        modalBodyEl?.addEventListener('scroll', onViewportChange, { passive: true });
      }, 0);

      cleanupTimePopoverListeners = () => {
        document.removeEventListener('mousedown', onOutsideMouseDown, true);
        document.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('resize', onViewportChange);
        modalBodyEl?.removeEventListener('scroll', onViewportChange);
      };
    }

    timeTriggers.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        openT360TimePicker(btn);
      });
    });

    // Helper: si al editar existe una franja personalizada previa, precargar sus 4 horas
    function tryHydrateCustomTimesFromText(text) {
      const regex = /(\d{1,2}):(\d{2})\s*(AM|PM|M)\s*(?:a|-)\s*(\d{1,2}):(\d{2})\s*(AM|PM|M)\s*(?:y|\/)\s*(\d{1,2}):(\d{2})\s*(AM|PM|M)\s*(?:a|-)\s*(\d{1,2}):(\d{2})\s*(AM|PM|M)/i;
      const m = String(text || '').match(regex);
      if (!m) return;
      const to24 = (hStr, mStr, ap) => {
        const h12 = Number(hStr);
        const min = Number(mStr);
        const normAp = String(ap).toUpperCase();
        const period = normAp === 'AM' ? 'AM' : 'PM';
        return partsTo24(h12, min, period);
      };
      const ids = ['custom-franja-m-in', 'custom-franja-m-out', 'custom-franja-t-in', 'custom-franja-t-out'];
      const vals = [
        to24(m[1], m[2], m[3]),
        to24(m[4], m[5], m[6]),
        to24(m[7], m[8], m[9]),
        to24(m[10], m[11], m[12])
      ];
      ids.forEach((id, idx) => {
        const el = document.getElementById(id);
        if (el) el.value = vals[idx];
      });
    }

    if (selectFranja) {
      if (franjaInput && franjaInput.value) {
        const curVal = franjaInput.value.trim();
        const matchingOpt = Array.from(selectFranja.options).find(o => o.value.trim() === curVal);
        if (matchingOpt) {
          selectFranja.value = matchingOpt.value;
        } else {
          selectFranja.value = '__custom__';
          tryHydrateCustomTimesFromText(curVal);
          if (customBuilder) customBuilder.style.display = 'block';
          recalcCustomFranja();
        }
      }

      selectFranja.addEventListener('change', () => {
        closeT360TimePicker();
        const val = selectFranja.value;
        if (val === '__custom__') {
          if (customBuilder) customBuilder.style.display = 'block';
          recalcCustomFranja();
        } else if (val) {
          if (customBuilder) customBuilder.style.display = 'none';
          const opt = selectFranja.options[selectFranja.selectedIndex];
          const durVal = opt?.getAttribute('data-dur') || '8 horas / día (40h semanales)';
          applyFranjaSelection(val, durVal);
        }
      });
    }

    franjaButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        closeT360TimePicker();
        const franjaVal = btn.getAttribute('data-franja');
        const durVal = btn.getAttribute('data-dur') || '8 horas / día (40h semanales)';
        if (selectFranja) selectFranja.value = franjaVal;
        if (customBuilder) customBuilder.style.display = 'none';
        applyFranjaSelection(franjaVal, durVal);
      });
    });

    // 4. Autocomplete y carga de datos de servidores públicos institucional
    // Trae la información oficial de la BD y la bloquea contra edición:
    // Cédula, Nombres y Apellidos, Código, Grado, Dependencia, Secretaría, Cargo y Teléfono
    const empSearchInput = document.getElementById('horario-search-emp');
    const empResultsDiv = document.getElementById('horario-emp-results');
    const docInputEl = document.getElementById('horario-documento');
    const nameInputEl = document.getElementById('horario-nombre');
    const cardEl = document.getElementById('horario-servidor-loaded-card');
    const searchWrapper = document.getElementById('horario-search-wrapper');
    let docLookupTimeout = null;

    const serverFieldIds = [
      'horario-nombre',
      'horario-documento',
      'horario-cargo',
      'horario-codigo',
      'horario-grado',
      'horario-dependencia',
      'horario-secretaria',
      'horario-telefono'
    ];

    const setServerFieldsLock = (locked) => {
      serverFieldIds.forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.readOnly = locked;
        if (locked) {
          el.setAttribute('readonly', 'readonly');
          el.classList.add('input-locked-servidor', 'field-locked-readonly');
          el.setAttribute('title', 'Dato institucional protegido procedente de la base de datos de planta (bloqueado contra modificación o alteración manual)');
        } else {
          el.removeAttribute('readonly');
          el.classList.remove('input-locked-servidor', 'field-locked-readonly');
          el.removeAttribute('title');
        }
      });
    };

    // Bloqueo estricto por teclado en los campos de servidor cuando están protegidos
    serverFieldIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('keydown', (e) => {
          if (el.readOnly) {
            // Permitir navegación y copiado únicamente
            if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || (e.ctrlKey && ['c', 'C', 'a', 'A'].includes(e.key))) {
              return;
            }
            e.preventDefault();
            App.showToast('Los datos del servidor oficial están protegidos contra modificación. Para asociar otro servidor, use el botón "Cambiar Servidor".', 'warning');
          }
        });
      }
    });

    const clearServidorSelection = () => {
      serverFieldIds.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      setServerFieldsLock(false);
      if (cardEl) {
        cardEl.innerHTML = '';
        cardEl.style.display = 'none';
      }
      if (searchWrapper) {
        searchWrapper.style.display = 'block';
      }
      if (empSearchInput) {
        empSearchInput.value = '';
        empSearchInput.focus();
      }
      if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
        App.refreshFloatingLabels(document.getElementById('modal-body'));
      }
      const curActiveTab = document.querySelector('.form-tab-btn.active')?.getAttribute('data-tab');
      if (curActiveTab) {
        updateHorariosWizardFooter(curActiveTab);
      }
      refreshHorarioSubmitButtonState();
      App.showToast('Selección de servidor limpiada. Busque por nombre o cédula para asociar otro funcionario.', 'info');
    };

    const wireCardChangeButton = () => {
      if (!cardEl) return;
      const btnCambiar = cardEl.querySelector('#btn-hor-cambiar-servidor');
      btnCambiar?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearServidorSelection();
      });
    };

    const populateServidorFields = (emp, notify = true) => {
      if (!emp) return;
      const doc = (emp.cedula || emp.documento || '').toString().trim();
      const name = (emp.nombre_completo || emp.nombreCompleto || emp.persona || emp.apellidos_nombres || '').toString().trim();
      const cargo = (emp.cargo || emp.cargoActual || emp.cargo_actual || emp.cargoBase || '').toString().trim();
      const rawCod = (emp.codigo || emp.codigoActual || emp.codigo_actual || emp.codigoBase || '').toString().trim();
      const codigo = (rawCod && rawCod !== '—' && rawCod !== '-') ? rawCod : 'N/A';
      const rawGrado = (emp.grado || emp.gradoActual || emp.grado_actual || emp.gradoBase || '').toString().trim();
      const grado = (rawGrado && rawGrado !== '—' && rawGrado !== '-') ? rawGrado : 'N/A';
      const rawDept = (emp.dependencia || '').toString().trim();
      const dept = (rawDept && rawDept !== '—') ? rawDept : 'Sin dependencia';
      const rawSec = (emp.secretaria || '').toString().trim();
      const sec = (rawSec && rawSec !== '—') ? rawSec : 'SECRETARÍA GENERAL';
      const rawTel = (emp.telefono || emp.celular || emp.telefono_fijo || '').toString().trim();
      const tel = (rawTel && rawTel !== '—' && rawTel !== '-') ? rawTel : 'N/A';

      const docEl = document.getElementById('horario-documento');
      const nameEl = document.getElementById('horario-nombre');
      const codigoEl = document.getElementById('horario-codigo');
      const gradoEl = document.getElementById('horario-grado');
      const cargoEl = document.getElementById('horario-cargo');
      const deptEl = document.getElementById('horario-dependencia');
      const secEl = document.getElementById('horario-secretaria');
      const telEl = document.getElementById('horario-telefono');

      if (docEl && doc) docEl.value = doc;
      if (nameEl && name) nameEl.value = name;
      if (codigoEl) codigoEl.value = codigo;
      if (gradoEl) gradoEl.value = grado;
      if (cargoEl) cargoEl.value = cargo || 'Cargo no asignado';
      if (deptEl) deptEl.value = dept;
      if (secEl) secEl.value = sec;
      if (telEl) telEl.value = tel;

      if (empSearchInput && name && doc) {
        empSearchInput.value = `${name} (C.C. ${doc})`;
      }

      // Renderizar y mostrar tarjeta de datos cargados oficiales
      if (cardEl) {
        cardEl.innerHTML = renderHorarioServidorCardHtml({
          nombre_completo: name,
          cedula: doc,
          cargo,
          codigo,
          grado,
          dependencia: dept,
          secretaria: sec,
          telefono: tel
        });
        cardEl.style.display = 'block';
        wireCardChangeButton();
      }

      if (searchWrapper) {
        searchWrapper.style.display = 'none';
      }

      // Bloquear los 8 campos para evitar alteración o edición de datos oficiales
      setServerFieldsLock(true);

      // Animación de sincronización visible en los campos
      [docEl, nameEl, codigoEl, gradoEl, cargoEl, deptEl, secEl, telEl].forEach((el) => {
        if (el) {
          el.classList.add('input-flash-blue');
          setTimeout(() => el.classList.remove('input-flash-blue'), 1500);
        }
      });

      if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
        App.refreshFloatingLabels(document.getElementById('modal-body'));
      }

      // Actualizar estado del botón en el wizard si estamos en el último paso
      const curActiveTab = document.querySelector('.form-tab-btn.active')?.getAttribute('data-tab');
      if (curActiveTab) {
        updateHorariosWizardFooter(curActiveTab);
      }
      refreshHorarioSubmitButtonState();

      if (notify && typeof App !== 'undefined' && App.showToast) {
        App.showToast(`Servidor institucional cargado: ${name}`, 'success');
      }
    };

    // Si ya tiene servidor asignado (ej. en modo edición), bloquear los campos y cablear botón
    if (item?.apellidos_nombres || item?.persona) {
      setServerFieldsLock(true);
      wireCardChangeButton();
    }

    // Búsqueda en tiempo real desde el campo de búsqueda principal o cédula o nombre
    const performLiveSearch = (q, targetEl) => {
      clearTimeout(employeeSearchTimeout);
      if (!empResultsDiv) return;

      if (!q || q.length < 2) {
        empResultsDiv.style.display = 'none';
        empResultsDiv.innerHTML = '';
        return;
      }

      employeeSearchTimeout = setTimeout(async () => {
        try {
          const res = await (API.buscarServidor ? API.buscarServidor(q, 8) : API.getEmployees({ q, limit: 8 }));
          const list = res.data || [];
          if (list.length === 0) {
            empResultsDiv.innerHTML = `<div class="autocomplete-item text-muted" style="padding:10px 14px; font-size:12px;">No se encontraron funcionarios con ese criterio</div>`;
          } else {
            empResultsDiv.innerHTML = list
              .map((emp, idx) => {
                const empDoc = emp.cedula || emp.documento || '';
                const empName = emp.nombre_completo || emp.nombreCompleto || emp.persona || 'Servidor Público';
                const empCargo = emp.cargo || emp.cargoActual || emp.cargo_actual || emp.cargoBase || 'Cargo no asignado';
                const rawCod = (emp.codigo || emp.codigoActual || emp.codigo_actual || emp.codigoBase || '').toString().trim();
                const empCodigo = (rawCod && rawCod !== '—' && rawCod !== '-') ? rawCod : 'N/A';
                const rawGrado = (emp.grado || emp.gradoActual || emp.grado_actual || emp.gradoBase || '').toString().trim();
                const empGrado = (rawGrado && rawGrado !== '—' && rawGrado !== '-') ? rawGrado : 'N/A';
                const empDept = emp.dependencia || 'Sin dependencia';
                const initial = empName.trim().charAt(0).toUpperCase() || 'S';

                return `
                  <div class="servidor-autocomplete-item" data-idx="${idx}">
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
              })
              .join('');

            empResultsDiv.querySelectorAll('.servidor-autocomplete-item').forEach((itemEl) => {
              itemEl.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const idx = parseInt(itemEl.getAttribute('data-idx'), 10);
                const selectedEmp = list[idx];
                if (selectedEmp) {
                  populateServidorFields(selectedEmp, true);
                }
                empResultsDiv.style.display = 'none';
                empResultsDiv.innerHTML = '';
              });
            });
          }
          empResultsDiv.style.display = 'block';
        } catch (err) {
          console.error('Error autocomplete:', err);
        }
      }, 200);
    };

    empSearchInput?.addEventListener('input', (e) => {
      performLiveSearch(e.target.value.trim(), empSearchInput);
    });

    // Búsqueda directa al escribir cédula en "Documento de Identidad (C.C.)" si está desbloqueado
    docInputEl?.addEventListener('input', (e) => {
      if (docInputEl.readOnly) return;
      const cleanVal = e.target.value.trim().replace(/[.,\s]/g, '');
      if (cleanVal.length >= 2) {
        performLiveSearch(cleanVal, docInputEl);
      }
    });

    // Búsqueda directa al escribir nombre en "Nombres y Apellidos" si está desbloqueado
    nameInputEl?.addEventListener('input', (e) => {
      if (nameInputEl.readOnly) return;
      const val = e.target.value.trim();
      if (val.length >= 2) {
        performLiveSearch(val, nameInputEl);
      }
    });

    document.addEventListener('click', (ev) => {
      if (!empSearchInput?.contains(ev.target) && !docInputEl?.contains(ev.target) && !nameInputEl?.contains(ev.target) && !empResultsDiv?.contains(ev.target)) {
        if (empResultsDiv) empResultsDiv.style.display = 'none';
      }
    });

    document.addEventListener('click', (ev) => {
      if (!empSearchInput?.contains(ev.target) && !empResultsDiv?.contains(ev.target)) {
        if (empResultsDiv) empResultsDiv.style.display = 'none';
      }
    });

    // 5. Carga de archivo de soporte / reporte firmado
    const soporteDropzone = document.getElementById('horario-soporte-dropzone');
    const soporteFileInput = document.getElementById('horario-soporte-file');
    const soporteValInput = document.getElementById('horario-soporte-val');
    const soportePreviewWrap = document.getElementById('horario-soporte-preview-wrap');
    const soportePreviewText = document.getElementById('horario-soporte-preview-text');
    const btnRemoveSoporte = document.getElementById('btn-remove-horario-soporte');

    const handleFormSoporteFile = (file) => {
      if (!file) return;
      if (!file.type.match('image.*') && file.type !== 'application/pdf') {
        App.showToast('Por favor seleccione un archivo PDF o una imagen (JPG/PNG).', 'error');
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        App.showToast('El archivo supera los 20MB permitidos.', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => {
        if (soporteValInput) soporteValInput.value = e.target.result;
        if (soportePreviewText) soportePreviewText.textContent = `📄 ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
        if (soportePreviewWrap) soportePreviewWrap.style.display = 'block';
        App.showToast(`Archivo "${file.name}" cargado como soporte.`, 'success');
      };
      reader.readAsDataURL(file);
    };

    soporteDropzone?.addEventListener('click', () => soporteFileInput?.click());
    soporteFileInput?.addEventListener('change', (e) => {
      if (e.target.files?.length) handleFormSoporteFile(e.target.files[0]);
    });
    soporteDropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      soporteDropzone.classList.add('excel-dropzone-dragover');
    });
    soporteDropzone?.addEventListener('dragleave', () => soporteDropzone.classList.remove('excel-dropzone-dragover'));
    soporteDropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      soporteDropzone.classList.remove('excel-dropzone-dragover');
      if (e.dataTransfer.files?.length) handleFormSoporteFile(e.dataTransfer.files[0]);
    });

    btnRemoveSoporte?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (soporteValInput) soporteValInput.value = '';
      if (soporteFileInput) soporteFileInput.value = '';
      if (soportePreviewWrap) soportePreviewWrap.style.display = 'none';
      App.showToast('Documento soporte removido.', 'info');
    });

    // 6. Restricción estricta de Consecutivo Oficial al crear: no dejar disminuir del último que está
    const consecutivoInput = document.getElementById('horario-consecutivo');
    const btnConsecutivoMinus = document.getElementById('btn-consecutivo-minus');
    const btnConsecutivoPlus = document.getElementById('btn-consecutivo-plus');

    const updateConsecutivoButtons = () => {
      if (!consecutivoInput) return;
      const effectiveMin = !isEdit ? currentMinConsecutivo : 1;
      const v = parseInt(consecutivoInput.value, 10);
      if (btnConsecutivoMinus) {
        btnConsecutivoMinus.disabled = isNaN(v) || v <= effectiveMin;
      }
    };

    if (btnConsecutivoMinus && consecutivoInput) {
      btnConsecutivoMinus.addEventListener('click', (e) => {
        e.preventDefault();
        const effectiveMin = !isEdit ? currentMinConsecutivo : 1;
        let v = parseInt(consecutivoInput.value, 10);
        if (isNaN(v)) v = effectiveMin;
        if (v > effectiveMin) {
          consecutivoInput.value = v - 1;
          consecutivoInput.dispatchEvent(new Event('input', { bubbles: true }));
          consecutivoInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        updateConsecutivoButtons();
      });
    }

    if (btnConsecutivoPlus && consecutivoInput) {
      btnConsecutivoPlus.addEventListener('click', (e) => {
        e.preventDefault();
        const effectiveMin = !isEdit ? currentMinConsecutivo : 1;
        let v = parseInt(consecutivoInput.value, 10);
        if (isNaN(v)) v = effectiveMin - 1;
        consecutivoInput.value = v + 1;
        consecutivoInput.dispatchEvent(new Event('input', { bubbles: true }));
        consecutivoInput.dispatchEvent(new Event('change', { bubbles: true }));
        updateConsecutivoButtons();
      });
    }

    if (consecutivoInput && !isEdit) {
      consecutivoInput.min = currentMinConsecutivo;

      const enforceConsecutivo = () => {
        if (isEdit) return;
        const v = parseInt(consecutivoInput.value, 10);
        if (isNaN(v) || v < currentMinConsecutivo) {
          App.showToast(`El número consecutivo oficial no puede ser menor a #${currentMinConsecutivo} (último registrado: #${currentMinConsecutivo - 1}). Se restableció automáticamente.`, 'warning');
          consecutivoInput.value = currentMinConsecutivo;
        }
        consecutivoInput.style.borderColor = '';
        consecutivoInput.style.boxShadow = '';
        const lblMin = document.getElementById('lbl-min-consecutivo');
        if (lblMin) {
          lblMin.style.color = 'var(--text-muted)';
          lblMin.style.fontWeight = 'normal';
        }
        updateConsecutivoButtons();
      };

      consecutivoInput.addEventListener('keydown', (e) => {
        if (isEdit) return;
        if (e.key === 'ArrowDown') {
          const v = parseInt(consecutivoInput.value, 10);
          if (isNaN(v) || v <= currentMinConsecutivo) {
            e.preventDefault();
            consecutivoInput.value = currentMinConsecutivo;
            App.showToast(`El consecutivo oficial no puede ser menor a #${currentMinConsecutivo}.`, 'warning');
            updateConsecutivoButtons();
          }
        }
      });

      consecutivoInput.addEventListener('input', () => {
        if (isEdit) return;
        const raw = consecutivoInput.value.trim();
        if (!raw) {
          updateConsecutivoButtons();
          return;
        }
        const v = parseInt(raw, 10);
        const lblMin = document.getElementById('lbl-min-consecutivo');
        if (!isNaN(v) && v < currentMinConsecutivo) {
          consecutivoInput.style.borderColor = '#ef4444';
          consecutivoInput.style.boxShadow = '0 0 0 3px rgba(239, 68, 68, 0.25)';
          if (lblMin) {
            lblMin.style.color = '#ef4444';
            lblMin.style.fontWeight = 'bold';
          }
          if (String(raw).length >= String(currentMinConsecutivo).length) {
            App.showToast(`El número consecutivo oficial no puede ser menor a #${currentMinConsecutivo}.`, 'warning');
            consecutivoInput.value = currentMinConsecutivo;
            consecutivoInput.style.borderColor = '';
            consecutivoInput.style.boxShadow = '';
            if (lblMin) {
              lblMin.style.color = 'var(--text-muted)';
              lblMin.style.fontWeight = 'normal';
            }
          }
        } else {
          consecutivoInput.style.borderColor = '';
          consecutivoInput.style.boxShadow = '';
          if (lblMin) {
            lblMin.style.color = 'var(--text-muted)';
            lblMin.style.fontWeight = 'normal';
          }
        }
        updateConsecutivoButtons();
      });

      consecutivoInput.addEventListener('change', enforceConsecutivo);
      consecutivoInput.addEventListener('blur', enforceConsecutivo);
      updateConsecutivoButtons();
    }

    // 7. Validación reactiva para habilitar/deshabilitar botón "Crear Esquema" según campos obligatorios
    const watchInputIds = ['horario-documento', 'horario-nombre', 'dias-teletrabajo', 'subtipo-teletrabajo', 'franja-ingreso', 'horario-fecha-inicio'];
    watchInputIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', refreshHorarioSubmitButtonState);
        el.addEventListener('change', refreshHorarioSubmitButtonState);
      }
    });
    modalidadRadios.forEach((r) => r.addEventListener('change', refreshHorarioSubmitButtonState));
    refreshHorarioSubmitButtonState();
  }

  // ─── Envío del Formulario (Creación o Edición) ─────────────────────────────
  async function submitScheduleForm(existingId = null) {
    if (!Auth.canEdit('horarios')) {
      App.showToast('No tienes permisos para ' + (existingId ? 'editar' : 'crear') + ' esquemas de horarios.', 'warning');
      return;
    }
    const numero_consecutivo = document.getElementById('horario-consecutivo')?.value;
    const codigo = document.getElementById('horario-codigo')?.value?.trim();
    const grado = document.getElementById('horario-grado')?.value?.trim();
    const secretaria = document.getElementById('horario-secretaria')?.value?.trim();
    const telefono = document.getElementById('horario-telefono')?.value?.trim() || null;

    const documento = document.getElementById('horario-documento')?.value?.trim();
    const apellidos_nombres = document.getElementById('horario-nombre')?.value?.trim();
    const dependencia = document.getElementById('horario-dependencia')?.value?.trim();
    const cargo = document.getElementById('horario-cargo')?.value?.trim();
    const estado = document.getElementById('horario-estado')?.value || 'Activa';

    // 1. Validar Pestaña 1 (Servidor & Ubicación): Servidor institucional vinculado
    if (!documento || !apellidos_nombres) {
      switchFormTab('tab-hor-servidor');
      const searchWrap = document.getElementById('horario-search-wrapper');
      if (searchWrap) searchWrap.style.display = 'block';
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        App.markFieldInvalid('horario-search-emp', 'Debe buscar y seleccionar un servidor público de nómina.');
      } else {
        App.showToast('Debe buscar y seleccionar un servidor público de nómina.', 'warning');
      }
      return;
    }

    // 2. Validar Pestaña 2 (Esquema & Horario): Modalidad y parámetros específicos
    const modalidadRadio = document.querySelector('input[name="modalidad_radio"]:checked');
    if (!modalidadRadio) {
      switchFormTab('tab-hor-esquema');
      App.showToast('Debe seleccionar la situación administrativa / modalidad del servidor.', 'warning');
      return;
    }
    const modalidad = modalidadRadio.value;

    let subtipo_teletrabajo_val = null;
    let dias_teletrabajo_val = null;
    let franja_ingreso_val = null;
    let motivo_trabajo_casa_val = null;

    if (modalidad === 'Teletrabajo') {
      dias_teletrabajo_val = document.getElementById('dias-teletrabajo')?.value?.trim() || '';
      subtipo_teletrabajo_val = document.getElementById('subtipo-teletrabajo')?.value || 'Suplementario (Híbrido)';
      if (!dias_teletrabajo_val) {
        switchFormTab('tab-hor-esquema');
        if (typeof App !== 'undefined' && App.markFieldInvalid) {
          App.markFieldInvalid('dias-teletrabajo', 'Debe seleccionar los días de teletrabajo.');
        } else {
          App.showToast('Debe seleccionar los días de teletrabajo.', 'warning');
        }
        return;
      }
    } else if (modalidad === 'Horario flexible') {
      franja_ingreso_val = document.getElementById('franja-ingreso')?.value?.trim() || '';
      if (!franja_ingreso_val) {
        switchFormTab('tab-hor-esquema');
        if (typeof App !== 'undefined' && App.markFieldInvalid) {
          App.markFieldInvalid('franja-ingreso', 'Debe indicar la franja horaria concertada.');
        } else {
          App.showToast('Debe indicar la franja horaria concertada.', 'warning');
        }
        return;
      }
    } else if (modalidad === 'Trabajo en casa') {
      motivo_trabajo_casa_val = document.getElementById('motivo-trabajo-casa')?.value?.trim() || null;
    }

    // 3. Validar Pestaña 3 (Acto & Vigencia): Fecha inicio y coherencia de fechas
    const fecha_inicio = document.getElementById('horario-fecha-inicio')?.value?.trim();
    if (!fecha_inicio) {
      switchFormTab('tab-hor-acto');
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        App.markFieldInvalid('horario-fecha-inicio', 'La fecha de inicio de vigencia del esquema es obligatoria.');
      } else {
        App.showToast('La fecha de inicio de vigencia del esquema es obligatoria.', 'warning');
      }
      return;
    }

    const fecha_fin = document.getElementById('horario-fecha-fin')?.value?.trim() || null;
    const duracion_texto = document.getElementById('horario-duracion-texto')?.value?.trim() || null;
    const tipo_calculo = document.getElementById('horario-tipo-calculo')?.value || 'Hábiles';

    if (fecha_inicio && fecha_fin && new Date(fecha_fin) < new Date(fecha_inicio)) {
      switchFormTab('tab-hor-acto');
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        App.markFieldInvalid('horario-fecha-fin', 'La fecha de terminación debe ser posterior o igual a la fecha de inicio.');
      } else {
        App.showToast('La fecha de terminación no puede ser anterior a la fecha de inicio.', 'error');
      }
      return;
    }

    // Acto administrativo (opcional, no inventar datos)
    const numero_resolucion = document.getElementById('horario-resolucion')?.value?.trim() || null;
    const fecha_aprobacion = document.getElementById('horario-fecha-aprobacion')?.value || null;
    const soporte_acto = document.getElementById('horario-soporte-val')?.value?.trim() || null;
    const observaciones = document.getElementById('horario-observaciones')?.value?.trim() || '';

    // Validación de número consecutivo para nuevos registros (no dejar disminuir del último que está)
    if (!existingId) {
      const cVal = numero_consecutivo ? parseInt(numero_consecutivo, 10) : currentMinConsecutivo;
      if (!cVal || cVal < currentMinConsecutivo) {
        switchFormTab('tab-hor-acto');
        if (typeof App !== 'undefined' && App.markFieldInvalid) {
          App.markFieldInvalid('horario-consecutivo', `El número consecutivo oficial no puede ser menor a ${currentMinConsecutivo} (último registrado: ${currentMinConsecutivo - 1}).`);
        } else {
          App.showToast(`El número consecutivo oficial no puede ser menor a ${currentMinConsecutivo} (último registrado: ${currentMinConsecutivo - 1}).`, 'error');
        }
        const cInp = document.getElementById('horario-consecutivo');
        if (cInp) {
          cInp.value = currentMinConsecutivo;
        }
        return;
      }
    }

    const payload = {
      numero_consecutivo: numero_consecutivo ? parseInt(numero_consecutivo, 10) : null,
      codigo: codigo || null,
      grado: grado || null,
      secretaria: secretaria || null,
      telefono: telefono || null,
      documento,
      apellidos_nombres,
      dependencia: dependencia || null,
      cargo: cargo || null,
      estado,
      modalidad,
      fecha_inicio,
      fecha_fin,
      duracion_texto,
      tipo_calculo,
      numero_resolucion,
      fecha_aprobacion,
      aprobado_por: null,
      soporte_acto,
      observaciones,
      subtipo_teletrabajo: subtipo_teletrabajo_val,
      dias_teletrabajo: dias_teletrabajo_val,
      franja_ingreso: franja_ingreso_val,
      motivo_trabajo_casa: motivo_trabajo_casa_val,
    };

    try {
      if (existingId) {
        await API.updateHorario(existingId, payload);
        App.showToast('Esquema de horario actualizado correctamente.', 'success');
      } else {
        await API.createHorario(payload);
        App.showToast('Esquema de horario registrado exitosamente.', 'success');
      }

      document.querySelector('.modal-header-consecutivo')?.remove();
      document.querySelector('.modal-box')?.classList.remove('modal-schedule');
      if (typeof App !== 'undefined' && App.markFormClean) App.markFormClean();
      App.closeModal(true);
      await loadData();
      await loadStats();
    } catch (err) {
      const msg = err.message || '';
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        if (msg.includes('fecha_inicio')) {
          App.markFieldInvalid('horario-fecha-inicio', 'La fecha de inicio de vigencia es obligatoria.');
          return;
        }
        if (msg.includes('consecutivo')) {
          App.markFieldInvalid('horario-consecutivo', 'El número consecutivo ya existe o no es válido.');
          return;
        }
      }
      App.showToast(msg, 'error');
    }
  }

  // ─── Modal de Vista Detallada & Trazabilidad (Historial) ───────────────────
  function renderDetailModalSkeleton() {
    return `
      <div class="skeleton-detail-wrapper" role="progressbar" aria-busy="true" aria-label="Cargando detalle del horario...">
        <div class="skeleton-detail-header">
          <div class="skeleton skeleton-avatar skeleton-avatar--lg"></div>
          <div class="skeleton-text-group" style="flex:1;">
            <div class="skeleton skeleton-line skeleton-line--title" style="width: 55%; height: 20px;"></div>
            <div class="skeleton skeleton-line" style="width: 40%; height: 13px;"></div>
            <div class="skeleton skeleton-line" style="width: 30%; height: 12px;"></div>
          </div>
          <div style="display:flex; gap:8px;">
            <div class="skeleton skeleton-badge" style="width: 95px; height: 24px;"></div>
            <div class="skeleton skeleton-badge" style="width: 75px; height: 24px;"></div>
          </div>
        </div>

        <div class="skeleton-detail-section">
          <div class="skeleton skeleton-line skeleton-line--title" style="width: 35%; height: 16px;"></div>
          <div class="skeleton-detail-grid">
            <div class="skeleton-detail-item">
              <div class="skeleton skeleton-line" style="width: 60%; height: 11px;"></div>
              <div class="skeleton skeleton-line" style="width: 85%; height: 15px;"></div>
            </div>
            <div class="skeleton-detail-item">
              <div class="skeleton skeleton-line" style="width: 50%; height: 11px;"></div>
              <div class="skeleton skeleton-line" style="width: 70%; height: 15px;"></div>
            </div>
            <div class="skeleton-detail-item">
              <div class="skeleton skeleton-line" style="width: 65%; height: 11px;"></div>
              <div class="skeleton skeleton-line" style="width: 80%; height: 15px;"></div>
            </div>
          </div>
        </div>

        <div class="skeleton-detail-section">
          <div class="skeleton skeleton-line skeleton-line--title" style="width: 30%; height: 16px;"></div>
          <div class="skeleton-detail-grid">
            <div class="skeleton-detail-item">
              <div class="skeleton skeleton-line" style="width: 55%; height: 11px;"></div>
              <div class="skeleton skeleton-line" style="width: 75%; height: 15px;"></div>
            </div>
            <div class="skeleton-detail-item">
              <div class="skeleton skeleton-line" style="width: 60%; height: 11px;"></div>
              <div class="skeleton skeleton-line" style="width: 80%; height: 15px;"></div>
            </div>
            <div class="skeleton-detail-item">
              <div class="skeleton skeleton-line" style="width: 50%; height: 11px;"></div>
              <div class="skeleton skeleton-line" style="width: 65%; height: 15px;"></div>
            </div>
          </div>
        </div>

        <div class="skeleton-detail-section">
          <div class="skeleton skeleton-line skeleton-line--title" style="width: 40%; height: 16px;"></div>
          <div class="skeleton-timeline-item">
            <div class="skeleton skeleton-avatar skeleton-avatar--sm"></div>
            <div class="skeleton-text-group" style="flex:1;">
              <div class="skeleton skeleton-line" style="width: 45%; height: 13px;"></div>
              <div class="skeleton skeleton-line" style="width: 70%; height: 12px;"></div>
            </div>
          </div>
          <div class="skeleton-timeline-item">
            <div class="skeleton skeleton-avatar skeleton-avatar--sm"></div>
            <div class="skeleton-text-group" style="flex:1;">
              <div class="skeleton skeleton-line" style="width: 40%; height: 13px;"></div>
              <div class="skeleton skeleton-line" style="width: 60%; height: 12px;"></div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async function openDetailModal(id) {
    App.openModal('Ficha Integral del Esquema de Horario', renderDetailModalSkeleton(), [
      { text: 'Cerrar', cls: 'btn-secondary', action: () => App.closeModal() },
    ], 'modal-ficha modal-lg');

    const box = document.querySelector('.modal-box');
    if (box) {
      box.classList.add('modal-ficha', 'modal-lg');
      box.style.maxWidth = '900px';
      box.style.width = '92vw';
    }

    try {
      const res = await API.getHorarioById(id);
      const h = res.horario;
      if (!h) {
        App.showToast('No se encontró el esquema solicitado.', 'error');
        App.closeModal();
        return;
      }

      const cleanNombre = (h.apellidos_nombres || '').trim();
      const nameParts = cleanNombre.split(/\s+/).filter(Boolean);
      let cleanApellidos = '';
      let cleanNombres = '';
      if (nameParts.length >= 2) {
        cleanApellidos = nameParts.slice(0, 2).join(' ');
        cleanNombres = nameParts.slice(2).join(' ') || nameParts[1];
      } else {
        cleanNombres = cleanNombre;
      }
      const initials = nameParts.length >= 2
        ? (nameParts[0][0] + nameParts[1][0]).toUpperCase()
        : (cleanNombre.slice(0, 2).toUpperCase() || 'SP');
      const isActivo = !h.estado || h.estado.toLowerCase().includes('activ');
      const formattedCc = formatCedulaDots(h.documento);
      const consecutivo = h.numero_consecutivo != null ? h.numero_consecutivo : h.id_horario;
      const modalidadStr = (h.modalidad || 'Teletrabajo').trim();
      const isTeletrabajo = modalidadStr.toLowerCase().includes('teletrabajo');
      const isFlexible = modalidadStr.toLowerCase().includes('flexible');
      const isCasa = modalidadStr.toLowerCase().includes('casa');

      let thumbnailHtml = '';
      if (h.soporte_acto) {
        if (h.soporte_acto.startsWith('data:image/')) {
          thumbnailHtml = `
            <div style="flex-shrink:0; cursor:pointer; position:relative;" onclick="HorariosModule.viewSoporte(${h.id_horario})" title="Clic para ampliar documento oficial">
              <img src="${h.soporte_acto}" alt="Miniatura Resolución" class="ficha-soporte-thumb" style="width:78px; height:94px; object-fit:cover; border-radius:8px; border:2px solid rgba(22, 163, 74, 0.4); box-shadow:0 6px 18px rgba(0,0,0,0.25); transition:transform 0.2s, box-shadow 0.2s;" onmouseover="this.style.transform='scale(1.05)'; this.style.boxShadow='0 8px 24px rgba(22,163,74,0.35)';" onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 6px 18px rgba(0,0,0,0.25)';" />
              <span style="position:absolute; bottom:4px; right:4px; background:#16a34a; color:#fff; font-size:9px; font-weight:800; padding:1px 5px; border-radius:4px; box-shadow:0 2px 5px rgba(0,0,0,0.3);">IMG</span>
            </div>
          `;
        } else if (h.soporte_acto.startsWith('data:application/pdf')) {
          thumbnailHtml = `
            <div class="ficha-soporte-thumb" style="width:78px; height:94px; border-radius:8px; background:linear-gradient(135deg, rgba(239, 68, 68, 0.15) 0%, rgba(185, 28, 28, 0.25) 100%); border:2px solid rgba(239, 68, 68, 0.4); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px; flex-shrink:0; cursor:pointer; box-shadow:0 6px 18px rgba(0,0,0,0.25); transition:transform 0.2s, box-shadow 0.2s;" onclick="HorariosModule.viewSoporte(${h.id_horario})" title="Clic para ver documento PDF" onmouseover="this.style.transform='scale(1.05)'; this.style.boxShadow='0 8px 24px rgba(239,68,68,0.35)';" onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 6px 18px rgba(0,0,0,0.25)';">
              <svg viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.2" style="width:30px;height:30px;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
              <span style="font-size:10px; font-weight:800; color:#ef4444; letter-spacing:0.8px; background:rgba(239,68,68,0.12); padding:2px 6px; border-radius:4px;">PDF</span>
            </div>
          `;
        } else {
          thumbnailHtml = `
            <div class="ficha-soporte-thumb" style="width:78px; height:94px; border-radius:8px; background:linear-gradient(135deg, rgba(22, 163, 74, 0.15) 0%, rgba(6, 95, 70, 0.25) 100%); border:2px solid rgba(22, 163, 74, 0.4); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px; flex-shrink:0; cursor:pointer; box-shadow:0 6px 18px rgba(0,0,0,0.25); transition:transform 0.2s, box-shadow 0.2s;" onclick="HorariosModule.viewSoporte(${h.id_horario})" title="Clic para ver documento" onmouseover="this.style.transform='scale(1.05)'; this.style.boxShadow='0 8px 24px rgba(22,163,74,0.35)';" onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 6px 18px rgba(0,0,0,0.25)';">
              <span style="font-size:28px;">📄</span>
              <span style="font-size:10px; font-weight:800; color:#16a34a; letter-spacing:0.8px; background:rgba(22,163,74,0.12); padding:2px 6px; border-radius:4px;">DOC</span>
            </div>
          `;
        }
      }

      const bodyHtml = `
        <div class="ficha-wrapper">
          <!-- ─── Hero Profile Header ─── -->
          <div class="ficha-hero">
            <div class="ficha-hero-inner">
              <div class="ficha-avatar-box">
                <div class="ficha-avatar">${escHtml(initials)}</div>
                <div class="ficha-avatar-badge ${isActivo ? '' : 'inactivo'}" title="${isActivo ? 'Esquema Activo' : 'Esquema ' + escHtml(h.estado)}"></div>
              </div>
              <div class="ficha-hero-info">
                <h3 class="ficha-hero-name">${escHtml(cleanNombre)}</h3>
                <div class="ficha-hero-sub">
                  <span>Apellidos: <strong>${escHtml(cleanApellidos || cleanNombre)}</strong></span>
                  <span>•</span>
                  <span>Nombres: <strong>${escHtml(cleanNombres || cleanNombre)}</strong></span>
                </div>
                <div class="ficha-hero-pills">
                  <div class="ficha-hero-pill">
                    <span>🪪 C.C. <strong>${escHtml(formattedCc)}</strong></span>
                    ${h.documento ? `
                      <button class="ficha-copy-btn" id="btn-copy-ficha-cc" onclick="HorariosModule.copyFichaText('${escHtml(h.documento)}', 'btn-copy-ficha-cc')" title="Copiar cédula">
                        <svg style="width:11px;height:11px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                        Copiar
                      </button>
                    ` : ''}
                  </div>
                  <span class="ficha-hero-pill ${isActivo ? 'pill--emerald' : ''}">
                    ${isActivo ? '🟢 Activo' : '⚪ ' + escHtml(h.estado)}
                  </span>
                  <span class="ficha-hero-pill">
                    💼 ${escHtml(h.cargo || 'Funcionario')}
                  </span>
                  <span class="ficha-hero-pill">
                    🏢 ${escHtml(h.dependencia || 'Gobernación de Boyacá')}
                  </span>
                  ${h.telefono ? `
                    <span class="ficha-hero-pill font-mono">
                      📞 <strong>${escHtml(h.telefono)}</strong>
                    </span>
                  ` : ''}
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
            <button class="ficha-tab-btn active" data-tab="ficha-esquema" onclick="HorariosModule.switchFichaTab('ficha-esquema')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
              Esquema & Horario
            </button>
            <button class="ficha-tab-btn" data-tab="ficha-acto" onclick="HorariosModule.switchFichaTab('ficha-acto')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
              Acto Administrativo & Vigencia
            </button>
            <button class="ficha-tab-btn" data-tab="ficha-servidor" onclick="HorariosModule.switchFichaTab('ficha-servidor')">
              <svg style="width:15px;height:15px;flex-shrink:0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              Servidor & Ubicación
            </button>
          </div>

          <!-- ─── Tab 1: Esquema & Horario ─── -->
          <div class="ficha-tab-pane active" id="ficha-esquema">
            <div class="ficha-grid">
              <div class="ficha-card ficha-card--gold">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">💼</div>
                  <span class="ficha-card-label">Modalidad / Situación Administrativa</span>
                </div>
                <div class="ficha-card-val ficha-val-modalidad" style="font-size:1.15rem; color:#f97316; font-weight:800;">
                  ${escHtml(modalidadStr)}
                </div>
                <div class="ficha-card-sub">Modalidad laboral autorizada institucionalmente</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">🗓️</div>
                  <span class="ficha-card-label">Horario Asignado / Días de Alternancia</span>
                </div>
                <div class="ficha-card-val" style="font-weight:700;">
                  ${escHtml(h.dias_teletrabajo || h.franja_ingreso || 'Jornada Ordinaria')}
                </div>
                <div class="ficha-card-sub">Días autorizados o franja horaria aplicable</div>
              </div>

              <!-- Stat Destacado: Duración y Cómputo -->
              <div class="ficha-card ficha-card--featured ficha-grid--full">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">⏳</div>
                  <span class="ficha-card-label" style="color:var(--color-navy);">Duración Autorizada y Tipo de Cómputo</span>
                </div>
                <div class="ficha-card-val ficha-val-duracion-computo" style="font-size:1.25rem; font-weight:800; color:#38bdf8;">
                  ${escHtml(h.duracion_texto || (h.duracion_dias ? `${h.duracion_dias} días autorizados` : 'Vigencia Indefinida'))}
                </div>
                <div class="ficha-card-sub" style="color:var(--color-info);">
                  Cómputo en días <strong>${escHtml(h.tipo_calculo || 'Hábiles')}</strong> según marco regulatorio de la Gobernación de Boyacá
                </div>
              </div>

              ${isTeletrabajo ? `
                <div class="ficha-card">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">🏠</div>
                    <span class="ficha-card-label">Subtipo de Teletrabajo</span>
                  </div>
                  <div class="ficha-card-val font-bold">
                    ${escHtml(h.subtipo_teletrabajo || 'Suplementario')}
                  </div>
                  <div class="ficha-card-sub">Alternancia en casa y sede física</div>
                </div>

                <div class="ficha-card">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">🏢</div>
                    <span class="ficha-card-label">Días Presenciales / En Casa</span>
                  </div>
                  <div class="ficha-card-val">
                    Casa: <strong>${escHtml(h.dias_teletrabajo || '2')}</strong> &bull; Presencial: <strong>${escHtml(h.dias_presencial || '3')}</strong>
                  </div>
                  <div class="ficha-card-sub">Distribución semanal de jornada</div>
                </div>

                <div class="ficha-card">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">🛡️</div>
                    <span class="ficha-card-label">Reporte y Cobertura Positiva ARL</span>
                  </div>
                  <div class="ficha-card-val">
                    ${h.notificacion_arl
            ? '<span class="badge badge--success" style="font-size:12px; font-weight:700;">✓ Notificado formalmente a ARL</span>'
            : '<span class="badge badge--revision" style="font-size:12px; font-weight:700;">⏳ Trámite ante ARL pendiente</span>'
          }
                  </div>
                  <div class="ficha-card-sub">
                    ${h.fecha_reporte_arl ? `Radicado formal: ${formatDate(h.fecha_reporte_arl)}` : 'Cobertura de riesgos laborales en domicilio'}
                  </div>
                </div>

                <div class="ficha-card">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">📍</div>
                    <span class="ficha-card-label">Domicilio Laboral Autorizado</span>
                  </div>
                  <div class="ficha-card-val" style="font-size:0.95rem;">
                    ${escHtml(h.domicilio_laboral || 'Tunja, Boyacá')}
                  </div>
                  <div class="ficha-card-sub">Puesto de trabajo en casa registrado para ARL</div>
                </div>
              ` : ''}

              ${isFlexible ? `
                <div class="ficha-card">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">⏰</div>
                    <span class="ficha-card-label">Franja Horaria de Entrada</span>
                  </div>
                  <div class="ficha-card-val font-mono" style="font-size:1.1rem; color:var(--color-primary);">
                    ${escHtml(h.franja_ingreso || '07:00 AM - 08:30 AM')}
                  </div>
                  <div class="ficha-card-sub">Ingreso escalonado acordado</div>
                </div>

                <div class="ficha-card">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">⏱️</div>
                    <span class="ficha-card-label">Franja Horaria de Salida</span>
                  </div>
                  <div class="ficha-card-val font-mono" style="font-size:1.1rem;">
                    ${escHtml(h.franja_salida || '04:30 PM - 06:00 PM')}
                  </div>
                  <div class="ficha-card-sub">Cumplimiento de 8 horas laborales diarias</div>
                </div>

                <div class="ficha-card ficha-grid--full">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">📌</div>
                    <span class="ficha-card-label">Criterio o Justificación de Flexibilidad</span>
                  </div>
                  <div class="ficha-card-val" style="font-size:0.95rem; font-weight:500;">
                    ${escHtml(h.justificacion_flex || h.observaciones || 'Cuidado de hijos / familiares o estudios')}
                  </div>
                  <div class="ficha-card-sub">Concertación laboral bajo lineamientos institucionales</div>
                </div>
              ` : ''}

              ${isCasa ? `
                <div class="ficha-card ficha-grid--full">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">📑</div>
                    <span class="ficha-card-label">Motivo Excepcional (Ley 2088 de 2021)</span>
                  </div>
                  <div class="ficha-card-val" style="font-size:0.95rem;">
                    ${escHtml(h.motivo_trabajo_casa || 'Situación ocasional, excepcional o especial debidamente sustentada')}
                  </div>
                  <div class="ficha-card-sub">Habilitación temporal de trabajo en casa</div>
                </div>

                <div class="ficha-card">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">📍</div>
                    <span class="ficha-card-label">Lugar de Prestación del Servicio</span>
                  </div>
                  <div class="ficha-card-val">
                    ${escHtml(h.direccion_trabajo_casa || 'Domicilio habitual del servidor')}
                  </div>
                  <div class="ficha-card-sub">Ubicación reportada</div>
                </div>

                <div class="ficha-card">
                  <div class="ficha-card-top">
                    <div class="ficha-card-icon">💻</div>
                    <span class="ficha-card-label">Herramientas y Conectividad TIC</span>
                  </div>
                  <div class="ficha-card-val">
                    ${escHtml(h.herramientas_tic || 'Equipos y TIC suministrados / propios')}
                  </div>
                  <div class="ficha-card-sub">Condiciones tecnológicas para desempeño</div>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- ─── Tab 2: Acto Administrativo & Vigencia ─── -->
          <div class="ficha-tab-pane" id="ficha-acto">
            <div class="ficha-grid">
              <div class="ficha-card ficha-grid--full ficha-card--gold">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">📜</div>
                  <span class="ficha-card-label">Acto Administrativo / Resolución</span>
                </div>
                <div class="ficha-card-val font-mono" style="font-size:1.25rem; font-weight:800; color:var(--text-primary);">
                  ${escHtml(h.numero_resolucion || 'Sin Resolución Registrada')}
                </div>
                <div class="ficha-card-sub">Acto administrativo oficial que formaliza la situación laboral</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">✍️</div>
                  <span class="ficha-card-label">Autorización / Trámite</span>
                </div>
                <div class="ficha-card-val" style="font-weight:700;">
                  ${escHtml(h.aprobado_por || 'Dirección de Gestión de Talento Humano')}
                </div>
                <div class="ficha-card-sub">Trámite Institucional Oficial</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">📅</div>
                  <span class="ficha-card-label">Fecha de Expedición / Aprobación</span>
                </div>
                <div class="ficha-card-val font-mono">
                  ${formatDate(h.fecha_aprobacion || h.fecha_resolucion)}
                </div>
                <div class="ficha-card-sub">Firma del acto administrativo</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">📨</div>
                  <span class="ficha-card-label">Fecha de Notificación al Servidor</span>
                </div>
                <div class="ficha-card-val font-mono">
                  ${formatDate(h.fecha_notificacion)}
                </div>
                <div class="ficha-card-sub">Comunicación oficial al funcionario</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">🟢</div>
                  <span class="ficha-card-label">Fecha Inicio de Vigencia</span>
                </div>
                <div class="ficha-card-val font-mono ficha-val-fecha-vigencia" style="font-weight:700; font-size:1.05rem;">
                  ${formatDate(h.fecha_inicio)}
                </div>
                <div class="ficha-card-sub">Comienzo de efectos de la situación</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">🔴</div>
                  <span class="ficha-card-label">Fecha Final de Vigencia</span>
                </div>
                <div class="ficha-card-val font-mono ficha-val-fecha-vigencia" style="font-weight:700; font-size:1.05rem;">
                  ${h.fecha_fin ? formatDate(h.fecha_fin) : '<span style="color:var(--text-muted);">Indefinida / Sin fecha fin</span>'}
                </div>
                <div class="ficha-card-sub">${h.fecha_fin ? 'Culminación del período autorizado' : 'Vigencia continuada'}</div>
              </div>

              <!-- Soporte Documental Digitalizado Institucional -->
              <div class="ficha-card ficha-grid--full ficha-card--featured" style="padding:18px 20px; border-left:4px solid var(--color-gold, #d97706); background:linear-gradient(135deg, rgba(217, 119, 6, 0.04) 0%, rgba(22, 163, 74, 0.04) 100%);">
                <div class="ficha-card-top" style="margin-bottom:12px;">
                  <div style="display:flex; align-items:center; gap:8px;">
                    <div class="ficha-card-icon" style="font-size:18px;">📎</div>
                    <span class="ficha-card-label" style="color:var(--color-navy); font-weight:700; font-size:13.5px; letter-spacing:0.3px;">Acto Administrativo / Soporte Documental Digitalizado</span>
                  </div>
                  ${h.soporte_acto ? `
                    <span style="font-size:11px; font-weight:700; color:#16a34a; background:rgba(22, 163, 74, 0.12); padding:3px 8px; border-radius:12px; display:inline-flex; align-items:center; gap:4px;">
                      <span style="width:6px; height:6px; border-radius:50%; background:#16a34a;"></span>
                      Documento Oficial Verificado
                    </span>
                  ` : `
                    <span style="font-size:11px; font-weight:600; color:var(--text-muted); background:rgba(0,0,0,0.05); padding:3px 8px; border-radius:12px;">
                      Sin Documento Adjunto
                    </span>
                  `}
                </div>
                <div style="margin-top:6px;">
                  ${h.soporte_acto ? `
                    <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:16px;">
                      <div style="display:flex; align-items:center; gap:16px; flex:1; min-width:280px;">
                        ${thumbnailHtml}
                        <div style="display:flex; flex-direction:column; gap:4px;">
                          <span class="ficha-soporte-titulo" style="font-weight:700; display:inline-flex; align-items:center; gap:6px; font-size:13.5px; color:var(--text-primary);">
                            <svg viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="2.5" style="width:16px;height:16px;"><polyline points="20 6 9 17 4 12"/></svg>
                            Hoja de Resolución Firmada Adjunta al Esquema
                          </span>
                          <span style="font-size:11.5px; color:var(--text-secondary); line-height:1.4;">
                            Documento oficial en custodia digital para validación de la Dirección de Talento Humano.
                          </span>
                        </div>
                      </div>
                      <div style="display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-secondary btn-sm" onclick="HorariosModule.viewSoporte(${h.id_horario})" style="display:inline-flex; align-items:center; gap:6px; font-weight:700;">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px;" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                          Ver Documento
                        </button>
                        <button type="button" class="btn btn-gold btn-sm" onclick="HorariosModule.downloadSoporte(${h.id_horario})" style="display:inline-flex; align-items:center; gap:6px; font-weight:700;">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px;" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                          Descargar Soporte
                        </button>
                        <button type="button" class="btn btn-outline btn-sm" onclick="HorariosModule.openUploadSoporteModal(${h.id_horario})" style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px;" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                          Reemplazar
                        </button>
                      </div>
                    </div>
                  ` : `
                    <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; background:rgba(0,0,0,0.02); padding:12px 14px; border-radius:8px;">
                      <span style="color:var(--text-muted); font-size:13px;">No cuenta con soporte digitalizado adjunto actualmente.</span>
                      <button type="button" class="btn btn-gold btn-sm" onclick="HorariosModule.openUploadSoporteModal(${h.id_horario})" style="font-weight:700; display:inline-flex; align-items:center; gap:6px;">
                        📎 Adjuntar Resolución Firmada
                      </button>
                    </div>
                  `}
                </div>
              </div>
            </div>
          </div>

          <!-- ─── Tab 3: Servidor & Ubicación ─── -->
          <div class="ficha-tab-pane" id="ficha-servidor">
            <div class="ficha-grid">
              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">🪪</div>
                  <span class="ficha-card-label">Cédula de Ciudadanía</span>
                </div>
                <div class="ficha-card-val font-mono ficha-val-cedula" style="font-size:1.15rem; font-weight:800;">
                  C.C. ${escHtml(formattedCc)}
                </div>
                <div class="ficha-card-sub">Identificación institucional del servidor</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">🔢</div>
                  <span class="ficha-card-label">Número Consecutivo</span>
                </div>
                <div class="ficha-card-val font-mono" style="font-size:1.1rem; font-weight:800;">
                  # ${consecutivo}
                </div>
                <div class="ficha-card-sub">Consecutivo en la relación administrativa</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">💼</div>
                  <span class="ficha-card-label">Denominación del Cargo</span>
                </div>
                <div class="ficha-card-val ficha-val-cargo-denominacion" style="color:#f97316; font-weight:800;">
                  ${escHtml(h.cargo || 'No registrado')}
                </div>
                <div class="ficha-card-sub">Cargo que desempeña en la entidad</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">🏷️</div>
                  <span class="ficha-card-label">Código y Grado</span>
                </div>
                <div class="ficha-card-val font-mono">
                  Cód. <strong>${escHtml(h.codigo || 'N/A')}</strong> &bull; Grado <strong>${escHtml(h.grado || 'N/A')}</strong>
                </div>
                <div class="ficha-card-sub">Escala y nivel jerárquico</div>
              </div>

              <div class="ficha-card ficha-grid--full ficha-card--gold">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">🏢</div>
                  <span class="ficha-card-label">Dependencia Institucional</span>
                </div>
                <div class="ficha-card-val" style="font-size:1.1rem; color:var(--text-primary); font-weight:700;">
                  ${escHtml(h.dependencia || 'No registrada')}
                </div>
                <div class="ficha-card-sub">Área orgánica asignada en la Gobernación de Boyacá</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">🏛️</div>
                  <span class="ficha-card-label">Secretaría</span>
                </div>
                <div class="ficha-card-val" style="font-weight:700;">
                  ${escHtml(h.secretaria || h.dependencia || 'Gobernación de Boyacá')}
                </div>
                <div class="ficha-card-sub">Sector administrativo</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">📞</div>
                  <span class="ficha-card-label">Teléfono de Contacto</span>
                </div>
                <div class="ficha-card-val font-mono" style="font-size:1.1rem; font-weight:700;">
                  ${escHtml(h.telefono || 'Sin teléfono registrado')}
                </div>
                <div class="ficha-card-sub">Línea directa o celular del servidor</div>
              </div>

              <div class="ficha-card">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">📌</div>
                  <span class="ficha-card-label">Estado del Esquema</span>
                </div>
                <div class="ficha-card-val">
                  ${estadoBadge(h.estado)}
                </div>
                <div class="ficha-card-sub">Condición operativa en el sistema</div>
              </div>

              <div class="ficha-card ficha-grid--full">
                <div class="ficha-card-top">
                  <div class="ficha-card-icon">📝</div>
                  <span class="ficha-card-label">Observaciones Administrativas</span>
                </div>
                <div class="ficha-card-val" style="font-weight:500; font-size:0.92rem; color:var(--text-secondary);">
                  ${escHtml(h.observaciones || 'Sin observaciones registradas a la fecha')}
                </div>
                <div class="ficha-card-sub">Notas de registro o trazabilidad interna</div>
              </div>
            </div>
          </div>
        </div>
      `;

      const actions = [
        { text: 'Cerrar', cls: 'btn-secondary', action: () => App.closeModal() },
      ];
      if (Auth.canEdit('horarios')) {
        actions.push({
          text: 'Editar Horario',
          cls: 'btn-gold',
          action: () => openEdit(h.id_horario)
        });
      }

      App.openModal('Ficha Integral del Esquema de Horario', bodyHtml, actions, 'modal-ficha modal-lg');
      const box2 = document.querySelector('.modal-box');
      if (box2) {
        box2.classList.add('modal-ficha', 'modal-lg');
        box2.style.maxWidth = '900px';
        box2.style.width = '92vw';
      }
      const modalBody = document.getElementById('modal-body');
      if (modalBody) {
        modalBody.scrollTop = 0;
      }
    } catch (err) {
      App.showToast('Error cargando detalle: ' + err.message, 'error');
    }
  }

  // ─── Modal de Cambio Rápido de Estado (1 Clic) ──────────────────────────────
  const STATUS_CONFIG = [
    {
      id: 'activa',
      name: 'Activa',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>',
      desc: 'Esquema vigente y activo formalmente con acto administrativo',
      cls: 'status-card-opt--aprobada',
    },
    {
      id: 'caducada',
      name: 'Caducada',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
      desc: 'Vigencia culminada. Retorna automáticamente a jornada presencial ordinaria',
      cls: 'status-card-opt--finalizada',
    },
    {
      id: 'revision',
      name: 'En revisión',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
      desc: 'En verificación técnica de requisitos, ARL o concertación',
      cls: 'status-card-opt--revision',
    },
    {
      id: 'pendiente',
      name: 'Pendiente',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
      desc: 'Registrado en espera de acto administrativo formal',
      cls: 'status-card-opt--pendiente',
    },
    {
      id: 'rechazada',
      name: 'Rechazada',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
      desc: 'Solicitud no viable administrativamente o desistida',
      cls: 'status-card-opt--rechazada',
    },
  ];

  function openStatusPicker(id) {
    if (!Auth.canEdit('horarios')) {
      App.showToast('No tienes permisos de edición para cambiar estados.', 'warning');
      return;
    }
    const r = state.data.find((x) => String(x.id_horario) === String(id));
    if (!r) return;

    const cardsHtml = STATUS_CONFIG.map((opt) => {
      const isCurrent = r.estado === opt.name;
      return `
        <button type="button" class="status-card-opt ${opt.cls} ${isCurrent ? 'is-current' : ''}" onclick="HorariosModule.selectQuickStatus(${r.id_horario}, '${opt.name}')" title="Marcar como ${opt.name}">
          <div class="status-opt-icon">${opt.icon}</div>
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
          <div class="status-picker-rad">${escHtml(r.numero_resolucion || 'RES-HORARIO')}</div>
          <div class="status-picker-person">${escHtml(r.apellidos_nombres)}</div>
          <div class="status-picker-tags">
            <span class="status-picker-tag">🏢 ${escHtml(r.modalidad)}</span>
            <span class="status-picker-tag">📅 ${formatDate(r.fecha_inicio)} → ${r.fecha_fin ? formatDate(r.fecha_fin) : 'Indefinida'}</span>
            <span class="status-picker-tag">⏱️ ${escHtml(r.duracion_texto || `${r.duracion_dias} días`)}</span>
            <span class="status-picker-tag">Estado actual: <strong class="badge ${badgeClass(r.estado)}" style="margin-left:4px">${r.estado}</strong></span>
          </div>
        </div>

        <div class="status-picker-section-label">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          <span>Selecciona el nuevo estado para este esquema laboral:</span>
        </div>

        <div class="status-cards-grid">
          ${cardsHtml}
        </div>

        <div class="form-group floating-group" style="margin-top:var(--space-2);">
          <input id="quick-status-obs" class="form-input form-input--no-icon" placeholder=" " />
          <label class="form-label" for="quick-status-obs">Observación / Justificación del Cambio (Opcional)</label>
        </div>
      </div>`;

    App.openModal('Gestión Rápida de Estado', bodyHtml, [
      { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
    ]);
    if (typeof App !== 'undefined' && App.initFormUX) {
      App.initFormUX(document.getElementById('modal-body'));
    }
  }

  async function selectQuickStatus(id, newStatus) {
    if (!Auth.canEdit('horarios')) {
      App.showToast('No tienes permisos de edición para cambiar estados.', 'warning');
      return;
    }
    const obsInput = document.getElementById('quick-status-obs');
    const nota = obsInput ? obsInput.value.trim() : '';
    try {
      await API.updateHorarioStatus(id, newStatus, nota || `Cambio de estado a ${newStatus}`);
      App.closeModal();
      App.showToast(`Estado cambiado a "${newStatus}" exitosamente.`, 'success');
      await loadData();
      loadStats();
    } catch (err) {
      const msg = err.message || '';
      if (typeof App !== 'undefined' && App.markFieldInvalid) {
        if (msg.includes('fecha_inicio')) {
          App.markFieldInvalid('horario-fecha-inicio', 'La fecha de inicio de vigencia es obligatoria.');
          return;
        }
        if (msg.includes('consecutivo')) {
          App.markFieldInvalid('horario-consecutivo', 'El número consecutivo ya existe o no es válido.');
          return;
        }
      }
      App.showToast(msg, 'error');
    }
  }

  // ─── Funciones Públicas de Gestión y Filtros ───────────────────────────────
  async function openCreate() {
    if (!Auth.canEdit('horarios')) {
      App.showToast('No tienes permisos para crear esquemas de horarios.', 'warning');
      return;
    }
    try {
      const res = await API.getNextHorarioConsecutivo();
      if (res && res.nextConsecutivo != null) {
        const apiNext = parseInt(res.nextConsecutivo, 10);
        if (!isNaN(apiNext) && apiNext > 0) {
          currentMinConsecutivo = apiNext;
        }
      }
    } catch (_) { }
    openScheduleModal();
  }

  function openEdit(id) {
    if (!Auth.canEdit('horarios')) {
      App.showToast('No tienes permisos para editar horarios.', 'warning');
      return;
    }
    const item = state.data.find((d) => String(d.id_horario) === String(id));
    if (item) {
      openScheduleModal(item);
    } else {
      App.showToast('Esquema no encontrado.', 'error');
    }
  }

  function openView(id) {
    openDetailModal(id);
  }

  function downloadSoporte(id) {
    const item = state.data.find((x) => String(x.id_horario) === String(id));
    if (!item || !item.soporte_acto) {
      App.showToast('Este esquema no cuenta con documento de soporte adjunto.', 'info');
      return;
    }
    const soporte = item.soporte_acto;
    let fileName = `soporte_horario_${item.documento || item.id_horario}`;
    if (item.numero_resolucion) {
      fileName += `_res_${String(item.numero_resolucion).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    }

    if (soporte.startsWith('data:')) {
      let ext = '.bin';
      if (soporte.startsWith('data:application/pdf')) ext = '.pdf';
      else if (soporte.startsWith('data:image/png')) ext = '.png';
      else if (soporte.startsWith('data:image/jpeg') || soporte.startsWith('data:image/jpg')) ext = '.jpg';
      else if (soporte.startsWith('data:image/webp')) ext = '.webp';

      const link = document.createElement('a');
      link.href = soporte;
      link.download = fileName + ext;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      App.showToast('Descarga de soporte documental iniciada.', 'success');
    } else {
      window.open(soporte, '_blank');
      App.showToast('Abriendo enlace de documento oficial...', 'info');
    }
  }

  function viewSoporte(id) {
    const item = state.data.find((x) => String(x.id_horario) === String(id));
    if (!item || !item.soporte_acto) {
      App.showToast('Este esquema no cuenta con acto administrativo digital adjunto.', 'info');
      return;
    }
    const soporte = item.soporte_acto;
    const resTitle = item.numero_resolucion ? `Resolución ${item.numero_resolucion}` : 'Acto Administrativo S/N';
    const isPdf = soporte.startsWith('data:application/pdf');
    const isImg = soporte.startsWith('data:image/');

    const headerHtml = `
      <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; padding:12px 16px; background:linear-gradient(135deg, rgba(22,163,74,0.08) 0%, rgba(217,119,6,0.08) 100%); border:1px solid rgba(22,163,74,0.25); border-radius:var(--radius-md); margin-bottom:14px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <div style="width:40px; height:40px; border-radius:8px; background:linear-gradient(135deg, #16a34a 0%, #065f46 100%); display:flex; align-items:center; justify-content:center; color:#fff; font-size:18px; box-shadow:0 3px 8px rgba(22,163,74,0.3);">
            ${isPdf ? '📄' : isImg ? '🖼️' : '📎'}
          </div>
          <div>
            <div style="font-weight:700; font-size:14px; color:var(--text-primary);">${escHtml(item.apellidos_nombres || 'Servidor Público')}</div>
            <div style="font-size:11.5px; color:var(--text-muted);">
              C.C. ${escHtml(item.documento)} &bull; ${escHtml(resTitle)} &bull; Modalidad: <strong>${escHtml(item.modalidad || 'N/A')}</strong>
            </div>
          </div>
        </div>
      </div>
    `;

    if (isImg) {
      App.openModal(`Acto Administrativo - ${escHtml(resTitle)}`, `
        <div style="padding:var(--space-2);">
          ${headerHtml}
          <div style="text-align:center; padding:10px; background:rgba(0,0,0,0.03); border-radius:var(--radius-md); border:1px solid var(--color-border);">
            <img src="${soporte}" alt="Acto Administrativo" style="max-width:100%; max-height:65vh; border-radius:6px; box-shadow:0 8px 24px rgba(0,0,0,0.25);" />
          </div>
        </div>
      `, [
        { text: 'Descargar documento(s)', cls: 'btn-blue', action: () => downloadSoporte(item.id_horario) }
      ]);
    } else if (isPdf) {
      App.openModal(`Acto Administrativo - ${escHtml(resTitle)}`, `
        <div style="padding:var(--space-2);">
          ${headerHtml}
          <div style="width:100%; height:68vh; border:1px solid var(--color-border); border-radius:var(--radius-md); overflow:hidden; box-shadow:0 6px 18px rgba(0,0,0,0.15);">
            <iframe src="${soporte}" style="width:100%; height:100%; border:none;"></iframe>
          </div>
        </div>
      `, [
        { text: 'Descargar documento(s)', cls: 'btn-blue', action: () => downloadSoporte(item.id_horario) }
      ]);
    } else {
      App.openModal(`Acto Administrativo - ${escHtml(resTitle)}`, `
        <div style="padding:var(--space-3);">
          ${headerHtml}
          <div style="padding:var(--space-4); text-align:center; background:rgba(0,0,0,0.03); border-radius:var(--radius-md); border:1px solid var(--color-border);">
            <p style="color:var(--text-secondary); margin-bottom:var(--space-3);">Referencia documental o enlace registrado:</p>
            <div style="font-family:monospace; background:rgba(0,0,0,0.05); padding:10px; border-radius:6px; margin-bottom:15px; word-break:break-all;">${escHtml(soporte)}</div>
            <a href="${soporte}" target="_blank" rel="noopener" class="btn btn-blue">Abrir Documento Externo</a>
          </div>
        </div>
      `, [
        { text: 'Descargar documento(s)', cls: 'btn-blue', action: () => downloadSoporte(item.id_horario) }
      ]);
    }
  }

  async function openUploadSoporteModal(id) {
    if (!Auth.canEdit('horarios')) {
      App.showToast('No tienes permisos para adjuntar o modificar soportes de horarios.', 'warning');
      return;
    }
    let item = state.data.find((x) => String(x.id_horario) === String(id));
    if (!item) {
      try {
        const res = await API.getHorarioById(id);
        item = res.horario;
      } catch (e) {
        App.showToast('Esquema no encontrado.', 'error');
        return;
      }
    }
    if (!item) return;

    let pendingBase64 = null;
    let pendingFileName = '';
    const hasCurrent = Boolean(item.soporte_acto);

    const nameParts = (item.apellidos_nombres || '').trim().split(/\s+/).filter(Boolean);
    const initials = nameParts.length >= 2
      ? (nameParts[0][0] + nameParts[1][0]).toUpperCase()
      : ((item.apellidos_nombres || 'SP').slice(0, 2).toUpperCase());

    const modalBody = `
      <div style="padding:var(--space-2);">
        <div style="display:flex; align-items:center; gap:14px; margin-bottom:var(--space-4); background:var(--color-bg-secondary, rgba(255,255,255,0.04)); padding:14px 18px; border-radius:var(--radius-md); border:1px solid var(--color-border);">
          <div class="user-row-avatar" style="width:44px; height:44px; min-width:44px; border-radius:50%; background:linear-gradient(135deg, #16a34a 0%, #065f46 100%); color:#ffffff; font-size:15px; font-weight:800; display:flex; align-items:center; justify-content:center; box-shadow:0 3px 10px rgba(22,163,74,0.3); border:2px solid rgba(255,255,255,0.25);">
            ${escHtml(initials)}
          </div>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:700; font-size:14.5px; color:var(--text-primary); text-transform:uppercase; letter-spacing:0.3px;">${escHtml(item.apellidos_nombres)}</div>
            <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">
              C.C. ${escHtml(item.documento)} &bull; ${escHtml(item.cargo)} ${item.numero_consecutivo ? `&bull; #${item.numero_consecutivo}` : ''}
            </div>
          </div>
          ${modalidadBadge(item.modalidad)}
        </div>

        <p style="font-size:13px; color:var(--text-secondary); margin-bottom:var(--space-3); line-height:1.5;">
          Adjunte la hoja oficial o resolución firmada (PDF o imagen escaneada, máx. 5MB) que respalda y autoriza este esquema de alternancia / teletrabajo.
        </p>

        ${hasCurrent ? `
          <div id="current-soporte-box" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; background:rgba(34,197,94,0.08); border:1px solid rgba(34,197,94,0.25); border-radius:var(--radius-md); padding:12px 16px; margin-bottom:var(--space-4);">
            <div style="display:flex; align-items:center; gap:10px;">
              <span style="font-size:18px;">📄</span>
              <div>
                <span style="font-size:12.5px; font-weight:700; color:var(--color-green-bright, #22c55e);">Documento de soporte actual registrado</span>
                <div style="font-size:11.5px; color:var(--text-muted);">Puede visualizarlo o reemplazarlo subiendo uno nuevo a continuación.</div>
              </div>
            </div>
            <div style="display:flex; gap:8px;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="HorariosModule.viewSoporte(${item.id_horario})" style="display:inline-flex; align-items:center; gap:6px; font-weight:600; font-size:12px; padding:6px 12px;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px;" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                Ver Documento
              </button>
              <button type="button" id="btn-delete-soporte" class="btn btn-outline btn-sm" style="display:inline-flex; align-items:center; gap:6px; font-weight:600; font-size:12px; padding:6px 12px; color:#ef4444; border-color:rgba(239,68,68,0.4);">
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

        <div id="dropzone-soporte-modal" class="upload-dropzone" style="border:2px dashed var(--color-border); border-radius:var(--radius-lg); padding:26px 16px; text-align:center; background:rgba(255,255,255,0.02); cursor:pointer; transition:all 0.2s ease;">
          <input type="file" id="input-soporte-modal" accept=".pdf,image/png,image/jpeg,image/webp" style="display:none;" />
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

        <div id="soporte-modal-preview" style="display:none; margin-top:var(--space-3); flex-direction:column; gap:10px; padding:12px; background:var(--color-bg-secondary, rgba(255,255,255,0.04)); border:1px solid var(--color-border); border-radius:var(--radius-md);">
          <div style="display:flex; align-items:center; justify-content:space-between; width:100%;">
            <div style="display:flex; align-items:center; gap:10px;">
              <span id="soporte-preview-icon" style="font-size:20px;">📄</span>
              <div>
                <div id="soporte-preview-name" style="font-size:12.5px; font-weight:600; color:var(--text-primary); word-break:break-all;">archivo.pdf</div>
                <div id="soporte-preview-size" style="font-size:11px; color:var(--text-muted);">0 KB</div>
              </div>
            </div>
            <button type="button" id="btn-remove-new-soporte" class="btn btn-outline btn-sm" style="color:#ef4444; border-color:rgba(239,68,68,0.3); font-size:11.5px; padding:3px 8px;">✕ Quitar</button>
          </div>
          <!-- Mini visualización para imagen -->
          <div id="soporte-img-preview-container" style="display:none; text-align:center; padding:8px; background:rgba(0,0,0,0.03); border-radius:8px; border:1px dashed var(--color-border);">
            <img id="soporte-preview-thumb" src="" alt="Miniatura de imagen cargada" style="max-height:130px; max-width:100%; object-fit:contain; border-radius:6px; box-shadow:0 3px 10px rgba(0,0,0,0.15);" />
          </div>
          <!-- Botón de agregar/cambiar por otro documento si ya se agregó uno -->
          <div style="display:flex; justify-content:flex-end; width:100%; border-top:1px dashed var(--color-border); padding-top:8px;">
            <button type="button" id="btn-add-another-doc" class="btn btn-secondary btn-sm" style="display:inline-flex; align-items:center; gap:6px; font-size:11.5px; font-weight:600;">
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
          id: 'btn-save-soporte-modal',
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
              const res = await API.updateHorarioSoporte(id, pendingBase64);
              App.markFormClean?.();
              App.closeModal(true);
              App.showToast(res.message || 'Soporte documental guardado exitosamente.', 'success');
              await loadData();
              loadStats();
            } catch (err) {
              App.showToast('Error al guardar documento: ' + err.message, 'error');
            }
          }
        }
      ]
    );

    setTimeout(() => {
      const dropzone = document.getElementById('dropzone-soporte-modal');
      const fileInput = document.getElementById('input-soporte-modal');
      const previewEl = document.getElementById('soporte-modal-preview');
      const previewName = document.getElementById('soporte-preview-name');
      const previewSize = document.getElementById('soporte-preview-size');
      const previewIcon = document.getElementById('soporte-preview-icon');
      const btnRemoveNew = document.getElementById('btn-remove-new-soporte');
      const btnDeleteCurrent = document.getElementById('btn-delete-soporte');
      const btnAddAnother = document.getElementById('btn-add-another-doc');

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
          pendingFileName = file.name;
          if (previewEl) {
            previewEl.style.display = 'flex';
            if (previewName) previewName.textContent = file.name;
            if (previewSize) previewSize.textContent = `${(file.size / 1024).toFixed(1)} KB`;
            const isImage = file.type.startsWith('image/');
            if (previewIcon) previewIcon.textContent = file.type.includes('pdf') ? '📕' : '🖼️';

            const thumbContainer = document.getElementById('soporte-img-preview-container');
            const thumbImg = document.getElementById('soporte-preview-thumb');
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
          pendingFileName = '';
          fileInput.value = '';
          if (previewEl) previewEl.style.display = 'none';
          const thumbContainer = document.getElementById('soporte-img-preview-container');
          const thumbImg = document.getElementById('soporte-preview-thumb');
          if (thumbContainer) thumbContainer.style.display = 'none';
          if (thumbImg) thumbImg.src = '';
        };
      }

      if (btnDeleteCurrent) {
        btnDeleteCurrent.onclick = async () => {
          if (!confirm('¿Desea eliminar el soporte documental de este esquema?')) return;
          try {
            await API.updateHorarioSoporte(id, null);
            App.markFormClean?.();
            App.closeModal(true);
            App.showToast('Soporte documental eliminado.', 'success');
            await loadData();
            loadStats();
          } catch (err) {
            App.showToast('Error al eliminar soporte: ' + err.message, 'error');
          }
        };
      }
    }, 50);
  }

  function confirmDelete(id, nombre) {
    if (!Auth.canEdit('horarios')) {
      App.showToast('No tienes permisos para eliminar esquemas.', 'warning');
      return;
    }
    App.openModal(
      'Confirmar Eliminación',
      `
      <div style="padding:var(--space-3); text-align:center;">
        <div style="width:52px; height:52px; border-radius:50%; background:rgba(239,68,68,0.12); color:#ef4444; display:flex; align-items:center; justify-content:center; margin:0 auto var(--space-3);">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:28px;height:28px;"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
        </div>
        <h3 class="delete-modal-title">¿Eliminar este esquema laboral?</h3>
        <p style="color:var(--text-secondary); font-size:0.9rem; line-height:1.5;">
          Se eliminará de forma permanente el registro del servidor público <strong>${escHtml(nombre)}</strong>. Esta acción no se puede deshacer.
        </p>
      </div>
      `,
      [
        { text: 'Cancelar', cls: 'btn-secondary', action: () => App.closeModal() },
        {
          text: 'Sí, Eliminar',
          cls: 'btn-danger',
          action: async () => {
            try {
              await API.deleteHorario(id);
              App.closeModal();
              App.showToast('Esquema eliminado exitosamente.', 'success');
              await loadData();
              loadStats();
            } catch (err) {
              App.showToast('Error al eliminar: ' + err.message, 'error');
            }
          }
        }
      ]
    );
  }

  let horarioSearchDebounce = null;
  function onSearchInput(val) {
    clearTimeout(horarioSearchDebounce);
    horarioSearchDebounce = setTimeout(() => {
      applyFilters();
    }, 300);
  }

  function applyFilters() {
    const q = document.getElementById('horarios-search')?.value.trim() || '';
    const dep = document.getElementById('filter-dependencia')?.value || '';
    const est = document.getElementById('filter-estado')?.value || '';

    state.filters.q = q;
    state.filters.dependencia = (dep === 'TODAS' || dep === 'Todas') ? '' : dep;
    state.filters.estado = (est === 'TODOS' || est === 'Todos') ? '' : est;
    state.page = 1;
    loadData();
  }

  function clearFilters() {
    state.filters = { q: '', modalidad: 'Todas', estado: '', dependencia: '' };
    state.advancedFilters = {};
    updateAdvFilterBadge();
    const searchInput = document.getElementById('horarios-search');
    if (searchInput) searchInput.value = '';
    const selDep = document.getElementById('filter-dependencia');
    if (selDep) selDep.value = '';
    const selEst = document.getElementById('filter-estado');
    if (selEst) selEst.value = '';
    state.page = 1;
    if (typeof App !== 'undefined' && App.refreshFloatingLabels) {
      App.refreshFloatingLabels();
    }
    renderStatsCards();
    loadData();
  }

  function goPage(p) {
    if (p < 1 || p > state.totalPages) return;
    state.page = p;
    loadData();
  }

  async function checkExpirations() {
    try {
      const res = await API.checkHorariosExpirations();
      if (res.expiredCount > 0) {
        App.showToast(
          `Se detectaron ${res.expiredCount} esquemas vencidos. Se aplicó el retorno automático a Presencial.`,
          'info'
        );
      } else {
        App.showToast('No hay esquemas vencidos pendientes de caducar.', 'success');
      }
      await loadData();
      loadStats();
    } catch (err) {
      App.showToast('Error en verificación: ' + err.message, 'error');
    }
  }

  const EXCEL_COLUMNS = [
    { header: 'No.', key: 'numero_consecutivo', width: 8, sample: '1' },
    { header: 'Nombres y Apellidos', key: 'apellidos_nombres', width: 35, sample: 'SILVA PARRA NATALIA FERNANDA' },
    { header: 'De Identificación', key: 'documento', width: 18, sample: '1000000007' },
    { header: 'Cargo', key: 'cargo', width: 30, sample: 'PROFESIONAL UNIVERSITARIO' },
    { header: 'Código', key: 'codigo', width: 12, sample: '219' },
    { header: 'Grado', key: 'grado', width: 10, sample: '05' },
    { header: 'Dependencia', key: 'dependencia', width: 32, sample: 'CONTROL INTERNO DE GESTION' },
    { header: 'Secretaría', key: 'secretaria', width: 32, sample: 'DESPACHO GOBERNADOR' },
    { header: 'Situación', key: 'modalidad', width: 20, sample: 'Teletrabajo' },
    { header: 'Dias Teletrabajo', key: 'dias_teletrabajo', width: 28, sample: 'martes y jueves' },
  ];

  function openImportModal() {
    const existing = document.getElementById('excel-hor-modal-overlay');
    if (existing) existing.remove();

    let selectedFile = null;

    const overlay = document.createElement('div');
    overlay.id = 'excel-hor-modal-overlay';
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
              Carga Masiva de Horarios y Modalidades
            </h2>
            <p class="modal-desc">Cargue un archivo Excel (.xlsx o .xls) para importar o actualizar esquemas de trabajo y alternancia en el sistema.</p>
          </div>
          <button class="modal-close is-cancel-btn btn-wizard-cancel" id="btn-close-hor-import" title="Cancelar importación y salir" aria-label="Cancelar importación">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;flex-shrink:0;" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            <span>Cancelar</span>
          </button>
        </div>

        <div class="modal-body" style="padding: 20px 24px; max-height: 75vh; overflow-y: auto;">
          <!-- Sección de Selección y Confirmación de Archivo -->
          <div id="hor-upload-section">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; background:var(--color-bg-secondary, rgba(255,255,255,0.04)); padding:8px 14px; border-radius:8px; border:1px solid var(--color-border); flex-wrap:wrap; gap:8px;">
              <span style="font-size:12px; color:var(--text-muted);">¿Necesitas la plantilla oficial para diligenciar?</span>
              <button type="button" class="btn btn-outline btn-sm" onclick="HorariosModule.downloadTemplate()" style="font-size:12px; padding:4px 10px; display:inline-flex; align-items:center; gap:5px; font-weight:600;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:13px;height:13px;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
                Descargar Plantilla Oficial Excel
              </button>
            </div>

            <div class="excel-dropzone" id="hor-excel-dropzone">
              <input type="file" id="hor-excel-file-input" accept=".xlsx, .xls" style="display:none;" />
              <div class="excel-dropzone-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--color-green-bright)" stroke-width="2" style="width:48px;height:48px;">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="17 8 12 3 7 8"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
              </div>
              <p class="excel-dropzone-title" id="hor-dropzone-main-text">
                Haz clic para seleccionar o arrastra aquí tu archivo Excel
              </p>
              <p class="excel-dropzone-sub">
                Formatos soportados: archivos Excel (.xlsx, .xls)
              </p>
            </div>

            <!-- Previsualización del archivo seleccionado con opción de cancelar/cambiar -->
            <div id="hor-file-preview" style="display:none; margin-top: 16px;">
              <div class="excel-file-preview-card">
                <div class="excel-file-preview-left">
                  <div class="excel-file-preview-icon">
                    📊
                  </div>
                  <div class="excel-file-preview-info">
                    <div id="hor-file-name" class="excel-file-preview-name"></div>
                    <div id="hor-file-size" class="excel-file-preview-size"></div>
                  </div>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-change-hor-file" style="font-size: 12px; padding: 6px 14px; font-weight: 600;">
                  Cambiar archivo
                </button>
              </div>

              <!-- Cuadro Informativo de Confirmación Previa -->
              <div class="excel-notice-card">
                <div class="excel-notice-icon">📋</div>
                <div class="excel-notice-content">
                  <strong>Confirmación de Carga Masiva</strong>
                  <p>Al confirmar la importación, se procesarán los registros de todas las hojas del archivo para crear o actualizar los esquemas laborales en la base de datos institucional.</p>
                </div>
              </div>

              <!-- Selector de Modo de Procesamiento y Actualización -->
              <div style="background:var(--color-bg-secondary, rgba(255,255,255,0.03)); border:1.5px solid var(--color-border); border-radius:12px; padding:16px; margin-top:16px;">
                <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px; flex-wrap:wrap; gap:6px;">
                  <label style="font-size:13px; font-weight:700; color:var(--text-primary); display:flex; align-items:center; gap:6px; margin:0;">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:16px;height:16px;color:#16a34a;"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                    Modo de Procesamiento y Actualización:
                  </label>
                  <span style="font-size:11.5px; color:var(--text-muted);">Seleccione cómo procesar las filas del Excel</span>
                </div>

                <div style="display:flex; flex-direction:column; gap:10px;">
                  <!-- Tarjeta 1: Fusión y Actualización Inteligente (Recomendado) -->
                  <label class="import-mode-card is-active">
                    <input type="radio" name="hor-import-mode" value="fusion" checked style="margin-top:4px; accent-color:#16a34a; transform:scale(1.15);" />
                    <div style="font-size:12px; line-height:1.45; flex:1;">
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:4px; flex-wrap:wrap;">
                        <strong style="color:var(--text-primary); font-size:13px;">Fusión y Actualización Inteligente</strong>
                        <span class="badge" style="background:rgba(22,163,74,0.15); color:#16a34a; border:1px solid rgba(22,163,74,0.3); font-size:10.5px; font-weight:700; padding:2px 8px; border-radius:12px;">★ Recomendada para Actualizar Información</span>
                      </div>
                      <div style="color:var(--text-secondary); margin-bottom:6px;">
                        <strong>¿Qué hace esta opción?</strong> Es la opción ideal para <strong>actualizar la información</strong> de funcionarios existentes. Identifica a cada servidor por su <strong>cédula</strong> y actualiza sus datos oficiales (resolución, vigencia, prórroga, modalidad de teletrabajo o franja horaria) con las novedades del nuevo archivo, <em>sin duplicar personas ni perder su historial</em>. Además, si el Excel contiene nuevos servidores públicos, los ingresa automáticamente.
                      </div>
                    </div>
                  </label>

                  <!-- Tarjeta 2: Solo Nuevos Registros -->
                  <label class="import-mode-card">
                    <input type="radio" name="hor-import-mode" value="solo_nuevos" style="margin-top:4px; accent-color:#16a34a; transform:scale(1.15);" />
                    <div style="font-size:12px; line-height:1.45; flex:1;">
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:4px; flex-wrap:wrap;">
                        <strong style="color:var(--text-primary); font-size:13px;">Solo Nuevos Registros</strong>
                        <span class="badge" style="background:rgba(59,130,246,0.1); color:#2563eb; border:1px solid rgba(59,130,246,0.25); font-size:10.5px; font-weight:600; padding:2px 8px; border-radius:12px;">Conservar Existentes</span>
                      </div>
                      <div style="color:var(--text-secondary);">
                        Conserva intactos todos los esquemas ya guardados en el sistema sin modificar ninguna información previa. Únicamente agrega a aquellos servidores que ingresan por primera vez.
                      </div>
                    </div>
                  </label>

                  <!-- Tarjeta 3: Reemplazo Integral Consolidado -->
                  <label class="import-mode-card" style="border-color:rgba(239,68,68,0.25);">
                    <input type="radio" name="hor-import-mode" value="reemplazar" style="margin-top:4px; accent-color:#ef4444; transform:scale(1.15);" />
                    <div style="font-size:12px; line-height:1.45; flex:1;">
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:4px; flex-wrap:wrap;">
                        <strong style="color:#ef4444; font-size:13px;">Reemplazo Integral Consolidado</strong>
                        <span class="badge" style="background:rgba(239,68,68,0.1); color:#ef4444; border:1px solid rgba(239,68,68,0.25); font-size:10.5px; font-weight:600; padding:2px 8px; border-radius:12px;">Sustitución Total</span>
                      </div>
                      <div style="color:var(--text-secondary);">
                        Sustituye la totalidad de los esquemas en el sistema por el nuevo corte oficial completo del archivo cargado. Úselo únicamente cuando se emite una reestructuración institucional total.
                      </div>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          </div>

          <!-- Mensaje de Aceptación y Resultados (Aparece tras procesar con éxito) -->
          <div id="hor-import-result" style="display:none;"></div>
        </div>

        <div class="modal-footer" id="hor-import-footer" style="padding: 16px 24px; display:flex; justify-content:flex-end; gap:12px; border-top: 1px solid var(--color-border);">
          <button type="button" class="btn btn-success" id="btn-confirm-hor-import" disabled style="display:inline-flex; align-items:center; gap:8px; background:linear-gradient(135deg, #16a34a 0%, #15803d 100%) !important; color:#fff !important; font-weight:700; border:1px solid #16a34a !important; box-shadow:0 4px 14px rgba(22,163,74,0.35);">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:16px;height:16px;">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span id="btn-confirm-hor-text">Confirmar Importación</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    let isImportCompleted = false;

    const closeBtn = overlay.querySelector('#btn-close-hor-import');
    const cancelBtn = overlay.querySelector('#btn-cancel-hor-import') || closeBtn;
    const dropzone = overlay.querySelector('#hor-excel-dropzone');
    const fileInput = overlay.querySelector('#hor-excel-file-input');
    const filePreview = overlay.querySelector('#hor-file-preview');
    const fileNameEl = overlay.querySelector('#hor-file-name');
    const fileSizeEl = overlay.querySelector('#hor-file-size');
    const changeFileBtn = overlay.querySelector('#btn-change-hor-file');
    const confirmBtn = overlay.querySelector('#btn-confirm-hor-import');
    const confirmText = overlay.querySelector('#btn-confirm-hor-text');
    const uploadSection = overlay.querySelector('#hor-upload-section');
    const resultDiv = overlay.querySelector('#hor-import-result');
    const modalFooter = overlay.querySelector('#hor-import-footer');

    // Manejo de advertencia de pérdida de carga pendiente al cerrar
    const closeModal = () => {
      if (!isImportCompleted && selectedFile) {
        const confirmExit = confirm(
          `Tienes el archivo "${selectedFile.name}" cargado y listo para importar.\n\nSi decides salir ahora, se descartará la carga pendiente. ¿Deseas salir de todas formas?`
        );
        if (!confirmExit) return;
      }
      overlay.remove();
    };

    closeBtn.addEventListener('click', closeModal);
    cancelBtn?.addEventListener('click', closeModal);

    // Cambio interactivo visual en tarjetas de modo
    overlay.querySelectorAll('input[name="hor-import-mode"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        overlay.querySelectorAll('.import-mode-card').forEach(card => card.classList.remove('is-active'));
        radio.closest('.import-mode-card')?.classList.add('is-active');
      });
    });

    const resetSelection = () => {
      selectedFile = null;
      fileInput.value = '';
      dropzone.style.display = 'block';
      filePreview.style.display = 'none';
      confirmBtn.disabled = true;
      confirmText.textContent = 'Confirmar Importación';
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

    function validateRow(row) {
      const getVal = (...keys) => {
        // 1. Coincidencia exacta directa
        for (const k of keys) {
          if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
            return String(row[k]).normalize('NFC').trim();
          }
        }
        // 2. Coincidencia exacta normalizada (sin tildes, mayúsculas ni espacios)
        const rowKeys = Object.keys(row);
        for (const k of keys) {
          const cleanK = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
          if (!cleanK) continue;
          const foundKey = rowKeys.find(rk => {
            const cleanRK = rk.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
            return cleanRK === cleanK;
          });
          if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null && String(row[foundKey]).trim() !== '') {
            return String(row[foundKey]).normalize('NFC').trim();
          }
        }
        // 3. Coincidencia por prefijo seguro (mínimo 4 caracteres para evitar colisiones)
        for (const k of keys) {
          const cleanK = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
          if (!cleanK || cleanK.length < 4) continue;
          const foundKey = rowKeys.find(rk => {
            const cleanRK = rk.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
            return cleanRK.startsWith(cleanK);
          });
          if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null && String(row[foundKey]).trim() !== '') {
            return String(row[foundKey]).normalize('NFC').trim();
          }
        }
        return '';
      };

      const getRawVal = (...keys) => {
        for (const k of keys) {
          if (row[k] !== undefined && row[k] !== null && row[k] !== '') return row[k];
        }
        const rowKeys = Object.keys(row);
        for (const k of keys) {
          const cleanK = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
          if (!cleanK) continue;
          const foundKey = rowKeys.find(rk => {
            const cleanRK = rk.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
            return cleanRK === cleanK || (cleanK.length >= 4 && cleanRK.startsWith(cleanK));
          });
          if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null && row[foundKey] !== '') {
            return row[foundKey];
          }
        }
        return null;
      };

      const consecutivoRaw = getVal('NO', 'No.', 'No', 'N°', 'Consecutivo', 'Item', 'NUMERO', 'numero_consecutivo');
      const documento = getVal(
        'Cédula', 'Cedula', 'CÉDULA', 'CEDULA', 'NO DE CEDULA', 'No. De Cedula',
        'Nro. De Identificación', 'Nro. De Identificacion', 'De Identificación', 'De Identificacion',
        'Identificación', 'Identificacion', 'Documento', 'C.C.', 'CC', 'No. Identificación', 'documento', 'cedula'
      );
      const nombresVal = getVal('NOMBRES', 'Nombre', 'nombres');
      const apellidosVal = getVal('APELLIDOS', 'Apellido', 'apellidos');
      let nombre = [apellidosVal, nombresVal].filter(Boolean).join(' ').trim();
      if (!nombre) {
        nombre = getVal('Nombres y Apellidos', 'Nombre y Apellidos', 'Servidor Público', 'Nombre Completo', 'Funcionario', 'apellidos_nombres');
      }
      const cargo = getVal('CARGO', 'Cargo', 'Cargo Actual', 'Denominación', 'Denominacion', 'cargo') || 'PROFESIONAL UNIVERSITARIO';
      const codigo = getVal('COD', 'Código', 'Codigo', 'Código ', 'codigo');
      const grado = getVal('GRA', 'Grado', 'grado');
      const dependencia = getVal('DEPENDENCIA', 'Dependencia', 'Área', 'Area', 'dependencia') || 'DESPACHO GOBERNADOR';
      const secretaria = getVal('SECRETARIA', 'Secretaría', 'Secretaria', 'secretaria') || dependencia;
      const situacion = getVal('SITUACION', 'Situación', 'Situacion', 'Situación Administrativa', 'Situacion Administrativa', 'Modalidad', 'modalidad') || 'Teletrabajo';
      const diasTeletrabajo = getVal(
        'horario', 'Horario', 'HORARIO', 'DIAS DE TELETRABAJO', 'Dias Teletrabajo',
        'Días Teletrabajo', 'Dias teletrabajo', 'Días teletrabajo', 'Dias', 'Días',
        'Jornada', 'Franja', 'dias_teletrabajo'
      );
      const resolucion = getVal('RESOLUCION', 'Resolución', 'Resolucion', 'No. Resolución', 'No. Resolucion', 'numero_resolucion');
      const fechaInicioRaw = getRawVal(
        'Fecha inicio', 'Fecha Inicio', 'FECHA INICIO', 'Fecha de Inicio',
        'FECHA DE INICIO', 'FECHA', 'fecha', 'fecha ', 'Fecha', 'fecha_inicio'
      );
      const fechaFinRaw = getRawVal(
        'Fecha terminación', 'Fecha terminacion', 'Fecha Terminación', 'Fecha Terminacion',
        'FECHA TERMINACIÓN', 'FECHA TERMINACION', 'Terminación', 'Terminacion',
        'TERMINACIÓN', 'TERMINACION', 'Fecha de Fin', 'Fecha Fin',
        'FECHA DE FIN', 'FECHA FIN', 'Fecha Finalización', 'Fecha Finalizacion',
        'FECHA FINALIZACIÓN', 'FECHA FINALIZACION', 'fecha_fin', 'fecha_terminacion', 'Vencimiento'
      );
      const telefono = getVal('TELEFONO', 'Teléfono', 'Telefono', 'tel.', 'celular');

      if (!nombre) {
        return { valid: false, error: 'El nombre del servidor público es obligatorio.' };
      }

      let modalidadNorm = situacion;
      const sitLower = situacion.toLowerCase();
      if (sitLower.includes('teletrabajo')) {
        modalidadNorm = 'Teletrabajo';
      } else if (sitLower.includes('casa') || sitLower.includes('domicilio')) {
        modalidadNorm = 'Trabajo en casa';
      } else if (sitLower.includes('flexible')) {
        modalidadNorm = 'Horario flexible';
      } else if (sitLower.includes('presencial')) {
        modalidadNorm = 'Presencial';
      }

      function excelSerialToIso(serial) {
        if (typeof serial !== 'number' || isNaN(serial) || serial <= 0) return null;
        const utcDays = Math.floor(serial - 25569);
        const date = new Date(utcDays * 86400 * 1000);
        const d = String(date.getUTCDate()).padStart(2, '0');
        const m = String(date.getUTCMonth() + 1).padStart(2, '0');
        const y = date.getUTCFullYear();
        return `${y}-${m}-${d}`;
      }

      function parseDateHelper(rawVal) {
        if (rawVal == null || rawVal === '') return null;
        if (typeof rawVal === 'number' && rawVal > 30000 && rawVal < 60000) {
          return excelSerialToIso(rawVal);
        }
        if (rawVal instanceof Date) {
          const d = String(rawVal.getUTCDate()).padStart(2, '0');
          const m = String(rawVal.getUTCMonth() + 1).padStart(2, '0');
          const y = rawVal.getUTCFullYear();
          return `${y}-${m}-${d}`;
        }
        const s = String(rawVal).toLowerCase().trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(s)) {
          const parts = s.split('/');
          let yr = parts[2];
          if (yr.length === 2) yr = '20' + yr;
          return `${yr}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
        }
        if (/^\d{5}$/.test(s)) {
          const num = parseInt(s, 10);
          if (num > 30000 && num < 60000) return excelSerialToIso(num);
        }
        const months = {
          enero: '01', febrero: '02', marzo: '03', abril: '04',
          mayo: '05', junio: '06', julio: '07', agosto: '08',
          septiembre: '09', setiembre: '09', octubre: '10', noviembre: '11', diciembre: '12'
        };
        const match = s.match(/(\d{1,2})\s*(?:de)?\s*([a-záéíóúñ]+)\s*(?:de)?\s*(\d{4})/i);
        if (match && months[match[2].toLowerCase()]) {
          return `${match[3]}-${months[match[2].toLowerCase()]}-${match[1].padStart(2, '0')}`;
        }
        return null;
      }

      const parsedFechaInicio = parseDateHelper(fechaInicioRaw);
      const parsedFechaFin = parseDateHelper(fechaFinRaw);

      const numConsecutivo = consecutivoRaw && !isNaN(parseInt(consecutivoRaw, 10))
        ? parseInt(consecutivoRaw, 10)
        : null;

      return {
        valid: true,
        cleanRow: {
          numero_consecutivo: numConsecutivo,
          documento: documento || '',
          apellidos_nombres: nombre,
          cargo,
          codigo,
          grado,
          dependencia,
          secretaria,
          modalidad: modalidadNorm,
          dias_teletrabajo: diasTeletrabajo,
          numero_resolucion: resolucion || null,
          fecha_inicio: parsedFechaInicio || new Date().toISOString().split('T')[0],
          fecha_fin: parsedFechaFin || null,
          duracion_texto: (modalidadNorm === 'Presencial' ? 'Permanente' : '1 año'),
          tipo_calculo: 'Hábiles',
          estado: 'Activa',
          telefono: telefono || '',
        },
      };
    }

    confirmBtn.addEventListener('click', async () => {
      if (!selectedFile) return;

      confirmBtn.disabled = true;
      if (cancelBtn) cancelBtn.disabled = true;
      confirmText.innerHTML = `
        <span class="btn-progress-pulse" aria-hidden="true"></span>
        Procesando Carga Masiva...
      `;
      App.showToast('Analizando hojas y procesando registros... Por favor espere.', 'info');

      try {
        if (typeof XLSX === 'undefined') {
          throw new Error('La biblioteca SheetJS aún no se ha cargado en el navegador.');
        }

        const fileData = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => resolve(new Uint8Array(e.target.result));
          reader.onerror = reject;
          reader.readAsArrayBuffer(selectedFile);
        });

        const workbook = XLSX.read(fileData, { type: 'array', cellDates: true });
        if (!workbook.SheetNames || !workbook.SheetNames.length) {
          throw new Error('El archivo Excel no contiene ninguna hoja de cálculo.');
        }

        const allCleanRows = [];
        const hojasProcesadas = [];
        const observaciones = [];

        // Iterar sobre TODAS las hojas del documento Excel
        for (const sheetName of workbook.SheetNames) {
          const worksheet = workbook.Sheets[sheetName];
          if (!worksheet) continue;

          const rawMatrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
          if (!rawMatrix || !rawMatrix.length) continue;

          let headerRowIndex = 0;
          for (let r = 0; r < Math.min(15, rawMatrix.length); r++) {
            const rowVals = (rawMatrix[r] || []).map(v => String(v).toLowerCase().trim());
            const matches = rowVals.filter(v =>
              v.includes('nombre') || v.includes('identifica') || v.includes('cedula') ||
              v.includes('cargo') || v.includes('dependencia') || v.includes('situaci') ||
              v.includes('documento') || v.includes('codigo') || v.includes('grado') ||
              v.includes('secretaria') || v.includes('teletrabajo') || v.includes('modalidad') ||
              v === 'no.' || v === 'no' || v === 'item' || v === 'n°'
            );
            if (matches.length >= 2) {
              headerRowIndex = r;
              break;
            }
          }

          const sheetRows = XLSX.utils.sheet_to_json(worksheet, { range: headerRowIndex, defval: '' });
          const filteredRows = (sheetRows || []).filter(row =>
            Object.values(row).some(v => v !== null && v !== undefined && String(v).trim() !== '')
          );

          if (!filteredRows.length) continue;

          hojasProcesadas.push(sheetName);

          filteredRows.forEach((row, idx) => {
            const validation = validateRow(row);
            if (validation.valid) {
              allCleanRows.push(validation.cleanRow);
            } else {
              observaciones.push({
                hoja: sheetName,
                fila: idx + 2,
                error: validation.error,
              });
            }
          });
        }

        if (!allCleanRows.length) {
          throw new Error('No se encontraron filas con datos de servidores ni esquemas de horario en las hojas del archivo.');
        }

        const selectedMode = overlay.querySelector('input[name="hor-import-mode"]:checked')?.value || 'fusion';
        const res = await API.bulkCreateHorarios({
          rows: allCleanRows,
          hojasProcesadas,
          nombreArchivo: selectedFile?.name,
          modo: selectedMode
        });

        if (typeof Fx !== 'undefined' && Fx.play) Fx.play('success');

        const { resumen = {}, errors = [] } = res;
        const totalHojas = hojasProcesadas.length;

        uploadSection.style.display = 'none';
        resultDiv.style.display = 'block';
        resultDiv.innerHTML = `
          <!-- Mensaje de Aceptación de Carga Masiva -->
          <div class="excel-success-banner">
            <div class="excel-success-icon-badge">
              ✅
            </div>
            <h3 class="excel-success-title">
              ¡Carga Masiva Aceptada y Procesada con Éxito!
            </h3>
            <p class="excel-success-desc">
              El archivo <strong>${escHtml(selectedFile.name)}</strong> fue validado y cargado en el sistema correctamente.
            </p>
          </div>

          <!-- Información Detallada sobre lo Realizado -->
          <div class="excel-summary-box">
            <div class="excel-summary-topbar">
              <span class="excel-summary-heading">
                <span>📊</span> Resumen de Operaciones Realizadas
              </span>
              <span class="badge badge--info excel-sheets-badge">
                ${totalHojas} Hoja(s) Procesada(s)
              </span>
            </div>

            <div class="excel-kpi-grid">
              <div class="excel-kpi-tile excel-kpi-tile--total">
                <span class="excel-kpi-label">Total Filas Archivo</span>
                <span class="excel-kpi-value">${resumen.totalFilas || allCleanRows.length}</span>
              </div>
              <div class="excel-kpi-tile excel-kpi-tile--inserted">
                <span class="excel-kpi-label">Servidores Únicos</span>
                <span class="excel-kpi-value">${resumen.servidoresUnicos || resumen.insertados || 0}</span>
              </div>
              <div class="excel-kpi-tile excel-kpi-tile--updated">
                <span class="excel-kpi-label">Actualizaciones</span>
                <span class="excel-kpi-value">${resumen.actualizados || 0}</span>
              </div>
              <div class="excel-kpi-tile excel-kpi-tile--provisional">
                <span class="excel-kpi-label">Teletrabajo</span>
                <span class="excel-kpi-value">${resumen.teletrabajo || 0}</span>
              </div>
              <div class="excel-kpi-tile excel-kpi-tile--updated">
                <span class="excel-kpi-label">Horario Flexible</span>
                <span class="excel-kpi-value">${resumen.horarioFlexible || 0}</span>
              </div>
              <div class="excel-kpi-tile excel-kpi-tile--vacant">
                <span class="excel-kpi-label">Trabajo en Casa / Otras</span>
                <span class="excel-kpi-value">${(resumen.trabajoEnCasa || 0) + (resumen.presencial || 0)}</span>
              </div>
            </div>

            <div style="margin-top: 14px; padding: 10px 14px; background: rgba(16,185,129,0.08); border-left: 4px solid var(--color-green-accent); border-radius: 6px; font-size: 12.5px; color: var(--color-text-primary); line-height: 1.5;">
              <strong style="color: var(--color-green-dark);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:14px;height:14px;vertical-align:-2px;margin-right:4px;"><polyline points="20 6 9 17 4 12"></polyline></svg>Control de no duplicidad activo:</strong> Cada servidor público conserva un único esquema vigente en el sistema. Las filas coincidentes entre hojas actualizaron la información del servidor (resolución, prórroga y vigencia) sin duplicar registros.
            </div>

            ${(errors.length > 0 || observaciones.length > 0) ? `
              <div class="excel-error-log-card" style="margin-top:14px;">
                <strong class="excel-error-log-title">Observaciones / Inconsistencias (${errors.length + observaciones.length}):</strong>
                <ul class="excel-error-log-list">
                  ${[...observaciones.map(o => `<li>Hoja "${o.hoja}", Fila ${o.fila}: ${escHtml(o.error)}</li>`), ...errors.map(e => `<li>${escHtml(e)}</li>`)].slice(0, 30).join('')}
                </ul>
              </div>
            ` : ''}
          </div>
        `;

        modalFooter.innerHTML = `
          <button type="button" class="btn btn-primary" id="btn-accept-hor-import" style="min-width: 140px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; gap: 8px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="width:17px;height:17px;">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            Aceptar
          </button>
        `;

        isImportCompleted = true;

        if (closeBtn) {
          closeBtn.disabled = false;
          closeBtn.title = 'Cerrar ventana y actualizar vista';
          closeBtn.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;flex-shrink:0;" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            <span>Cerrar</span>
          `;
          closeBtn.onclick = async () => {
            overlay.remove();
            App.showToast(`Carga masiva finalizada: ${resumen.insertados || 0} creados, ${resumen.actualizados || 0} actualizados.`, 'success');
            await loadData();
            loadStats();
          };
        }

        const acceptBtn = modalFooter.querySelector('#btn-accept-hor-import');
        acceptBtn.addEventListener('click', async () => {
          overlay.remove();
          App.showToast(`Carga masiva finalizada: ${resumen.insertados || 0} creados, ${resumen.actualizados || 0} actualizados.`, 'success');
          await loadData();
          loadStats();
        });

      } catch (err) {
        console.error('[HorariosModule] import error:', err);
        App.showToast('Error al importar: ' + err.message, 'error');
        confirmBtn.disabled = false;
        confirmText.textContent = 'Reintentar Importación';
        if (cancelBtn) cancelBtn.disabled = false;
      }
    });
  }

  /**
   * Estructura oficial de columnas para la Plantilla de Horarios y Modalidades:
   * 1. No., 2. Nombres y Apellidos, 3. Cédula, 4. Cargo, 5. Código, 6. Grado,
   * 7. Dependencia, 8. Secretaría, 9. Situación, 10. horario,
   * 11. Fecha inicio, 12. Fecha terminación, 13. Resolución, 14. tel.
   */
  const HORARIOS_EXCEL_COLUMNS = [
    { header: 'No.', key: 'numero_consecutivo', width: 8, sample: '1' },
    { header: 'Nombres y Apellidos', key: 'apellidos_nombres', width: 34, sample: 'YAMIT ENIDIO ALONSO RINCON' },
    { header: 'Cédula', key: 'documento', width: 22, sample: '4298017' },
    { header: 'Cargo', key: 'cargo', width: 30, sample: 'AUXILIAR ADMINISTRATIVO' },
    { header: 'Código', key: 'codigo', width: 12, sample: '407' },
    { header: 'Grado', key: 'grado', width: 10, sample: '06' },
    { header: 'Dependencia', key: 'dependencia', width: 36, sample: 'SUBDIRECCION PROMOCION Y PREVENCION' },
    { header: 'Secretaría', key: 'secretaria', width: 30, sample: 'SECRETARIA DE SALUD' },
    { header: 'Situación', key: 'modalidad', width: 20, sample: 'Teletrabajo' },
    { header: 'horario', key: 'dias_teletrabajo', width: 30, sample: 'Miercoles, Jueves y Viernes' },
    { header: 'Fecha inicio', key: 'fecha_inicio', width: 20, sample: '23/01/2026' },
    { header: 'Fecha terminación', key: 'fecha_fin', width: 20, sample: '22/01/2027' },
    { header: 'Resolución', key: 'numero_resolucion', width: 18, sample: '4364' },
    { header: 'tel.', key: 'telefono', width: 18, sample: '3112256904' }
  ];

  async function downloadTemplate() {
    try {
      const url = 'plantillas/PLANTILLA_HORARIOS.xlsx';
      const filename = 'PLANTILLA_HORARIOS.xlsx';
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
      App.showToast('Plantilla oficial institucional de Horarios y Modalidades descargada exitosamente.', 'success');
    } catch (err) {
      console.error('[HorariosModule] Error al descargar plantilla oficial:', err);
      const a = document.createElement('a');
      a.href = 'plantillas/PLANTILLA_HORARIOS.xlsx';
      a.download = 'PLANTILLA_HORARIOS.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      App.showToast('Descargando plantilla oficial de Horarios y Modalidades...', 'info');
    }
  }

  function toggleSortConsecutivo() {
    if (state.sort === 'consecutivo') {
      state.order = state.order === 'asc' ? 'desc' : 'asc';
    } else {
      state.sort = 'consecutivo';
      state.order = 'asc';
    }
    state.page = 1;
    updateSortIndicator();
    loadData();
    if (typeof App !== 'undefined' && App.showToast) {
      App.showToast(`Ordenado por consecutivo ${state.order === 'asc' ? 'ascendente (1 → 9)' : 'descendente (9 → 1)'}.`, 'info');
    }
  }

  function updateSortIndicator() {
    const el = document.getElementById('horarios-sort-indicator');
    if (!el) return;
    if (state.sort === 'consecutivo') {
      if (state.order === 'asc') {
        el.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color:var(--color-primary, #0284c7);"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
      } else {
        el.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color:var(--color-primary, #0284c7);"><path d="M12 5v14M5 12l7 7 7-7"/></svg>';
      }
    } else {
      el.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.4;"><path d="M7 15l5 5 5-5M7 9l5-5 5 5"/></svg>';
    }
  }

  async function exportExcel() {
    if (typeof ExcelService === 'undefined') {
      App.showToast('Servicio Excel no disponible. Recargue la página.', 'warning');
      return;
    }

    try {
      // 1. Sincronizar filtros actuales desde el DOM o state.filters
      const searchEl = document.getElementById('horarios-search');
      const modEl = document.getElementById('filter-modalidad');
      const estEl = document.getElementById('filter-estado');

      const filterQ = searchEl ? searchEl.value.trim() : (state.filters.q || '');
      const filterMod = modEl ? modEl.value : (state.filters.modalidad || 'Todas');
      const filterEst = estEl ? estEl.value : (state.filters.estado || 'Todos');
      const filterDep = state.filters.dependencia || 'Todas';

      state.filters.q = filterQ;
      state.filters.modalidad = filterMod;
      state.filters.estado = filterEst;
      state.filters.dependencia = filterDep;

      const hasActiveFilters = Boolean(
        filterQ ||
        (filterMod && filterMod !== 'Todas') ||
        (filterEst && filterEst !== 'Todos') ||
        (filterDep && filterDep !== 'Todas') || getActiveFiltersCount() > 0
      );

      App.showToast(
        hasActiveFilters
          ? 'Consultando registros filtrados para exportar a Excel...'
          : 'Consultando la totalidad de esquemas de horarios para exportar a Excel...',
        'info'
      );

      // 2. Consultar registros con límite alto para abarcar todos los coincidentes
      const res = await API.getHorarios({
        page: 1,
        limit: 100000,
        q: filterQ,
        modalidad: filterMod,
        estado: filterEst,
        dependencia: filterDep,
        sort: state.sort || 'consecutivo',
        order: state.order || 'asc',
        ...(state.advancedFilters || {}),
      });

      const records = (res && res.data && Array.isArray(res.data) && res.data.length)
        ? res.data
        : (Array.isArray(state.data) && state.data.length ? state.data : []);

      if (!records || !records.length) {
        App.showToast('No hay registros de horarios disponibles para exportar con los filtros seleccionados.', 'warning');
        return;
      }

      // 3. Mapear datos a la estructura oficial requerida
      const exportData = records.map((item, idx) => {
        let nombres = item.persona_nombres || item.nombres || '';
        let apellidos = '';

        if (item.primer_apellido || item.segundo_apellido) {
          apellidos = [item.primer_apellido, item.segundo_apellido].filter(Boolean).join(' ').trim();
        } else if (item.apellidos) {
          apellidos = String(item.apellidos).trim();
        }

        if (!apellidos && !nombres && item.apellidos_nombres) {
          const parts = item.apellidos_nombres.trim().split(/\s+/);
          if (parts.length >= 3) {
            apellidos = parts.slice(0, 2).join(' ');
            nombres = parts.slice(2).join(' ');
          } else if (parts.length === 2) {
            apellidos = parts[0];
            nombres = parts[1];
          } else {
            apellidos = parts[0] || '';
            nombres = '';
          }
        }

        const numConsec = (item.numero_consecutivo != null && item.numero_consecutivo !== '')
          ? item.numero_consecutivo
          : (idx + 1);

        let fechaInicioFormatted = '';
        if (item.fecha_inicio) {
          try {
            if (item.fecha_inicio instanceof Date) {
              fechaInicioFormatted = item.fecha_inicio.toISOString().split('T')[0];
            } else {
              const rawDate = String(item.fecha_inicio).split('T')[0];
              const p = rawDate.split('-');
              fechaInicioFormatted = p.length === 3 ? `${p[0]}-${p[1]}-${p[2]}` : rawDate;
            }
          } catch {
            fechaInicioFormatted = String(item.fecha_inicio || '');
          }
        }

        let fechaFinFormatted = '';
        if (item.fecha_fin) {
          try {
            if (item.fecha_fin instanceof Date) {
              fechaFinFormatted = item.fecha_fin.toISOString().split('T')[0];
            } else {
              const rawDate = String(item.fecha_fin).split('T')[0];
              const p = rawDate.split('-');
              fechaFinFormatted = p.length === 3 ? `${p[0]}-${p[1]}-${p[2]}` : rawDate;
            }
          } catch {
            fechaFinFormatted = String(item.fecha_fin || '');
          }
        }

        const tel = item.telefono || item.celular || item.telefono_fijo || '';
        const cargoStr = item.cargo || '';
        const codigoStr = item.codigo || '';
        const gradoStr = item.grado || '';
        const depStr = item.dependencia || '';
        const secStr = item.secretaria || depStr || '';
        const modStr = item.modalidad || '';
        const diasStr = item.dias_teletrabajo || item.franja_ingreso || '';
        const resolStr = item.numero_resolucion || '';

        return {
          // Llaves estándar del objeto de datos
          numero_consecutivo: numConsec,
          apellidos_nombres: item.apellidos_nombres || (nombres && apellidos ? `${apellidos} ${nombres}` : (nombres || apellidos || '')),
          nombres: nombres || item.apellidos_nombres || '',
          apellidos: apellidos || '',
          documento: item.documento || '',
          cargo: cargoStr,
          codigo: codigoStr,
          grado: gradoStr,
          dependencia: depStr,
          secretaria: secStr,
          modalidad: modStr,
          dias_teletrabajo: diasStr,
          numero_resolucion: resolStr,
          fecha_inicio: fechaInicioFormatted,
          fecha_fin: fechaFinFormatted,
          telefono: tel,

          // Encabezados exactos e idénticos a RELACION SITUACION ADMINISTRATIVA.xlsx
          'No.': numConsec,
          'Nombres y Apellidos': item.apellidos_nombres || (nombres && apellidos ? `${apellidos} ${nombres}` : (nombres || apellidos || '')),
          'Cédula': item.documento || '',
          'Nro. De Identificación': item.documento || '',
          'Cargo': cargoStr,
          'Código ': codigoStr,
          'Código': codigoStr,
          'Grado': gradoStr,
          'Dependencia': depStr,
          'Secretaría': secStr,
          'Situación': modStr,
          'horario': diasStr,
          'Resolución': resolStr,
          'Fecha inicio': fechaInicioFormatted,
          'Fecha terminación': fechaFinFormatted,
          'Fecha Terminación': fechaFinFormatted,
          'Fecha de Inicio': fechaInicioFormatted,
          'Fecha de Fin': fechaFinFormatted,
          'fecha ': fechaInicioFormatted,
          'Fecha': fechaInicioFormatted,
          'Fecha Fin': fechaFinFormatted,
          'Dias Teletrabajo': diasStr,
          'tel.': tel,
          'Teléfono': tel,

          // Compatibilidad adicional con mayúsculas
          'NO': numConsec,
          'NO.': numConsec,
          'NOMBRES Y APELLIDOS': item.apellidos_nombres || '',
          'NO DE CEDULA': item.documento || '',
          'CARGO': cargoStr,
          'COD': codigoStr,
          'GRA': gradoStr,
          'DEPENDENCIA': depStr,
          'SECRETARIA': secStr,
          'SITUACION': modStr,
          'DIAS DE TELETRABAJO': diasStr,
          'RESOLUCION': resolStr,
          'FECHA': fechaInicioFormatted,
          'TELEFONO': tel
        };
      });

      const dateStr = new Date().toISOString().split('T')[0];
      const filename = hasActiveFilters
        ? `Talento360_Horarios_Filtrados_${dateStr}`
        : `Talento360_Horarios_Oficial_${dateStr}`;

      ExcelService.exportToExcel({
        filename: filename,
        sheetName: 'Situación Administrativa',
        columns: HORARIOS_EXCEL_COLUMNS,
        data: exportData
      });

      const descFiltro = hasActiveFilters
        ? `con los filtros seleccionados`
        : `(totalidad del sistema)`;
      App.showToast(`Se exportaron exitosamente ${exportData.length} registros a Excel ${descFiltro}.`, 'success');
    } catch (err) {
      console.error('[HorariosModule] exportExcel error:', err);
      App.showToast('Error al exportar registros: ' + err.message, 'error');
    }
  }

  return {
    render,
    openCreate,
    openScheduleModal,
    openEdit,
    openView,
    openStatusPicker,
    selectQuickStatus,
    confirmDelete,
    applyFilters,
    onSearchInput,
    clearFilters,
    openAdvancedFiltersModal,
    toggleModalidadFilter,
    goPage,
    checkExpirations,
    exportExcel,
    downloadTemplate,
    toggleSortConsecutivo,
    openImportModal,
    viewSoporte,
    downloadSoporte,
    openUploadSoporteModal,
    toggleActionsDropdown,
    closeActionsDropdown,
    handleDropdownKeydown,
    switchFichaTab,
    copyFichaText,
    switchFormTab,
    submitScheduleForm,
    renderSkeletonTable,
    loadData,
    getTemplateColumns: () => HORARIOS_EXCEL_COLUMNS,
  };
})();
window.HorariosModule = HorariosModule;
