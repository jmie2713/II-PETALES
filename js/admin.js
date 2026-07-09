async function isCurrentUserAdmin() {
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return false;

  const { data, error } = await supabaseClient
    .from('admins')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    console.error('Failed to verify admin status:', error);
    return false;
  }

  return !!data;
}

async function requireAdminAuth() {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) {
    await supabaseClient.auth.signOut();
    window.location.href = 'login.html';
    return false;
  }
  return true;
}

async function logoutAdmin() {
  await supabaseClient.auth.signOut();
  window.location.href = 'login.html';
}

// Known limitation: this insert runs as whatever role the client currently
// holds - anon for a failed attempt (no session exists yet), or the
// just-authenticated user for a success/not-admin attempt. Since anon must
// be allowed to insert here (otherwise failed attempts couldn't be logged
// at all), a malicious client could call this same API directly and write
// fabricated rows - this log is not tamper-proof. A production system would
// record login attempts from a trusted server-side context instead.
async function logLoginAttempt(email, success) {
  const { error } = await supabaseClient
    .from('admin_login_attempts')
    .insert({ email, success });

  if (error) {
    console.error('Failed to log login attempt:', error);
  }
}

function wireAdminLoginForm() {
  const form = document.querySelector('#admin-login-form');
  if (!form) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const email = form.querySelector('#admin-email').value;
    const password = form.querySelector('#admin-password').value;

    const errorEl = document.querySelector('#admin-login-error');
    errorEl.classList.add('hidden');

    const submitBtn = document.querySelector('#admin-login-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Logging in...';

    const { error: signInError } = await supabaseClient.auth.signInWithPassword({ email, password });

    if (signInError) {
      await logLoginAttempt(email, false);
      submitBtn.disabled = false;
      submitBtn.textContent = 'Log In';
      errorEl.textContent = signInError.message;
      errorEl.classList.remove('hidden');
      return;
    }

    const isAdmin = await isCurrentUserAdmin();

    if (!isAdmin) {
      await logLoginAttempt(email, false);
      await supabaseClient.auth.signOut();
      submitBtn.disabled = false;
      submitBtn.textContent = 'Log In';
      errorEl.textContent = 'You are not authorized to access the admin area.';
      errorEl.classList.remove('hidden');
      return;
    }

    await logLoginAttempt(email, true);
    window.location.href = 'orders.html';
  });
}

let allOrders = [];
let currentStatusFilter = 'all';

const ORDER_STATUSES = ['new', 'preparing', 'out-for-delivery', 'delivered'];
const ORDER_STATUS_LABELS = {
  new: 'New',
  preparing: 'Preparing',
  'out-for-delivery': 'Out for Delivery',
  delivered: 'Delivered',
};

function formatCurrency(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function formatDateTime(isoString) {
  if (!isoString) return '';
  return new Date(isoString).toLocaleDateString();
}

function formatTimestamp(isoString) {
  if (!isoString) return '';
  return new Date(isoString).toLocaleString();
}

// Deliberately avoids new Date(dateString) here: delivery_date is a plain
// date (no time/zone), and parsing "2026-08-15" with Date() reads it as UTC
// midnight, which toLocaleDateString() then renders a day earlier in any
// negative-UTC timezone. Slicing the YYYY-MM-DD prefix sidesteps that.
function formatDateOnly(dateString) {
  if (!dateString) return '';
  const [year, month, day] = dateString.slice(0, 10).split('-');
  if (!year || !month || !day) return dateString;
  return `${month}/${day}/${year}`;
}

function formatItemsSummary(orderItems) {
  if (!orderItems || orderItems.length === 0) return '-';
  return orderItems.map((item) => `${item.product_name} ×${item.quantity}`).join(', ');
}

function renderOrdersTable() {
  const tableBody = document.querySelector('#orders-table-body');
  const emptyEl = document.querySelector('#orders-empty');
  if (!tableBody) return;

  const filtered = currentStatusFilter === 'all'
    ? allOrders
    : allOrders.filter((order) => order.status === currentStatusFilter);

  if (filtered.length === 0) {
    tableBody.innerHTML = '';
    emptyEl.textContent = allOrders.length === 0 ? 'No orders yet.' : 'No orders match this filter.';
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');

  tableBody.innerHTML = filtered.map((order) => {
    const itemsSummary = formatItemsSummary(order.order_items);
    const options = ORDER_STATUSES.map((status) => `
      <option value="${status}" ${order.status === status ? 'selected' : ''}>${ORDER_STATUS_LABELS[status]}</option>
    `).join('');

    return `
      <tr data-order-id="${order.id}">
        <td>${formatDateTime(order.created_at)}</td>
        <td>${order.customer_name}</td>
        <td class="orders-items-cell" title="${itemsSummary}">${itemsSummary}</td>
        <td>${formatCurrency(order.total)}</td>
        <td>${formatDateOnly(order.delivery_date)}</td>
        <td>
          <select class="status-select" data-order-id="${order.id}">${options}</select>
        </td>
        <td><a href="order.html?id=${order.id}" class="view-order-btn">View</a></td>
      </tr>
    `;
  }).join('');

  tableBody.querySelectorAll('.status-select').forEach((select) => {
    select.addEventListener('change', handleStatusChange);
  });

  tableBody.querySelectorAll('tr').forEach((row) => {
    row.addEventListener('click', (event) => {
      if (event.target.closest('select, a')) return;
      window.location.href = `order.html?id=${row.dataset.orderId}`;
    });
  });
}

async function handleStatusChange(event) {
  const select = event.target;
  const orderId = select.dataset.orderId;
  const newStatus = select.value;
  const order = allOrders.find((o) => o.id === orderId);
  const previousStatus = order ? order.status : null;

  const errorEl = document.querySelector('#orders-error');
  errorEl.classList.add('hidden');

  select.disabled = true;
  const { error } = await updateOrderStatus(orderId, newStatus);
  select.disabled = false;

  if (error) {
    console.error('Failed to update order status:', error);
    errorEl.textContent = "Could not update that order's status. Please try again.";
    errorEl.classList.remove('hidden');
    select.value = previousStatus;
    return;
  }

  if (order) order.status = newStatus;
}

function wireStatusFilter() {
  const filterButtons = document.querySelectorAll('.orders-filters .filter-btn');
  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      filterButtons.forEach((btn) => btn.classList.remove('active'));
      button.classList.add('active');
      currentStatusFilter = button.dataset.filter;
      renderOrdersTable();
    });
  });
}

