const SUPABASE_URL = 'https://pixiidumdminvgbuaayi.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_phXyUEoq0gotGLoN5zyXIA_YRH57W2v';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const EMAIL_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/send-order-email`;

// Reused by both the checkout flow (type: 'order') and the contact form
// (type: 'contact'). Throws on failure - callers decide how to react
// (checkout treats this as best-effort and swallows the error; the
// contact form surfaces it to the user).
async function sendNotificationEmail(type, details) {
  const response = await fetch(EMAIL_FUNCTION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ type, details }),
  });

  if (!response.ok) {
    throw new Error(`send-order-email returned ${response.status}`);
  }

  return response.json();
}

// Bundle products store BOTH the real (discounted) price used everywhere
// for cart/checkout math - in `price` - AND the pre-discount `originalPrice`,
// used only for the strikethrough display. The 10% is baked in ahead of
// time, never computed live, so cart/checkout totals need no special-casing.
const PRODUCTS = [
  { id: 1, name: 'Bright Beginnings Bouquet', type: 'Flower', category: 'graduation', categoryLabel: 'Graduation', price: 42, originalPrice: null, image: 'bright-beginnings-bouquet.jpeg', description: "A fresh, uplifting bouquet bursting with bright blooms to celebrate every hard-earned milestone. A cheerful way to say congratulations." },
  { id: 2, name: 'Congrats Celebration Cake', type: 'Cake', category: 'graduation', categoryLabel: 'Graduation', price: 38, originalPrice: null, image: 'congrats-celebration-cake.jpeg', description: "A moist, beautifully finished cake made to mark the moment with something sweet. Perfect for toasting a graduate's next chapter." },
  { id: 3, name: 'Grad Day Duo', type: 'Bundle', category: 'graduation', categoryLabel: 'Graduation', price: 72, originalPrice: 80, image: 'grad-day-duo.jpeg', description: "Our Bright Beginnings Bouquet paired with the Congrats Celebration Cake, bundled together at a special price. The complete way to celebrate a graduation." },
  { id: 4, name: 'Rouge Romance Bouquet', type: 'Flower', category: 'valentines', categoryLabel: "Valentine's Day", price: 55, originalPrice: null, image: 'rouge-romance-bouquet.jpeg', description: "A rich, romantic bouquet in deep reds, designed to say everything words sometimes can't. A timeless Valentine's Day classic." },
  { id: 5, name: 'Sweetheart Cake', type: 'Cake', category: 'valentines', categoryLabel: "Valentine's Day", price: 40, originalPrice: null, image: 'sweetheart-cake.jpeg', description: "A soft, elegant cake with a touch of romance in every slice. Made for sharing with the one you love." },
  { id: 6, name: 'Love Duo', type: 'Bundle', category: 'valentines', categoryLabel: "Valentine's Day", price: 85.50, originalPrice: 95, image: 'love-duo.jpeg', description: "The Rouge Romance Bouquet and Sweetheart Cake together, at a sweet discount. A romantic pairing for Valentine's Day." },
  { id: 7, name: 'Blush Garden Bouquet', type: 'Flower', category: 'weddings', categoryLabel: 'Weddings', price: 68, originalPrice: null, image: 'blush-garden-bouquet.jpeg', description: "A soft, garden-style bouquet in blush tones, elegant enough for a bridal party or wedding centerpiece." },
  { id: 8, name: 'Tiered Elegance Cake', type: 'Cake', category: 'weddings', categoryLabel: 'Weddings', price: 60, originalPrice: null, image: 'tiered-elegance-cake.jpeg', description: "A refined, tiered cake designed to be the centerpiece of your wedding celebration, as beautiful as it is delicious." },
  { id: 9, name: 'Wedding Bliss Duo', type: 'Bundle', category: 'weddings', categoryLabel: 'Weddings', price: 115.20, originalPrice: 128, image: 'wedding-bliss-duo.jpeg', description: "The Blush Garden Bouquet and Tiered Elegance Cake together, bundled for your big day at a special price." },
  { id: 10, name: 'Seasonal Charm Bouquet', type: 'Flower', category: 'special', categoryLabel: 'Special Occasions', price: 45, originalPrice: null, image: 'seasonal-charm-bouquet.jpeg', description: "A charming seasonal bouquet featuring whatever blooms are freshest, perfect for birthdays, thank-yous, or any special occasion." },
  { id: 11, name: 'Celebration Cake', type: 'Cake', category: 'special', categoryLabel: 'Special Occasions', price: 36, originalPrice: null, image: 'celebration-cake.jpeg', description: "A simple, delicious cake for celebrating life's everyday special moments, from birthdays to just-because." },
  { id: 12, name: 'Perfect Pair Duo', type: 'Bundle', category: 'special', categoryLabel: 'Special Occasions', price: 72.90, originalPrice: 81, image: 'perfect-pair-duo.jpeg', description: "The Seasonal Charm Bouquet and Celebration Cake together, bundled at a special price for any occasion worth celebrating." },
];

function getProductById(id) {
  return PRODUCTS.find((product) => product.id === Number(id));
}

async function saveOrder(orderDetails) {
  const {
    customerName,
    customerEmail,
    customerPhone,
    deliveryAddress,
    deliveryDate,
    deliveryNotes,
    items,
    subtotal,
    deliveryFee,
    total,
  } = orderDetails;

  const orderId = crypto.randomUUID();

  const { error: orderError } = await supabaseClient
    .from('orders')
    .insert({
      id: orderId,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone,
      delivery_address: deliveryAddress,
      delivery_date: deliveryDate,
      delivery_notes: deliveryNotes,
      subtotal,
      delivery_fee: deliveryFee,
      total,
    });

  if (orderError) {
    console.error('Failed to save order:', orderError);
    return { error: orderError };
  }

  const orderItems = items.map((item) => ({
    order_id: orderId,
    product_name: item.name,
    price: item.price,
    quantity: item.qty,
  }));

  const { error: itemsError } = await supabaseClient
    .from('order_items')
    .insert(orderItems);

  if (itemsError) {
    console.error('Failed to save order items:', itemsError);
    return { error: itemsError };
  }

  return { data: { id: orderId } };
}

async function getOrders() {
  const { data, error } = await supabaseClient
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Failed to fetch orders:', error);
    return { error };
  }

  return { data };
}

async function getOrderById(id) {
  // .maybeSingle() (not .single()) so a missing/invalid id resolves to
  // data: null instead of throwing - a bad ?id= is then just "order not
  // found", not an error indistinguishable from a real failure.
  const { data, error } = await supabaseClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    console.error('Failed to fetch order:', error);
    return { error };
  }

  return { data };
}

async function updateOrderStatus(orderId, status) {
  const { data, error } = await supabaseClient
    .from('orders')
    .update({ status })
    .eq('id', orderId)
    .select()
    .single();

  if (error) {
    console.error('Failed to update order status:', error);
    return { error };
  }

  return { data };
}
