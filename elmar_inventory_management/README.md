# El Mar Resort — Inventory Management System

A responsive inventory manager built with HTML, CSS, JavaScript, Flask, and Supabase.

## Features
- Supabase email/password sign up and sign in
- Dashboard with item, unit, low-stock, and expired-item totals
- Admin-only item creation, editing, and deletion; all signed-in users can search and filter inventory
- Item UOM selection (pcs, pack, box, roll, bottle, bar, tub, can, kg, sack, tray, liter, gal, jar)
- Expiration date or N/A for non-expiring items
- Stock-in and stock-out transactions with user-selected dates
- Gasoline tank balance and added/dispensed history with a 6,000-liter capacity and low-stock alert below 1,500 liters
- Weekly stock-out charts for each of the seven resort departments
- Supplier name and sales invoice details on stock-in records
- Movement history
- Delivery tracking with item search, partial-delivery quantities, damage reasons, N/A, and notes
- Printable item-label page
- Role-based Supabase Row Level Security: users can view all inventory and movements; admins can manage them

## 1. Create and configure Supabase
1. Create a project at https://supabase.com.
2. Open **SQL Editor**, paste the contents of `supabase_schema.sql`, and run it.
   If you already set up the database, run the updated script again to add UOM, role-based access, gasoline tank history, and delivery tracking support.
3. Open **Project Settings → API** (or **Connect**) and copy the Project URL and anon/public key.
4. Open `static/app.js` and replace:
   - `YOUR_SUPABASE_URL`
   - `YOUR_SUPABASE_ANON_KEY`
5. In Supabase **Authentication → URL Configuration**, add your local URL `http://127.0.0.1:5000` to the allowed redirect URLs.
6. For a quick local test, configure email confirmation in Supabase Authentication as desired. If confirmation is enabled, users must confirm their email before signing in.

Use only the Supabase **anon/public** key in browser code. Never put a `service_role` key in this project or expose it to the browser.

## 2. Assign an administrator
1. Sign up for the account that should be the administrator.
2. In Supabase SQL Editor, replace `admin@example.com` below with that account's email and run:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users
where lower(email) = lower('admin@example.com')
on conflict (user_id) do update set role = excluded.role;
```

Accounts without an `admin` role can view all items and stock movements, but cannot add, edit, delete, stock in, or stock out. Admin roles must be assigned in Supabase; users cannot promote themselves.

## 3. Run locally
Python 3.10+ recommended.

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:5000

## 4. Deploy on Vercel
1. Push the project to a GitHub repository. Do not add a Supabase `service_role` key; only the anon/publishable key belongs in browser code.
2. In Vercel, choose **Add New → Project**, import the repository, and deploy with the detected Flask framework settings. The app entry point is `app.py`; dependencies are listed in `requirements.txt`.
3. After deployment, open the Vercel URL assigned to the project.
4. In Supabase **Authentication → URL Configuration**, set the **Site URL** to your Vercel production URL and add your production and preview Vercel URLs to the allowed redirect URLs (for example, `https://YOUR-PROJECT.vercel.app/**`).
5. Confirm the schema is applied in Supabase and promote your admin account using the SQL in **Assign an administrator**.
## Notes
- Flask serves the website; Supabase handles authentication and database operations.
- Stock movement records store the selected movement date, quantity, and the item's UOM at the time of the transaction.
- Item UOM is shown wherever quantities are displayed and automatically follows the selected item in stock-in/out forms.
- Select a department when recording a stock-out: Housekeeping, F&B, Kitchen, Admin, Front Office, Leisure, or Engineering. Weekly dashboard charts summarize stock-out quantities for the last eight weeks.
- The app updates item quantities when stock is moved. For production use with multiple simultaneous users, consider moving the stock adjustment and movement insert into a single PostgreSQL function/transaction to guarantee atomicity.
- Add HTTPS and configure production redirect URLs before deployment.


## Branding
The supplied El Mar Resort logo is stored at `static/assets/elmar-logo.webp`.
