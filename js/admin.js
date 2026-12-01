// js/admin.js
const API_URL = 'http://localhost:3000/api';

const FALLBACK_PRODUCTS = [
  { id: 1, codigo_barras: '10232', clave: 'ATX-12', nombre: 'Arco profesional extrapesado 12" Truper Expert', color: 'Naranja / Negro', altura: '12" (300 mm)', precio_publico: 395.00, stock: 15 },
  { id: 2, codigo_barras: '10234', clave: 'ATT-12', nombre: 'Arco profesional tubular de acero 12" Truper', color: 'Naranja / Gris', altura: '12" (425 mm)', precio_publico: 199.00, stock: 12 },
  { id: 3, codigo_barras: '10230', clave: 'APT-12', nombre: 'Arco profesional ajustable 12" Truper', color: 'Gris / Negro', altura: '12" (490 mm)', precio_publico: 269.00, stock: 8 }
];

let currentUser = null;
let products = [...FALLBACK_PRODUCTS];
let customers = [];
let orders = [];
let quotes = [];
let posCart = [];
let shiftSales = { cash: 0, card: 0, transfer: 0, monthTotal: 0 };
let shiftCutsHistory = [];
let currentQuoteItems = [];
let salesChartInstance = null;

function getActiveUser() {
  try {
    const raw = localStorage.getItem('erp_active_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.id ? parsed : null;
  } catch {
    localStorage.removeItem('erp_active_user');
    return null;
  }
}

function getInitials(name = 'AD') {
  return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || 'AD';
}

window.logout = function () {
  localStorage.removeItem('erp_active_user');
  window.location.replace('login.html');
};

function showToast(msg, icon = 'fa-circle-check text-orange-400') {
  const toast = document.getElementById('toast');
  if (!toast) return;
  document.getElementById('toast-msg').textContent = msg;
  document.getElementById('toast-icon').className = `fa-solid ${icon} text-base`;
  toast.classList.remove('opacity-0', 'pointer-events-none');
  setTimeout(() => toast.classList.add('opacity-0', 'pointer-events-none'), 3000);
}

function openTicketModal(ticket) {
  document.getElementById('ticket-folio').textContent = ticket.folio;
  document.getElementById('ticket-date').textContent = new Date().toLocaleString('es-MX');
  document.getElementById('ticket-cashier').textContent = ticket.cashier;
  document.getElementById('ticket-customer').textContent = ticket.customer;
  document.getElementById('ticket-method').textContent = ticket.method;

  document.getElementById('ticket-items-body').innerHTML = ticket.items.map(item => `
    <tr>
      <td class="py-1 align-top">${item.qty}</td>
      <td class="py-1 pr-2">${item.nombre}</td>
      <td class="py-1 text-right align-top">$${(item.precio * item.qty).toFixed(2)}</td>
    </tr>
  `).join('');

  document.getElementById('ticket-subtotal').textContent = `$${ticket.subtotal.toFixed(2)}`;
  document.getElementById('ticket-discount').textContent = `-$${ticket.descuento.toFixed(2)}`;
  document.getElementById('ticket-iva').textContent = `$${ticket.iva.toFixed(2)}`;
  document.getElementById('ticket-total').textContent = `$${ticket.total.toFixed(2)}`;

  document.getElementById('ticket-modal').classList.remove('hidden');
}

document.addEventListener('DOMContentLoaded', () => {
  const activeUser = getActiveUser();
  if (!activeUser) {
    window.location.replace('login.html');
    return;
  }

  document.getElementById('user-name-display').textContent = activeUser.name || 'Administrador';
  document.getElementById('user-role-display').textContent = activeUser.role || 'Panel General';
  document.getElementById('user-initials').textContent = getInitials(activeUser.name);

  bindEvents();
  initApp(activeUser);
});

function bindEvents() {
  // Tabs
  document.querySelectorAll('#nav-tabs .tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#nav-tabs .tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const targetId = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));
      document.getElementById(targetId).classList.remove('hidden');
      if (targetId === 'tab-dashboard') initChart();
    });
  });

  // Ticket Modal
  document.getElementById('btn-print-ticket').addEventListener('click', () => window.print());
  document.getElementById('btn-close-ticket').addEventListener('click', () => {
    document.getElementById('ticket-modal').classList.add('hidden');
  });

  // Inventario
  const productModal = document.getElementById('product-modal');
  document.getElementById('btn-add-product').addEventListener('click', () => {
    document.getElementById('form-id').value = '';
    document.getElementById('product-form').reset();
    document.getElementById('modal-title').textContent = 'Añadir Producto';
    productModal.classList.remove('hidden');
  });
  document.getElementById('modal-close-btn').addEventListener('click', () => productModal.classList.add('hidden'));
  document.getElementById('btn-cancel-modal').addEventListener('click', () => productModal.classList.add('hidden'));
  document.getElementById('inv-search').addEventListener('input', renderInventoryTable);
  document.getElementById('inv-filter-status').addEventListener('change', renderInventoryTable);

  document.getElementById('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('form-id').value;
    const payload = {
      codigo_barras: document.getElementById('form-codigo').value.trim(),
      clave: document.getElementById('form-clave').value.trim(),
      nombre: document.getElementById('form-nombre').value.trim(),
      color: document.getElementById('form-color').value.trim() || 'N/A',
      altura: document.getElementById('form-altura').value.trim() || 'N/A',
      precio_publico: parseFloat(document.getElementById('form-precio').value),
      stock: parseInt(document.getElementById('form-stock').value, 10)
    };

    try {
      const url = id ? `${API_URL}/productos/${id}` : `${API_URL}/productos`;
      const method = id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        productModal.classList.add('hidden');
        await loadProducts();
        showToast(id ? 'Producto actualizado en SQL' : 'Producto guardado en SQL');
        return;
      }
      const errData = await res.json();
      showToast(errData.error || 'Error al guardar producto');
    } catch (err) {
      console.error(err);
      showToast('Error de conexión con el servidor');
    }
  });

  // POS
  document.getElementById('pos-customer-select').addEventListener('change', renderPOSCart);
  document.getElementById('pos-search').addEventListener('input', renderPOSGrid);
  document.getElementById('pos-clear-btn').addEventListener('click', () => {
    posCart = [];
    renderPOSCart();
  });

  document.getElementById('pos-submit-btn').addEventListener('click', async () => {
    if (posCart.length === 0) return;

    const customerId = parseInt(document.getElementById('pos-customer-select').value, 10);
    const selectedCustomer = customers.find(c => c.id === customerId);
    const isFrequent = selectedCustomer && Number(selectedCustomer.compras_mes || 0) >= 10;
    const method = document.querySelector('input[name="pay_method"]:checked').value;

    const subtotal = posCart.reduce((acc, i) => acc + i.precio * i.qty, 0);
    const descuento = isFrequent ? subtotal * 0.10 : 0;
    const net = subtotal - descuento;
    const iva = net * 0.16;
    const total = net + iva;
    const soldItems = [...posCart];

    try {
      const res = await fetch(`${API_URL}/ventas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usuario_id: currentUser?.id || 1,
          cliente_id: customerId || null,
          subtotal,
          descuento,
          iva,
          total,
          metodo_pago: method,
          items: soldItems
        })
      });

      if (res.ok) {
        const data = await res.json();
        openTicketModal({
          folio: data.folio,
          cashier: currentUser?.name || 'Administrador',
          customer: selectedCustomer ? selectedCustomer.nombre_razon_social : 'Público en General',
          method,
          items: soldItems,
          subtotal,
          descuento,
          iva,
          total
        });

        showToast(`Venta ${data.folio} registrada`);
        posCart = [];
        renderPOSCart();
        await Promise.allSettled([loadProducts(), loadSalesSummary(), loadCustomers()]);
        updateDashboardMetrics();
        updateCashShiftDisplay();
        initChart();
        return;
      }
      const errData = await res.json();
      showToast(errData.error || 'No se pudo registrar la venta');
    } catch (err) {
      console.error(err);
      showToast('Error al conectar con el servidor');
    }
  });

  // Cotizaciones
  document.getElementById('quote-add-item-btn').addEventListener('click', () => {
    const prodId = parseInt(document.getElementById('quote-product-select').value, 10);
    const qty = parseInt(document.getElementById('quote-prod-qty').value, 10) || 1;
    const prod = products.find(p => p.id === prodId);
    if (!prod) return;
    const exist = currentQuoteItems.find(i => i.id === prodId);
    if (exist) exist.qty += qty;
    else {
      currentQuoteItems.push({
        id: prod.id,
        nombre: prod.nombre,
        codigo: prod.codigo_barras || prod.codigo || '',
        precio: Number(prod.precio_publico || 0),
        qty
      });
    }
    renderQuoteItems();
  });

  document.getElementById('quote-save-btn').addEventListener('click', async () => {
    const cliente = document.getElementById('quote-client-name').value.trim();
    if (!cliente) return showToast('Escribe el nombre del cliente');
    if (!currentQuoteItems.length) return showToast('Agrega al menos un producto');

    const vigencia = parseInt(document.getElementById('quote-validity').value, 10) || 15;
    const total = currentQuoteItems.reduce((acc, i) => acc + i.precio * i.qty, 0) * 1.16;

    try {
      const res = await fetch(`${API_URL}/cotizaciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre_cliente: cliente, vigencia_dias: vigencia, total, items: currentQuoteItems })
      });
      if (res.ok) {
        currentQuoteItems = [];
        document.getElementById('quote-client-name').value = '';
        renderQuoteItems();
        await loadQuotes();
        showToast('Cotización guardada en SQL');
        return;
      }
    } catch (err) {
      console.error(err);
    }
    showToast('No se pudo guardar la cotización');
  });

  document.getElementById('quote-convert-pos').addEventListener('click', () => {
    if (!currentQuoteItems.length) return showToast('Agrega artículos primero');
    posCart = currentQuoteItems.map(i => {
      const prod = products.find(p => p.id === i.id);
      return { ...i, stock: prod ? Number(prod.stock) : 999 };
    });
    document.querySelector('[data-tab="tab-pos"]').click();
    renderPOSCart();
    showToast('Cotización enviada al Punto de Venta');
  });

  // Pedidos
  document.getElementById('new-order-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      origen: document.getElementById('order-origen').value.trim(),
      distancia_km: parseFloat(document.getElementById('order-km').value) || 5,
      tiempo_estimado: document.getElementById('order-tiempo').value.trim() || '35 min',
      nota_cliente: document.getElementById('order-nota').value.trim()
    };

    try {
      const res = await fetch(`${API_URL}/pedidos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        e.target.reset();
        await loadOrders();
        showToast('Pedido registrado en SQL');
        return;
      }
    } catch (err) {
      console.error(err);
    }
    showToast('Error al crear pedido');
  });

  // Corte de Caja
  document.getElementById('btn-execute-cut').addEventListener('click', async () => {
    const counted = parseFloat(document.getElementById('cash-counted-input').value);
    if (isNaN(counted)) return showToast('Ingresa el efectivo contado');

    const expected = 1500 + Number(shiftSales.cash || 0);
    const dif = counted - expected;
    const estado = dif === 0 ? 'Cuadrado' : (dif > 0 ? 'Sobrante' : 'Faltante');

    try {
      const res = await fetch(`${API_URL}/cortes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usuario_id: currentUser?.id || 1,
          efectivo_esperado: expected,
          efectivo_real: counted,
          diferencia: dif,
          estado
        })
      });
      if (res.ok) {
        document.getElementById('cash-counted-input').value = '';
        await loadCashCuts();
        showToast(`Corte registrado: ${estado}`);
        return;
      }
    } catch (err) {
      console.error(err);
    }
    showToast('Error al guardar corte');
  });

  // Clientes
  document.getElementById('new-customer-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre_razon_social = document.getElementById('cust-name').value.trim();
    const contacto = document.getElementById('cust-contact').value.trim();
    if (!nombre_razon_social) return;

    try {
      const res = await fetch(`${API_URL}/clientes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre_razon_social, contacto })
      });
      if (res.ok) {
        e.target.reset();
        await loadCustomers();
        showToast('Cliente guardado en SQL');
        return;
      }
    } catch (err) {
      console.error(err);
    }
    showToast('Error al guardar cliente');
  });
}

async function initApp(activeUser) {
  currentUser = activeUser;

  renderInventoryTable();
  renderPOSGrid();
  populateQuoteProductSelect();
  updateDashboardMetrics();
  initChart();
  renderPOSCart();
  updateCashShiftDisplay();

  await Promise.allSettled([
    loadProducts(),
    loadSalesSummary(),
    loadCustomers(),
    loadQuotes(),
    loadOrders(),
    loadCashCuts()
  ]);

  updateDashboardMetrics();
  initChart();
  updateCashShiftDisplay();
}

async function loadSalesSummary() {
  const res = await fetch(`${API_URL}/ventas/resumen`);
  if (!res.ok) throw new Error('Sin resumen');
  const data = await res.json();
  shiftSales.cash = Number(data.cash || 0);
  shiftSales.card = Number(data.card || 0);
  shiftSales.transfer = Number(data.transfer || 0);
  shiftSales.monthTotal = Number(data.monthTotal || 0);
}

function updateDashboardMetrics() {
  const todaySales = shiftSales.cash + shiftSales.card + shiftSales.transfer;
  const monthSales = shiftSales.monthTotal;
  const totalStock = products.reduce((acc, p) => acc + Number(p.stock || 0), 0);
  const totalVal = products.reduce((acc, p) => acc + (Number(p.precio_publico || 0) * Number(p.stock || 0)), 0);
  const outStockCount = products.filter(p => Number(p.stock || 0) === 0).length;
  const activeOrdersCount = orders.filter(o => o.estatus !== 'Entregado').length;

  document.getElementById('header-today-sales').textContent = `$${todaySales.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
  document.getElementById('dash-kpi-today').textContent = `$${todaySales.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
  document.getElementById('dash-kpi-month').textContent = `$${monthSales.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
  document.getElementById('dash-kpi-stock-total').textContent = totalStock;
  document.getElementById('dash-kpi-val-total').textContent = `Valor: $${totalVal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
  document.getElementById('dash-kpi-out-stock').textContent = outStockCount;
  document.getElementById('dash-kpi-active-orders').textContent = activeOrdersCount;
  document.getElementById('badge-pending-orders').textContent = activeOrdersCount;

  const availablePct = products.length > 0 ? Math.round(((products.length - outStockCount) / products.length) * 100) : 0;
  document.getElementById('health-stock-percent').textContent = `${availablePct}%`;
  document.getElementById('health-stock-bar').style.width = `${availablePct}%`;
}

function initChart() {
  const ctx = document.getElementById('salesChart');
  if (!ctx) return;
  if (salesChartInstance) salesChartInstance.destroy();

  const todayVal = shiftSales.cash + shiftSales.card + shiftSales.transfer;
  salesChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Hoy'],
      datasets: [{
        label: 'Ventas ($)',
        data: [0, 0, 0, 0, 0, 0, todayVal],
        borderColor: '#f97316',
        backgroundColor: 'rgba(249, 115, 22, 0.16)',
        borderWidth: 3,
        fill: true,
        tension: 0.35,
        pointBackgroundColor: '#ffffff',
        pointBorderColor: '#f97316',
        pointRadius: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { grid: { color: 'rgba(255,255,255,0.08)' }, ticks: { color: '#d4d4d8' } },
        x: { grid: { display: false }, ticks: { color: '#d4d4d8' } }
      }
    }
  });
}

async function loadProducts() {
  const response = await fetch(`${API_URL}/productos`);
  if (!response.ok) throw new Error('Error al cargar productos');
  const rows = await response.json();
  if (Array.isArray(rows)) {
    products = rows;
  }
  renderInventoryTable();
  renderPOSGrid();
  populateQuoteProductSelect();
  updateDashboardMetrics();
}

function renderInventoryTable() {
  const tbody = document.getElementById('inv-table-body');
  const search = (document.getElementById('inv-search').value || '').toLowerCase();
  const statusFilter = document.getElementById('inv-filter-status').value;

  const filtered = products.filter(p => {
    const cod = String(p.codigo_barras || p.codigo || '').toLowerCase();
    const clave = String(p.clave || '').toLowerCase();
    const nombre = String(p.nombre || '').toLowerCase();
    const color = String(p.color || '').toLowerCase();
    const matchesQuery = cod.includes(search) || clave.includes(search) || nombre.includes(search) || color.includes(search);

    let matchesStatus = true;
    const stock = Number(p.stock || 0);
    if (statusFilter === 'normal') matchesStatus = stock >= 10;
    if (statusFilter === 'low') matchesStatus = stock > 0 && stock < 10;
    if (statusFilter === 'out') matchesStatus = stock === 0;
    return matchesQuery && matchesStatus;
  });

  tbody.innerHTML = filtered.map(p => {
    const stock = Number(p.stock || 0);
    const cod = p.codigo_barras || p.codigo || '';
    let stockBadge = `<span class="px-2.5 py-0.5 bg-white/10 text-white border border-white/20 rounded-md font-bold">Normal (${stock})</span>`;
    if (stock === 0) stockBadge = `<span class="px-2.5 py-0.5 bg-orange-500/20 text-orange-300 border border-orange-500/40 rounded-md font-bold">AGOTADO</span>`;
    else if (stock < 10) stockBadge = `<span class="px-2.5 py-0.5 bg-orange-500/15 text-orange-400 border border-orange-500/30 rounded-md font-bold">Bajo (${stock})</span>`;

    return `
      <tr class="hover:bg-white/[0.03] transition">
        <td class="py-3 px-4 font-mono font-bold text-orange-400">${cod} <span class="block text-[10px] text-zinc-400">${p.clave || ''}</span></td>
        <td class="py-3 px-4 font-bold text-white">${p.nombre}</td>
        <td class="py-3 px-4 text-zinc-200">${p.color || 'N/A'} <span class="block text-[10px] text-zinc-400">${p.altura || 'N/A'}</span></td>
        <td class="py-3 px-4 text-right font-extrabold text-white">$${Number(p.precio_publico || 0).toFixed(2)}</td>
        <td class="py-3 px-4 text-center">${stockBadge}</td>
        <td class="py-3 px-4 text-center">
          <div class="inline-flex border border-zinc-700 rounded-lg bg-black overflow-hidden">
            <button onclick="adjustStock(${p.id}, -1)" class="px-2.5 py-1 text-white hover:bg-zinc-900 font-bold">-</button>
            <span class="px-3 py-1 font-bold text-orange-400">${stock}</span>
            <button onclick="adjustStock(${p.id}, 1)" class="px-2.5 py-1 text-white hover:bg-zinc-900 font-bold">+</button>
          </div>
        </td>
        <td class="py-3 px-4 text-center">
          <button onclick="openEditModal(${p.id})" class="text-orange-400 hover:bg-orange-500/15 p-2 rounded-lg transition" title="Editar">
            <i class="fa-solid fa-pen-to-square"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

window.adjustStock = async function (id, delta) {
  const prod = products.find(p => p.id === id);
  if (!prod) return;
  const nextStock = Math.max(0, Number(prod.stock || 0) + delta);
  prod.stock = nextStock;
  renderInventoryTable();
  renderPOSGrid();
  updateDashboardMetrics();

  try {
    await fetch(`${API_URL}/productos/${id}/stock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stock: nextStock })
    });
    showToast('Stock actualizado');
  } catch (err) {
    showToast('Error al actualizar stock');
  }
};

window.openEditModal = function (id) {
  const prod = products.find(p => p.id === id);
  if (!prod) return;
  document.getElementById('form-id').value = prod.id;
  document.getElementById('form-codigo').value = prod.codigo_barras || prod.codigo || '';
  document.getElementById('form-clave').value = prod.clave || '';
  document.getElementById('form-nombre').value = prod.nombre || '';
  document.getElementById('form-color').value = prod.color || '';
  document.getElementById('form-altura').value = prod.altura || '';
  document.getElementById('form-precio').value = prod.precio_publico ?? 0;
  document.getElementById('form-stock').value = prod.stock ?? 0;
  document.getElementById('modal-title').textContent = 'Editar Producto';
  document.getElementById('product-modal').classList.remove('hidden');
};

function renderPOSGrid() {
  const search = (document.getElementById('pos-search').value || '').toLowerCase();
  const filtered = products.filter(p => {
    const cod = String(p.codigo_barras || p.codigo || '').toLowerCase();
    const nombre = String(p.nombre || '').toLowerCase();
    return cod.includes(search) || nombre.includes(search);
  });

  document.getElementById('pos-product-grid').innerHTML = filtered.map(p => {
    const stock = Number(p.stock || 0);
    const cod = p.codigo_barras || p.codigo || '';
    return `
      <div onclick="addToPOSCart(${p.id})" class="glass-card p-3.5 rounded-xl hover:border-orange-500/70 transition cursor-pointer flex flex-col justify-between h-32 ${stock === 0 ? 'opacity-45 pointer-events-none' : ''}">
        <div>
          <div class="flex justify-between items-center mb-1">
            <span class="font-mono text-[10px] text-zinc-300">${cod}</span>
            <span class="text-[10px] bg-white/10 text-white font-bold px-2 py-0.5 rounded">${stock} disp.</span>
          </div>
          <h4 class="font-bold text-xs text-white line-clamp-2">${p.nombre}</h4>
        </div>
        <div class="flex justify-between items-center mt-2 border-t border-white/10 pt-2">
          <span class="font-extrabold text-sm text-orange-400">$${Number(p.precio_publico || 0).toFixed(2)}</span>
          <span class="text-[11px] text-white font-bold"><i class="fa-solid fa-plus text-orange-400"></i> Añadir</span>
        </div>
      </div>
    `;
  }).join('');
}

function populateCustomerSelect() {
  const sel = document.getElementById('pos-customer-select');
  sel.innerHTML = '<option value="0">Mostrador (Sin Descuento)</option>' + customers.map(c => {
    const compras = Number(c.compras_mes || 0);
    return `<option value="${c.id}">${c.nombre_razon_social} (${compras >= 10 ? 'Frecuente - 10%' : 'Estándar'})</option>`;
  }).join('');
}

window.addToPOSCart = function (id) {
  const prod = products.find(p => p.id === id);
  if (!prod || Number(prod.stock) === 0) return;
  const exist = posCart.find(i => i.id === id);
  if (exist) {
    if (exist.qty < Number(prod.stock)) exist.qty++;
    else showToast('Stock máximo alcanzado');
  } else {
    posCart.push({
      id: prod.id,
      codigo: prod.codigo_barras || prod.codigo || '',
      nombre: prod.nombre,
      precio: Number(prod.precio_publico || 0),
      qty: 1,
      stock: Number(prod.stock || 0)
    });
  }
  renderPOSCart();
};

window.updatePOSQty = function (id, delta) {
  const item = posCart.find(i => i.id === id);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) posCart = posCart.filter(i => i.id !== id);
  else if (item.qty > item.stock) item.qty = item.stock;
  renderPOSCart();
};

function renderPOSCart() {
  const container = document.getElementById('pos-cart-items');
  const customerId = parseInt(document.getElementById('pos-customer-select').value, 10);
  const selectedCustomer = customers.find(c => c.id === customerId);
  const isFrequent = selectedCustomer && Number(selectedCustomer.compras_mes || 0) >= 10;
  document.getElementById('pos-discount-badge').classList.toggle('hidden', !isFrequent);

  if (posCart.length === 0) {
    container.innerHTML = `<div class="text-center py-8 text-zinc-400"><p class="text-xs">Agrega productos para iniciar la venta</p></div>`;
    document.getElementById('pos-subtotal').textContent = '$0.00';
    document.getElementById('pos-discount').textContent = '-$0.00';
    document.getElementById('pos-tax').textContent = '$0.00';
    document.getElementById('pos-total').textContent = '$0.00';
    document.getElementById('pos-submit-btn').disabled = true;
    return;
  }

  let subtotal = 0;
  container.innerHTML = posCart.map(item => {
    subtotal += item.precio * item.qty;
    return `
      <div class="p-2.5 bg-black/70 border border-white/10 rounded-xl flex items-center justify-between text-xs gap-2">
        <div class="flex-1 truncate">
          <p class="font-bold text-orange-400">${item.codigo}</p>
          <p class="text-[11px] text-white truncate">${item.nombre}</p>
        </div>
        <div class="flex items-center gap-2">
          <div class="flex border border-zinc-700 rounded-lg bg-zinc-900 overflow-hidden">
            <button onclick="updatePOSQty(${item.id}, -1)" class="px-2 py-0.5 hover:bg-zinc-800 font-bold">-</button>
            <span class="px-2 font-bold">${item.qty}</span>
            <button onclick="updatePOSQty(${item.id}, 1)" class="px-2 py-0.5 hover:bg-zinc-800 font-bold">+</button>
          </div>
          <span class="font-bold w-16 text-right text-white">$${(item.precio * item.qty).toFixed(2)}</span>
        </div>
      </div>
    `;
  }).join('');

  const discountVal = isFrequent ? subtotal * 0.10 : 0;
  const netSubtotal = subtotal - discountVal;
  const taxVal = netSubtotal * 0.16;
  const totalVal = netSubtotal + taxVal;

  document.getElementById('pos-subtotal').textContent = `$${subtotal.toFixed(2)}`;
  document.getElementById('pos-discount').textContent = `-$${discountVal.toFixed(2)}`;
  document.getElementById('pos-tax').textContent = `$${taxVal.toFixed(2)}`;
  document.getElementById('pos-total').textContent = `$${totalVal.toFixed(2)}`;
  document.getElementById('pos-submit-btn').disabled = false;
}

function populateQuoteProductSelect() {
  const sel = document.getElementById('quote-product-select');
  sel.innerHTML = products.map(p => {
    const cod = p.codigo_barras || p.codigo || '';
    return `<option value="${p.id}">${cod} — ${p.nombre} ($${Number(p.precio_publico || 0).toFixed(2)})</option>`;
  }).join('');
}

function renderQuoteItems() {
  document.getElementById('quote-items-body').innerHTML = currentQuoteItems.length
    ? currentQuoteItems.map((item, idx) => `
      <tr>
        <td class="py-2 px-3 font-medium text-white">${item.nombre}</td>
        <td class="py-2 px-3 text-center font-bold text-orange-400">${item.qty}</td>
        <td class="py-2 px-3 text-right font-bold text-white">$${(item.precio * item.qty).toFixed(2)}</td>
        <td class="px-3 text-center">
          <button onclick="removeQuoteItem(${idx})" class="text-orange-400 hover:text-white font-bold">&times;</button>
        </td>
      </tr>
    `).join('')
    : `<tr><td colspan="4" class="text-center py-4 text-zinc-400">Sin artículos agregados</td></tr>`;
}

window.removeQuoteItem = function (idx) {
  currentQuoteItems.splice(idx, 1);
  renderQuoteItems();
};

async function loadQuotes() {
  const res = await fetch(`${API_URL}/cotizaciones`);
  if (!res.ok) throw new Error();
  quotes = await res.json();
  renderQuotesList();
}

function renderQuotesList() {
  const container = document.getElementById('quotes-list-container');
  if (!quotes.length) {
    container.innerHTML = `<p class="text-xs text-zinc-400 text-center py-6">Aún no hay cotizaciones registradas.</p>`;
    return;
  }
  container.innerHTML = quotes.map(q => `
    <div class="p-3.5 border border-white/10 rounded-xl bg-black/70 flex justify-between items-center text-xs">
      <div>
        <span class="font-mono font-bold text-orange-400">${q.folio}</span>
        <p class="text-white font-medium mt-0.5">${q.nombre_cliente}</p>
      </div>
      <div class="text-right">
        <p class="font-extrabold text-orange-400">$${Number(q.total || 0).toFixed(2)}</p>
        <span class="text-[10px] text-zinc-400">${q.estado || 'Pendiente'}</span>
      </div>
    </div>
  `).join('');
}

async function loadOrders() {
  const res = await fetch(`${API_URL}/pedidos`);
  if (!res.ok) throw new Error();
  orders = await res.json();
  renderOrders();
  updateDashboardMetrics();
}

window.changeOrderStatus = async function (id, estatus) {
  const item = orders.find(o => o.id === id);
  if (item) item.estatus = estatus;
  renderOrders();
  updateDashboardMetrics();

  try {
    await fetch(`${API_URL}/pedidos/${id}/estatus`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estatus })
    });
    showToast(`Estatus: ${estatus}`);
  } catch (err) {
    showToast('Error al actualizar estatus');
  }
};

function renderOrders() {
  const container = document.getElementById('orders-cards-container');
  if (!orders.length) {
    container.innerHTML = `<div class="col-span-full glass-card p-8 rounded-2xl text-center text-xs text-zinc-400">No hay pedidos registrados.</div>`;
    return;
  }

  container.innerHTML = orders.map(o => `
    <div class="glass-card p-4 rounded-2xl text-xs flex flex-col justify-between gap-3">
      <div>
        <div class="flex justify-between items-center border-b border-white/10 pb-2">
          <span class="font-mono font-bold text-orange-400">${o.folio}</span>
          <span class="px-2 py-0.5 rounded-md font-bold bg-orange-500/20 text-orange-300 border border-orange-500/40">${o.estatus}</span>
        </div>
        <p class="font-bold text-white mt-2.5">${o.origen || 'Sucursal Central'} (${o.distancia_km || 0} km)</p>
        <p class="text-zinc-400 mt-1">${o.nota_cliente || 'Sin nota adicional'}</p>
      </div>
      <div class="flex justify-between items-center pt-2 border-t border-white/10">
        <span class="text-zinc-300">${o.tiempo_estimado || 'En proceso'}</span>
        <select onchange="changeOrderStatus(${o.id}, this.value)" class="bg-black border border-zinc-700 text-white rounded-lg px-2 py-1 text-[11px] font-semibold outline-none">
          <option value="Pendiente" ${o.estatus === 'Pendiente' ? 'selected' : ''}>Pendiente</option>
          <option value="En Preparación" ${o.estatus === 'En Preparación' ? 'selected' : ''}>En Preparación</option>
          <option value="En Ruta" ${o.estatus === 'En Ruta' ? 'selected' : ''}>En Ruta</option>
          <option value="Entregado" ${o.estatus === 'Entregado' ? 'selected' : ''}>Entregado</option>
        </select>
      </div>
    </div>
  `).join('');
}

function updateCashShiftDisplay() {
  const nonCash = Number(shiftSales.card || 0) + Number(shiftSales.transfer || 0);
  const expectedCash = 1500 + Number(shiftSales.cash || 0);
  document.getElementById('cash-shift-cash').textContent = `$${Number(shiftSales.cash || 0).toFixed(2)}`;
  document.getElementById('cash-shift-card').textContent = `$${nonCash.toFixed(2)}`;
  document.getElementById('cash-expected-total').textContent = `$${expectedCash.toFixed(2)}`;
}

async function loadCashCuts() {
  const res = await fetch(`${API_URL}/cortes`);
  if (!res.ok) throw new Error();
  shiftCutsHistory = await res.json();
  renderCashHistory();
}

function renderCashHistory() {
  const tbody = document.getElementById('cash-cuts-history-body');
  if (!shiftCutsHistory.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="py-4 text-center text-zinc-400">Sin cortes registrados</td></tr>`;
    return;
  }
  tbody.innerHTML = shiftCutsHistory.map(c => {
    const fechaTxt = c.fecha ? new Date(c.fecha).toLocaleString('es-MX') : '-';
    const realVal = Number(c.real_efectivo ?? c.real ?? 0);
    const difVal = Number(c.dif ?? 0);
    return `
      <tr>
        <td class="py-2.5 px-3 text-zinc-200">${fechaTxt}</td>
        <td class="py-2.5 px-3 text-right font-bold text-white">$${realVal.toFixed(2)}</td>
        <td class="py-2.5 px-3 text-right font-semibold text-orange-400">$${difVal.toFixed(2)}</td>
        <td class="py-2.5 px-3 text-center font-bold text-white">${c.estado}</td>
      </tr>
    `;
  }).join('');
}

async function loadCustomers() {
  const res = await fetch(`${API_URL}/clientes`);
  if (!res.ok) throw new Error();
  customers = await res.json();
  renderCustomersTable();
  populateCustomerSelect();
}

function renderCustomersTable() {
  const tbody = document.getElementById('customers-table-body');
  if (!customers.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="py-6 text-center text-zinc-400">Aún no hay clientes registrados.</td></tr>`;
    return;
  }
  tbody.innerHTML = customers.map(c => `
    <tr class="hover:bg-white/[0.03] transition">
      <td class="py-3 px-4 font-bold text-white">${c.nombre_razon_social}</td>
      <td class="py-3 px-4 text-zinc-200">${c.contacto || '-'}</td>
      <td class="py-3 px-4 text-center font-bold text-white">${Number(c.compras_mes || 0)}</td>
      <td class="py-3 px-4 text-right font-extrabold text-orange-400">$${Number(c.total_acumulado || 0).toFixed(2)}</td>
    </tr>
  `).join('');
}