function wireLogoutButton() {
  document.querySelector('#admin-logout-btn')?.addEventListener('click', logoutAdmin);
}

async function initOrdersPage() {
  const tableBody = document.querySelector('#orders-table-body');
  if (!tableBody) return;

  const isAdmin = await requireAdminAuth();
  if (!isAdmin) return;

  wireStatusFilter();

  const loadingEl = document.querySelector('#orders-loading');
  const errorEl = document.querySelector('#orders-error');

  const { data, error } = await getOrders();
  loadingEl?.classList.add('hidden');

  if (error) {
    console.error('Failed to load orders:', error);
    errorEl.textContent = 'Could not load orders. Please refresh the page to try again.';
    errorEl.classList.remove('hidden');
    return;
  }

  allOrders = data || [];
  renderOrdersTable();
}

function renderDashboardStats(orders) {
  const totalOrders = orders.length;
  const delivered = orders.filter((order) => order.status === 'delivered').length;
  const pending = totalOrders - delivered;
  const revenue = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);

  document.querySelector('#stat-total-orders').textContent = totalOrders;
  document.querySelector('#stat-pending').textContent = pending;
  document.querySelector('#stat-delivered').textContent = delivered;
  document.querySelector('#stat-revenue').textContent = formatCurrency(revenue);
}

