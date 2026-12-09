import { sign } from 'hono/jwt';

const SECRET = '7e6ab96b8578b9fa1f75b6a959ea701a7a8bf95846b71306d7a25dbee99c4d84';
const BASE_URL = 'http://localhost:5173';

async function makeToken(sub, email, role) {
  const now = Math.floor(Date.now() / 1000);
  return sign(
    { sub, email, role, type: 'access', iat: now, exp: now + 3600 },
    SECRET,
    'HS256'
  );
}

async function run() {
  const userToken = await makeToken('fjdu8mnmefyqiz9peteg22tr', 'test@gmail.com', 'user');
  const otherUserToken = await makeToken('other_user_sub', 'other@example.com', 'user');
  const adminToken = await makeToken('we2z25ky158prwus8kjn66j2', 'admin@gmail.com', 'admin');

  console.log('=== TEST 1: USER THƯỜNG GỌI POST / PATCH / DELETE ENDPOINTS ADMIN MỚI (MONG ĐỢI 403) ===');

  const adminActions = [
    { method: 'POST', path: '/api/admin/categories', body: { name: 'Test', slug: 'test' } },
    { method: 'PATCH', path: '/api/admin/categories/fake-id', body: { name: 'Test 2' } },
    { method: 'DELETE', path: '/api/admin/categories/fake-id' },

    { method: 'POST', path: '/api/admin/badges', body: { name: 'HOT' } },
    { method: 'PATCH', path: '/api/admin/badges/fake-id', body: { name: 'HOT 2' } },
    { method: 'DELETE', path: '/api/admin/badges/fake-id' },

    { method: 'PATCH', path: '/api/admin/settings', body: { updates: { 'site.name': 'Hacked' } } },

    { method: 'POST', path: '/api/admin/testimonials', body: { name: 'A', content: 'C', rating: 5 } },
    { method: 'PATCH', path: '/api/admin/testimonials/fake-id', body: { name: 'B' } },
    { method: 'DELETE', path: '/api/admin/testimonials/fake-id' },

    { method: 'POST', path: '/api/admin/featured-items', body: { type: 'product', refId: 'pid' } },
    { method: 'DELETE', path: '/api/admin/featured-items/fake-id' },
  ];

  let passed403 = 0;
  for (const act of adminActions) {
    const res = await fetch(`${BASE_URL}${act.path}`, {
      method: act.method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: act.body ? JSON.stringify(act.body) : undefined,
    });
    const pass = res.status === 403;
    if (pass) passed403++;
    console.log(`${pass ? '✅ PASS' : '❌ FAIL'} [${res.status}] ${act.method} ${act.path} -> expected 403`);
  }

  console.log(`\nKết quả test 403: ${passed403}/${adminActions.length} passed.`);

  console.log('\n=== TEST 2: ĐÁNH DẤU ĐÃ ĐỌC THÔNG BÁO CỦA NGƯỜI KHÁC (MONG ĐỢI 404) ===');
  // 1. Admin creates a notification for user fjdu8mnmefyqiz9peteg22tr
  const notifCreateRes = await fetch(`${BASE_URL}/api/admin/notifications`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      userId: 'fjdu8mnmefyqiz9peteg22tr',
      type: 'order_status',
      title: 'Đơn hàng mới',
      body: 'Đơn hàng của bạn đang được xử lý',
    }),
  });

  if (notifCreateRes.status !== 201) {
    console.error('Lỗi tạo notification:', notifCreateRes.status, await notifCreateRes.text());
    return;
  }

  const createdNotif = await notifCreateRes.json();
  const notifId = createdNotif.id;
  console.log(`Đã tạo notification id: ${notifId} cho user fjdu8mnmefyqiz9peteg22tr`);

  // 2. otherUser attempts to mark this notification as read:
  const otherMarkRes = await fetch(`${BASE_URL}/api/notifications/${notifId}/read`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${otherUserToken}`,
    },
  });
  const otherMarkPass = otherMarkRes.status === 404 || otherMarkRes.status === 403;
  console.log(`${otherMarkPass ? '✅ PASS' : '❌ FAIL'} [${otherMarkRes.status}] PATCH /api/notifications/${notifId}/read (Other User) -> expected 404`);

  // 3. owner user marks their own notification as read:
  const ownerMarkRes = await fetch(`${BASE_URL}/api/notifications/${notifId}/read`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${userToken}`,
    },
  });
  console.log(`${ownerMarkRes.status === 200 ? '✅ PASS' : '❌ FAIL'} [${ownerMarkRes.status}] PATCH /api/notifications/${notifId}/read (Owner) -> expected 200`);

  console.log('\n=== HOÀN TẤT TOÀN BỘ KIỂM THỬ BỔ SUNG ===');
}

run().catch(console.error);
