const CART_STORAGE_KEY = 'cart';

function getCart() {
  return JSON.parse(localStorage.getItem(CART_STORAGE_KEY)) || [];
}

function saveCart(cart) {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
}

function addToCart(id, qty) {
  const cart = getCart();
  const existing = cart.find((item) => item.id === id);
  if (existing) {
    existing.qty += qty;
  } else {
    cart.push({ id, qty });
  }
  saveCart(cart);
}

function removeFromCart(id) {
  saveCart(getCart().filter((item) => item.id !== id));
}

function updateCartQty(id, qty) {
  const cart = getCart();
  const item = cart.find((entry) => entry.id === id);
  if (item) {
    item.qty = qty;
    saveCart(cart);
  }
}

function getCartCount() {
  return getCart().reduce((total, item) => total + item.qty, 0);
}

function updateCartBadges() {
  document.querySelectorAll('.cart-count').forEach((badge) => {
    badge.textContent = getCartCount();
  });
}

function renderCartPage() {
  const container = document.querySelector('#cart-items');
  if (!container) return;

  const cart = getCart();

  if (cart.length === 0) {
    container.innerHTML = '<p class="empty-cart">Your cart is empty. <a href="shop.html">Browse the shop</a> to find something you love.</p>';
    updateCartSummary(0);
    return;
  }

  container.innerHTML = cart.map((item) => {
    const product = getProductById(item.id);
    if (!product) return '';
    const lineTotal = (product.price * item.qty).toFixed(2);
    return `
      <div class="cart-item">
        <div class="cart-item-image">${product.name}</div>
        <div class="cart-item-details">
          <h3>${product.name}</h3>
          <p class="cart-item-price">$${product.price.toFixed(2)} &middot; ${product.type} &middot; ${product.categoryLabel}</p>
        </div>
        <div class="cart-item-qty">
          <label for="qty-${product.id}">Qty</label>
          <input type="number" id="qty-${product.id}" min="1" value="${item.qty}" data-id="${product.id}" class="qty-input">
        </div>
        <div class="cart-item-total">$${lineTotal}</div>
        <button type="button" class="cart-item-remove" data-id="${product.id}" aria-label="Remove ${product.name}">✕</button>
      </div>
    `;
  }).join('');

  const subtotal = cart.reduce((total, item) => {
    const product = getProductById(item.id);
    return product ? total + product.price * item.qty : total;
  }, 0);

  updateCartSummary(subtotal);

  container.querySelectorAll('.qty-input').forEach((input) => {
    input.addEventListener('change', (event) => {
      const id = Number(event.target.dataset.id);
      const qty = Math.max(1, Number(event.target.value) || 1);
      updateCartQty(id, qty);
      renderCartPage();
      updateCartBadges();
    });
  });

  container.querySelectorAll('.cart-item-remove').forEach((button) => {
    button.addEventListener('click', (event) => {
      removeFromCart(Number(event.currentTarget.dataset.id));
      renderCartPage();
      updateCartBadges();
    });
  });
}

function updateCartSummary(subtotal) {
  const subtotalEl = document.querySelector('#cart-subtotal');
  const deliveryEl = document.querySelector('#cart-delivery');
  const totalEl = document.querySelector('#cart-total');
  if (!subtotalEl || !deliveryEl || !totalEl) return;

  const delivery = subtotal > 0 ? 5 : 0;
  subtotalEl.textContent = `$${subtotal.toFixed(2)}`;
  deliveryEl.textContent = `$${delivery.toFixed(2)}`;
  totalEl.textContent = `$${(subtotal + delivery).toFixed(2)}`;
}

function showCartView() {
  document.querySelector('#checkout-view')?.classList.add('hidden');
  document.querySelector('#confirmation-view')?.classList.add('hidden');
  document.querySelector('#cart-view')?.classList.remove('hidden');
}

function showCheckoutView() {
  document.querySelector('#cart-view')?.classList.add('hidden');
  document.querySelector('#confirmation-view')?.classList.add('hidden');
  document.querySelector('#checkout-view')?.classList.remove('hidden');
}

function showConfirmationView() {
  document.querySelector('#cart-view')?.classList.add('hidden');
  document.querySelector('#checkout-view')?.classList.add('hidden');
  document.querySelector('#confirmation-view')?.classList.remove('hidden');
}

