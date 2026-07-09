function renderProductCard(product) {
  const isBundle = product.type === 'Bundle';

  const priceMarkup = isBundle
    ? `<span class="original-price">$${product.originalPrice.toFixed(2)}</span> <span class="product-price">$${product.price.toFixed(2)}</span>`
    : `<span class="product-price">$${product.price.toFixed(2)}</span>`;

  const badgeMarkup = isBundle ? '<span class="bundle-badge">10% OFF</span>' : '';

  return `
    <div class="product-card">
      ${badgeMarkup}
      <div class="product-image-wrap">
        <img src="images/${product.image}" alt="${product.name}" class="product-photo" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
        <div class="product-image-placeholder" style="display:none;">${product.name}</div>
      </div>
      <span class="product-category">${product.type} &middot; ${product.categoryLabel}</span>
      <h3>${product.name}</h3>
      <p class="product-price-line">${priceMarkup}</p>
      <a href="product.html?id=${product.id}">View</a>
    </div>
  `;
}

function initShopGrid() {
  const grid = document.querySelector('#product-grid');
  if (!grid) return;

  const occasionButtons = document.querySelectorAll('.occasion-filter-btn');
  const typeButtons = document.querySelectorAll('.type-filter-btn');

  let currentOccasion = 'all';
  let currentType = 'all';

  function renderProducts() {
    const filtered = PRODUCTS.filter((product) => {
      const occasionMatch = currentOccasion === 'all' || product.category === currentOccasion;
      const typeMatch = currentType === 'all' || product.type === currentType;
      return occasionMatch && typeMatch;
    });

    grid.innerHTML = filtered.map(renderProductCard).join('');
  }

  occasionButtons.forEach((button) => {
    button.addEventListener('click', () => {
      occasionButtons.forEach((btn) => btn.classList.remove('active'));
      button.classList.add('active');
      currentOccasion = button.dataset.occasion;
      renderProducts();
    });
  });

  typeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      typeButtons.forEach((btn) => btn.classList.remove('active'));
      button.classList.add('active');
      currentType = button.dataset.type;
      renderProducts();
    });
  });

  renderProducts();
}

function initProductDetail() {
  const container = document.querySelector('#product-detail');
  if (!container) return;

  const id = Number(new URLSearchParams(window.location.search).get('id')) || 1;
  const product = getProductById(id) || PRODUCTS[0];
  const isBundle = product.type === 'Bundle';

  const badgeMarkup = isBundle ? '<span class="bundle-badge">10% OFF</span>' : '';
  const imageEl = container.querySelector('#product-detail-image');
  imageEl.innerHTML = `
    <img src="images/${product.image}" alt="${product.name}" class="product-photo" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
    <div class="product-detail-image-fallback" style="display:none;">${product.name}</div>
    ${badgeMarkup}
  `;

  container.querySelector('#product-detail-category').textContent = `${product.type} · ${product.categoryLabel}`;
  container.querySelector('#product-detail-name').textContent = product.name;

  const priceEl = container.querySelector('#product-detail-price');
  priceEl.innerHTML = isBundle
    ? `<span class="original-price">$${product.originalPrice.toFixed(2)}</span> $${product.price.toFixed(2)}`
    : `$${product.price.toFixed(2)}`;

  container.querySelector('#product-detail-description').textContent = product.description;

  container.querySelector('#add-to-cart-btn').addEventListener('click', () => {
    const qtyInput = container.querySelector('#product-qty');
    const qty = Math.max(1, Number(qtyInput.value) || 1);
    addToCart(product.id, qty);
    updateCartBadges();
    container.querySelector('#add-to-cart-confirm').textContent = `Added ${qty} × ${product.name} to your cart.`;
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initShopGrid();
  initProductDetail();
});
