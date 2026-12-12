const API_URL = 'http://127.0.0.1:5173/api';

async function req(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, options);
  const text = await res.text();
  try {
    return { status: res.status, ok: res.ok, body: JSON.parse(text) };
  } catch {
    return { status: res.status, ok: res.ok, body: text };
  }
}

async function testFrontendIntegration() {
  console.log(`=== Testing Frontend Dev Server Integration (Vite on :5173 -> Backend on :3000) ===\n`);

  // 1. Login via frontend proxy
  const login = await req('/auth/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.test', password: 'Local-Demo-Booking-2026' }),
  });

  if (!login.ok || !login.body?.access_token) {
    console.error('Failed to login via Vite proxy:', login);
    process.exit(1);
  }

  const token = login.body.access_token;
  console.log('✓ Admin login via Vite proxy succeeded.');
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // 2. Dashboard Stats - All Periods
  const periods = ['week', 'month', 'quarter', 'year', 'all'];
  for (const p of periods) {
    const res = await req(`/admin/dashboard-stats?period=${p}&apartment_id=0`, { headers });
    if (!res.ok) {
      console.error(`✗ Failed stats for period ${p}:`, res.status, res.body);
      process.exit(1);
    }
    const d = res.body;
    console.log(`✓ Dashboard stats [${p}]:`);
    console.log(`   - Revenue: ${Number(d.revenue).toLocaleString()} VND`);
    console.log(`   - Booking Count: ${d.booking_count}`);
    console.log(`   - Occupancy: ${d.occupancy_rate}% (${d.total_rooms_count - d.vacant_rooms_count}/${d.total_rooms_count} rooms occupied)`);
    console.log(`   - Vacant: ${d.vacant_rooms_count}`);
    console.log(`   - Checkouts Today: ${d.checkouts_today?.length || 0}`);
    console.log(`   - Revenue Series Points: ${d.revenue_series?.length || 0}`);
    console.log(`   - Branch Comparison: ${d.branch_comparison?.length || 0} branches`);
  }

  // 3. Branch filter
  const branchRes = await req('/admin/dashboard-stats?period=week&apartment_id=1', { headers });
  if (branchRes.ok && branchRes.body.revenue > 0) {
    console.log(`✓ Filtered Branch 1 Stats: Revenue = ${Number(branchRes.body.revenue).toLocaleString()} VND`);
  } else {
    console.error('✗ Branch filter failed:', branchRes);
    process.exit(1);
  }

  // 4. Bookings Tabs
  for (const tab of ['confirmed', 'pending_payment', 'cancelled', 'expired']) {
    const res = await req(`/admin/bookings?tab=${tab}&limit=10`, { headers });
    if (res.ok) {
      console.log(`✓ Bookings [${tab}]: Total = ${res.body.total}`);
    } else {
      console.error(`✗ Bookings tab ${tab} failed:`, res);
      process.exit(1);
    }
  }

  // 5. Customers
  const custRes = await req('/admin/customers?limit=10', { headers });
  if (custRes.ok) {
    console.log(`✓ Customers endpoint: Total = ${custRes.body.total || custRes.body.length || 0}`);
  } else {
    console.error('✗ Customers failed:', custRes);
    process.exit(1);
  }

  console.log('\n=== All Frontend-Backend Integration Tests Passed Successfully! ===');
}

testFrontendIntegration().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