function renderRecentOrders(orders) {
  const list = document.querySelector('#recent-orders-list');
  const emptyEl = document.querySelector('#dashboard-recent-empty');
  if (!list) return;

  const recent = orders.slice(0, 5);

  if (recent.length === 0) {
    list.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');

  list.innerHTML = recent.map((order) => `
    <li class="recent-order-item">
      <span class="recent-order-date">${formatDateTime(order.created_at)}</span>
      <span class="recent-order-customer">${order.customer_name}</span>
      <span class="recent-order-total">${formatCurrency(order.total)}</span>
      <span class="status-badge status-${order.status}">${ORDER_STATUS_LABELS[order.status] || order.status}</span>
    </li>
  `).join('');
}

async function initDashboardPage() {
  const statsEl = document.querySelector('#dashboard-stats');
  if (!statsEl) return;

  const isAdmin = await requireAdminAuth();
  if (!isAdmin) return;

  const loadingEl = document.querySelector('#dashboard-loading');
  const errorEl = document.querySelector('#dashboard-error');
  const recentSection = document.querySelector('#dashboard-recent-section');

  const { data, error } = await getOrders();
  loadingEl?.classList.add('hidden');

  if (error) {
    console.error('Failed to load dashboard data:', error);
    errorEl.textContent = 'Could not load dashboard data. Please refresh the page to try again.';
    errorEl.classList.remove('hidden');
    return;
  }

  const orders = data || [];
  statsEl.classList.remove('hidden');
  recentSection?.classList.remove('hidden');
  renderDashboardStats(orders);
  renderRecentOrders(orders);
}

// Kept here rather than centralized in order-data.js: this query is only
// ever used by the admin activity page, unlike the order-related functions
// there which are shared across the checkout flow and multiple admin pages.
async function fetchLoginAttempts() {
  const { data, error } = await supabaseClient
    .from('admin_login_attempts')
    .select('*')
    .order('attempted_at', { ascending: false })
    .limit(15);

  if (error) {
    console.error('Failed to load login attempts:', error);
    return { error };
  }

  return { data };
}

function renderLoginActivity(attempts) {
  const list = document.querySelector('#login-activity-list');
  const emptyEl = document.querySelector('#login-activity-empty');
  if (!list) return;

  if (!attempts || attempts.length === 0) {
    list.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');

  list.innerHTML = attempts.map((attempt) => `
    <li class="login-activity-item">
      <span>${attempt.email || '(no email)'}</span>
      <span class="status-badge ${attempt.success ? 'badge-success' : 'badge-failed'}">${attempt.success ? 'Success' : 'Failed'}</span>
      <span>${formatTimestamp(attempt.attempted_at)}</span>
    </li>
  `).join('');
}

async function loadLoginActivity() {
  const section = document.querySelector('#login-activity-section');
  if (!section) return;

  const errorEl = document.querySelector('#login-activity-error');
  const { data, error } = await fetchLoginAttempts();

  section.classList.remove('hidden');

  if (error) {
    errorEl.textContent = 'Could not load login activity.';
    errorEl.classList.remove('hidden');
    return;
  }

  errorEl.classList.add('hidden');
  renderLoginActivity(data || []);
}

async function initActivityPage() {
  const section = document.querySelector('#login-activity-section');
  if (!section) return;

  const isAdmin = await requireAdminAuth();
  if (!isAdmin) return;

  loadLoginActivity();
}

function renderOrderDetail(order) {
  document.querySelector('#detail-order-id').textContent = order.id;
  document.querySelector('#detail-created-at').textContent = formatTimestamp(order.created_at);
  document.querySelector('#detail-customer-name').textContent = order.customer_name || '-';
  document.querySelector('#detail-customer-email').textContent = order.customer_email || '-';
  document.querySelector('#detail-customer-phone').textContent = order.customer_phone || '-';
  document.querySelector('#detail-delivery-address').textContent = order.delivery_address || '-';
  document.querySelector('#detail-delivery-date').textContent = formatDateOnly(order.delivery_date);
  document.querySelector('#detail-delivery-notes').textContent = order.delivery_notes || '-';

  const items = order.order_items || [];
  document.querySelector('#detail-items-body').innerHTML = items.map((item) => `
    <tr>
      <td>${item.product_name}</td>
      <td>${formatCurrency(item.price)}</td>
      <td>${item.quantity}</td>
      <td>${formatCurrency(item.price * item.quantity)}</td>
    </tr>
  `).join('');

  document.querySelector('#detail-subtotal').textContent = formatCurrency(order.subtotal);
  document.querySelector('#detail-delivery-fee').textContent = formatCurrency(order.delivery_fee);
  document.querySelector('#detail-total').textContent = formatCurrency(order.total);

  const statusSelect = document.querySelector('#detail-status-select');
  statusSelect.innerHTML = ORDER_STATUSES.map((status) => `
    <option value="${status}" ${order.status === status ? 'selected' : ''}>${ORDER_STATUS_LABELS[status]}</option>
  `).join('');

  statusSelect.addEventListener('change', async (event) => {
    const newStatus = event.target.value;
    const previousStatus = order.status;
    const errorEl = document.querySelector('#order-detail-error');
    errorEl.classList.add('hidden');

    statusSelect.disabled = true;
    const { error } = await updateOrderStatus(order.id, newStatus);
    statusSelect.disabled = false;

    if (error) {
      console.error('Failed to update order status:', error);
      errorEl.textContent = "Could not update this order's status. Please try again.";
      errorEl.classList.remove('hidden');
      statusSelect.value = previousStatus;
      return;
    }

    order.status = newStatus;
  });
}

async function initOrderDetailPage() {
  const container = document.querySelector('#order-detail-content');
  if (!container) return;

  const isAdmin = await requireAdminAuth();
  if (!isAdmin) return;

  const loadingEl = document.querySelector('#order-detail-loading');
  const errorEl = document.querySelector('#order-detail-error');
  const notFoundEl = document.querySelector('#order-detail-not-found');

  const orderId = new URLSearchParams(window.location.search).get('id');

  if (!orderId) {
    loadingEl?.classList.add('hidden');
    notFoundEl.classList.remove('hidden');
    return;
  }

  const { data: order, error } = await getOrderById(orderId);
  loadingEl?.classList.add('hidden');

  if (error) {
    console.error('Failed to load order:', error);
    errorEl.textContent = 'Could not load this order. Please refresh the page to try again.';
    errorEl.classList.remove('hidden');
    return;
  }

  if (!order) {
    notFoundEl.classList.remove('hidden');
    return;
  }

  container.classList.remove('hidden');
  renderOrderDetail(order);
}

function initAdminSidebar() {
  const sidebar = document.querySelector('#admin-sidebar');
  if (!sidebar) return;

  const currentPage = document.body.dataset.adminPage;
  const activeLink = currentPage && sidebar.querySelector(`a[data-page="${currentPage}"]`);
  activeLink?.classList.add('active');

  wireLogoutButton();
}

document.addEventListener('DOMContentLoaded', () => {
  wireAdminLoginForm();
  initAdminSidebar();
  initOrdersPage();
  initDashboardPage();
  initActivityPage();
  initOrderDetailPage();
});
