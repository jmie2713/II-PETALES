II Pétales — Admin Panel
The admin dashboard manages orders for the II Pétales site.
Admin login page:
https://jmie2713.github.io/II-PETALES/admin/login.html
(replace with your actual URL once deployed)
Login credentials (demo account):

Email: 2petalesadmin@gmail.com
Password: hatethatimadeyouloveme

Pages:

login.html — admin sign-in
dashboard.html — order stats and recent-orders overview
orders.html — full order list with status filters
order.html — individual order detail
activity.html — recent admin login attempts

Security note: Access is limited to accounts in the Supabase admins table. The publishable Supabase key in js/order-data.js is public by design; data is protected server-side by Row Level Security, not by the client-side pages.
