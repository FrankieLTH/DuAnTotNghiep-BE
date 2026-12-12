require('dotenv').config();

const API_BASE = process.env.API_BASE || 'http://127.0.0.1:3000/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  const text = await res.text();
  try {
    return { status: res.status, ok: res.ok, data: JSON.parse(text) };
  } catch {
    return { status: res.status, ok: res.ok, data: text };
  }
}

async function verify() {
  console.log(`Connecting to backend at ${API_BASE}...`);

  // 1. Login
  const loginRes = await request('/auth/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@example.test',
      password: 'Local-Demo-Booking-2026',
    }),
  });

  if (!loginRes.ok || !loginRes.data?.access_token) {
    console.error('Login failed:', loginRes);
    process.exit(1);
  }

  const token = loginRes.data.access_token;
  console.log('Admin login successful. Token acquired.\n');

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // 2. Test Dashboard Stats for different periods
  const periods = ['week', 'month', 'quarter', 'year', 'all'];
  for (const p of periods) {
    console.log(`--- Testing Dashboard Stats: period=${p} ---`);
    const statsRes = await request(`/admin/dashboard-stats?period=${p}`, { headers });
    if (!statsRes.ok) {
      console.error(`Failed to fetch stats for period=${p}:`, statsRes);
      continue;
    }

    const s = statsRes.data;
    console.log(`Period: ${s.period}`);
    console.log(`Total Revenue: ${Number(s.revenue || 0).toLocaleString()} VND`);
    console.log(`Booking Count: ${s.booking_count}`);
    console.log(`Occupancy Rate: ${s.occupancy_rate}% (${s.total_rooms_count - s.vacant_rooms_count}/${s.total_rooms_count} occupied)`);
    console.log(`Vacant Rooms: ${s.vacant_rooms_count}`);
    console.log(`Pending Refunds: ${s.pending_refunds_count}`);
    console.log(`Upcoming Checkouts: ${s.upcoming_checkouts_count}`);
    console.log(`Checkouts Today Count: ${s.checkouts_today?.length || 0}`);
    console.log(`Revenue Series Points: ${s.revenue_series?.length || 0}`);
    console.log(`Branch Comparison Count: ${s.branch_comparison?.length || 0}`);
    if (s.branch_comparison) {
      for (const b of s.branch_comparison) {
        console.log(`  - Branch [${b.apartment_id}] ${b.name}: Rev ${Number(b.revenue || 0).toLocaleString()} VND, Bookings ${b.booking_count}, Occupancy ${b.occupancy_rate}%`);
      }
    }
    console.log('');
  }

  // 3. Test Apartment Filter
  console.log(`--- Testing Dashboard Stats: period=week & apartment_id=1 ---`);
  const aptStatsRes = await request(`/admin/dashboard-stats?period=week&apartment_id=1`, { headers });
  if (aptStatsRes.ok) {
    const s = aptStatsRes.data;
    console.log(`Filtered Branch 1 Revenue: ${Number(s.revenue || 0).toLocaleString()} VND`);
    console.log(`Filtered Branch 1 Booking Count: ${s.booking_count}`);
    console.log(`Filtered Branch 1 Occupancy Rate: ${s.occupancy_rate}%`);
    console.log(`Filtered Branch 1 Checkouts Today: ${s.checkouts_today?.length || 0}`);
  } else {
    console.error('Failed filtered stats:', aptStatsRes);
  }
  console.log('');

  // 4. Test Bookings API
  console.log(`--- Testing Admin Bookings Endpoints ---`);
  for (const tab of ['confirmed', 'pending_payment', 'cancelled', 'expired']) {
    const bRes = await request(`/admin/bookings?tab=${tab}&limit=5`, { headers });
    if (bRes.ok) {
      console.log(`Bookings Tab [${tab}]: Total = ${bRes.data?.total || 0}, Items count = ${bRes.data?.items?.length || 0}`);
      if (bRes.data?.items?.[0]) {
        const item = bRes.data.items[0];
        console.log(`  Sample: ${item.booking_code} | Guest: ${item.customer_name} | Total: ${item.total_price} | Rooms: ${item.booking_rooms?.map(r => r.room_number || 'unassigned').join(', ')}`);
      }
    } else {
      console.error(`Failed tab ${tab}:`, bRes);
    }
  }
  console.log('');

  // 5. Test Customers API
  console.log(`--- Testing Admin Customers Endpoint ---`);
  const cRes = await request('/admin/customers?limit=5', { headers });
  if (cRes.ok) {
    console.log(`Customers: Total = ${cRes.data?.total || cRes.data?.length || 0}`);
  } else {
    console.error('Failed customers:', cRes);
  }
  console.log('');

  console.log('Verification completed successfully!');
}

verify().catch((err) => {
  console.error('Verification error:', err);
  process.exit(1);
});