function proceedToCheckout() {
  const checkoutTotalEl = document.querySelector('#checkout-total');
  const cartTotalEl = document.querySelector('#cart-total');
  if (!checkoutTotalEl || !cartTotalEl) return;
  if (getCart().length === 0) return;

  checkoutTotalEl.textContent = cartTotalEl.textContent;
  showCheckoutView();
}

function wireCheckoutButton() {
  const checkoutBtn = document.querySelector('#checkout-btn');
  if (!checkoutBtn) return;

  checkoutBtn.addEventListener('click', async () => {
    if (getCart().length === 0) return;

    const { data: { user } } = await supabaseClient.auth.getUser();

    if (user) {
      proceedToCheckout();
      return;
    }

    // Not logged in - gate checkout behind the existing auth modal instead.
    // The flag survives a full-page reload (sessionStorage, not a JS
    // variable) because "Continue with Google" navigates away and back
    // rather than resolving in-page like email/password login does.
    // refreshAccountNav() (main.js) is what actually consumes this flag,
    // since it runs both right after in-page login AND on the page load
    // that follows a Google redirect - one code path handles both.
    sessionStorage.setItem('pendingCheckout', 'true');
    openAuthModal('login');
  });
}

function wireCheckoutForm() {
  const form = document.querySelector('#checkout-form');
  if (!form) return;

  document.querySelector('#checkout-back-btn')?.addEventListener('click', showCartView);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const cart = getCart();
    const items = cart.map((item) => {
      const product = getProductById(item.id);
      return { name: product.name, price: product.price, qty: item.qty };
    });

    const subtotal = items.reduce((total, item) => total + item.price * item.qty, 0);
    const deliveryFee = subtotal > 0 ? 5 : 0;
    const total = subtotal + deliveryFee;

    const orderDetails = {
      customerName: form.querySelector('#checkout-name').value,
      customerEmail: form.querySelector('#checkout-email').value,
      customerPhone: form.querySelector('#checkout-phone').value,
      deliveryAddress: form.querySelector('#checkout-address').value,
      deliveryDate: form.querySelector('#checkout-date').value,
      deliveryNotes: form.querySelector('#checkout-notes').value,
      items,
      subtotal,
      deliveryFee,
      total,
    };

    const errorEl = document.querySelector('#checkout-error');
    errorEl.classList.add('hidden');

    const submitBtn = document.querySelector('#checkout-submit-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Placing Order...';

    const { data, error } = await saveOrder(orderDetails);

    submitBtn.disabled = false;
    submitBtn.textContent = 'Place Order';

    if (error) {
      errorEl.textContent = "We couldn't place your order. Please check your details and try again.";
      errorEl.classList.remove('hidden');
      return;
    }

    // Best-effort notification email - the order is already saved and
    // confirmed at this point, so a failure here must never block or
    // undo it. Deliberately not awaited: the confirmation screen below
    // shows immediately regardless of how long the email takes.
    sendNotificationEmail('order', {
      customerName: orderDetails.customerName,
      customerEmail: orderDetails.customerEmail,
      customerPhone: orderDetails.customerPhone,
      deliveryAddress: orderDetails.deliveryAddress,
      deliveryDate: orderDetails.deliveryDate,
      total: orderDetails.total.toFixed(2),
      deliveryNotes: orderDetails.deliveryNotes,
    }).catch((emailError) => {
      console.warn('Order confirmation email failed to send (order was still saved):', emailError);
    });

    document.querySelector('#confirmation-order-id').textContent = data.id;
    document.querySelector('#confirmation-date').textContent = orderDetails.deliveryDate;
    document.querySelector('#confirmation-items').innerHTML = items.map((item) => `
      <li>
        <span>${item.name} &times; ${item.qty}</span>
        <span>$${(item.price * item.qty).toFixed(2)}</span>
      </li>
    `).join('');

    saveCart([]);
    updateCartBadges();
    renderCartPage();
    form.reset();
    showConfirmationView();
  });
}

document.addEventListener('DOMContentLoaded', () => {
  updateCartBadges();
  renderCartPage();
  wireCheckoutButton();
  wireCheckoutForm();
});
