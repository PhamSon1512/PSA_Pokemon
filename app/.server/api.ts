import { OpenAPIHono } from '@hono/zod-openapi';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import { effectiveRole, isAdminRole } from '~/lib/roles';
import {
  auditLogs,
  badges,
  cards,
  categories,
  featuredItems,
  gradingEvents,
  gradingItems,
  gradingSubmissions,
  media,
  notifications,
  orderEvents,
  orderItems,
  orders,
  paymentAccounts,
  permissions,
  posts,
  productBadgeAssignments,
  products,
  productVariants,
  rolePermissions,
  roles,
  schemaRelations,
  settings,
  testimonials,
  users,
} from '~/models';
import {
  adminAssignRolePermissionRoute,
  adminCreateRoleRoute,
  adminDeleteRoleRoute,
  adminGetRolePermissionsRoute,
  adminListAuditLogsRoute,
  adminListPermissionsRoute,
  adminListRolesRoute,
  adminListUsersEnterpriseRoute,
  adminRevokeRolePermissionRoute,
  adminToggleUserLockRoute,
  adminUpdateUserRoleRoute,
} from '~/openapi/admin-enterprise.openapi';
import { authLoginRoute, authRegisterRoute, changePasswordRoute, updateMeRoute } from '~/openapi/auth-users.openapi';
import {
  adminCreateBadgeRoute,
  adminDeleteBadgeRoute,
  adminGetBadgeRoute,
  adminListBadgesRoute,
  adminUpdateBadgeRoute,
} from '~/openapi/badges.openapi';
import {
  adminCreateCardRoute,
  adminDeleteCardRoute,
  adminListCardsRoute,
  adminUpdateCardRoute,
  getPublicCardByCertRoute,
  searchPublicCardsRoute,
} from '~/openapi/cards.openapi';
import {
  adminCreateCategoryRoute,
  adminDeleteCategoryRoute,
  adminGetCategoryRoute,
  adminListCategoriesRoute,
  adminUpdateCategoryRoute,
} from '~/openapi/categories.openapi';
import {
  adminCreateFeaturedItemRoute,
  adminDeleteFeaturedItemRoute,
  adminListFeaturedItemsRoute,
  adminReorderFeaturedItemsRoute,
  getPublicFeaturedItemsRoute,
} from '~/openapi/featured-items.openapi';
import {
  adminCertifyGradingRoute,
  adminGetGradingSubmissionRoute,
  adminListGradingSubmissionsRoute,
  adminSetGradingFeeRoute,
  adminSetGradingItemGradeRoute,
  adminUpdateGradingStatusRoute,
  cancelGradingSubmissionRoute,
  createGradingSubmissionRoute,
  getMyGradingSubmissionRoute,
  listMyGradingSubmissionsRoute,
  submitGradingSubmissionRoute,
} from '~/openapi/grading.openapi';
// ========================
// CATEGORIES
// ========================

import { deleteMediaRoute, getMediaRoute, listMediaRoute, updateMediaRoute, uploadMediaRoute } from '~/openapi/media.openapi';
import {
  adminAddCardRoute,
  adminCreatePackRoute,
  adminDeleteCardRoute as adminDeleteMysteryCardRoute,
  adminDeletePackRoute,
  adminGetPackRoute,
  adminListDeliveriesRoute,
  adminListPacksRoute,
  adminListPullsRoute,
  adminSetWeightsRoute,
  adminUpdateDeliveryRoute,
  adminUpdateCardRoute as adminUpdateMysteryCardRoute,
  adminUpdatePackRoute,
  cancelMyDeliveryRoute,
  createDeliveryRoute,
  getPublicPackRoute,
  listMyCollectionRoute,
  listMyDeliveriesRoute,
  listMyPullsRoute,
  listPublicPacksRoute,
  openPackRoute,
} from '~/openapi/mystery.openapi';
import {
  adminSendNotificationRoute,
  listNotificationsRoute,
  markAllNotificationsReadRoute,
  markNotificationReadRoute,
} from '~/openapi/notifications.openapi';
import {
  adminGetOrderRoute,
  adminListOrdersRoute,
  adminUpdateOrderStatusRoute,
  adminVerifyPaymentRoute,
  cancelMyOrderRoute,
  createOrderRoute,
  getOrderDetailRoute,
  listMyOrdersRoute,
  submitPaymentProofRoute,
} from '~/openapi/orders.openapi';
import {
  adminCreatePaymentAccountRoute,
  adminDeletePaymentAccountRoute,
  adminListPaymentAccountsRoute,
  adminUpdatePaymentAccountRoute,
  getDefaultPaymentAccountRoute,
} from '~/openapi/payment-accounts.openapi';
import {
  adminCreatePostRoute,
  adminDeletePostRoute,
  adminListPostsRoute,
  adminUpdatePostRoute,
  getPublicPostBySlugRoute,
  getPublicPostsRoute,
} from '~/openapi/posts.openapi';
import {
  adminCreateProductRoute,
  adminDeleteProductRoute,
  adminListProductsRoute,
  adminUpdateProductRoute,
  getPublicProductBySlugRoute,
  getPublicProductsRoute,
} from '~/openapi/products.openapi';
import { getRelatedProductsRoute, globalSearchRoute } from '~/openapi/search.openapi';
import { adminGetSettingsRoute, adminInvalidateSettingsCacheRoute, adminUpdateSettingsRoute } from '~/openapi/settings.openapi';
import {
  adminCreateTestimonialRoute,
  adminDeleteTestimonialRoute,
  adminListTestimonialsRoute,
  adminReorderTestimonialsRoute,
  adminUpdateTestimonialRoute,
  getPublicTestimonialsRoute,
} from '~/openapi/testimonials.openapi';
import {
  adminApproveTopupRoute,
  adminListTopupsRoute,
  adminRejectTopupRoute,
  cancelTopupRoute,
  confirmTopupRoute,
  createTopupRoute,
  getMyTopupRoute,
  getMyWalletRoute,
  listMyTopupsRoute,
  listMyWalletTransactionsRoute,
  payGradingWithWalletRoute,
  payOrderWithWalletRoute,
} from '~/openapi/wallet.openapi';
import { AuthorizationError, NotFoundError, ValidationError } from './errors';
import { getFeatures } from './features';
import { requireAuthSession, requireSuperadmin } from './guard';
import { verifyImage } from './image-sniff';
import { verifyJwt } from './jwt';
import { adminEmail, mailEnabled, mailOrigin, sendMail } from './mail';
import { deliveryAdminMail, passwordChangedMail, passwordResetMail, topupAdminMail, verificationCodeMail } from './mail-templates';
import { enforce, ensurePolicies, normaliseResource } from './rbac';
import { listAuditLogs, recordAuditLog } from './services/audit-log.service';
import { changeMyPassword, login, refreshAccessToken, register, updateMyProfile } from './services/auth.service';
import { createBadge, deleteBadge, getBadgeById, listBadges, updateBadge } from './services/badge.service';
import { createCard, deleteCard, getCardByCertNumber, listAdminCards, searchCards, updateCard } from './services/card.service';
import { createCategory, deleteCategory, getCategoryById, listCategories, updateCategory } from './services/category.service';
import {
  CODE_TTL_MINUTES,
  findUnverifiedUser,
  issueVerificationCode,
  RESEND_COOLDOWN_SECONDS,
  verifyEmailCode,
} from './services/email-verification.service';
import { createFeaturedItem, deleteFeaturedItem, listFeaturedItems, reorderFeaturedItems } from './services/featured-item.service';
import {
  cancelGradingSubmission,
  certifyGradingSubmission,
  createGradingSubmission,
  getSubmissionDetail,
  listAdminSubmissions,
  listUserSubmissions,
  setGradingFee,
  setGradingItemGrade,
  submitGradingSubmission,
  updateGradingStatus,
} from './services/grading.service';
import { deleteMedia, getMediaById, listMedia, uploadMedia } from './services/media.service';
import * as mystery from './services/mystery.service';
import {
  createNotification,
  listUserNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from './services/notification.service';
import {
  createOrder,
  getOrderDetail,
  listAdminOrders,
  listUserOrders,
  submitPaymentProof,
  updateOrderStatus,
  verifyOrderPayment,
} from './services/order.service';
import {
  checkResetToken,
  issuePasswordReset,
  RESET_COOLDOWN_SECONDS,
  RESET_TTL_MINUTES,
  resetPasswordWithToken,
} from './services/password-reset.service';
import {
  createPaymentAccount,
  deletePaymentAccount,
  getDefaultPaymentAccount,
  listPaymentAccounts,
  updatePaymentAccount,
} from './services/payment-account.service';
import { assignPermission, getRolePermissions, listPermissions, revokePermission } from './services/permission.service';
import { createPost, deletePost, getPostBySlug, getPublicPosts, listAdminPosts, updatePost } from './services/post.service';
import {
  createProduct,
  deleteProduct,
  getProductBySlug,
  getPublicProducts,
  getRelatedProducts,
  listAdminProducts,
  updateProduct,
} from './services/product.service';
import { createRole, deleteRole, listRoles } from './services/role.service';
import { globalSearch } from './services/search.service';
import { getSiteSettings, invalidateSettingsCache, isSystemSettingKey, updateSettingsMap } from './services/settings.service';
import {
  createTestimonial,
  deleteTestimonial,
  listAdminTestimonials,
  listVisibleTestimonials,
  reorderTestimonials,
  updateTestimonial,
} from './services/testimonial.service';
import { listUsers, setUserLockStatus, updateUser } from './services/user.service';
import {
  adminListTopups,
  approveTopup,
  cancelMyTopup,
  confirmTopupTransferred,
  createTopup,
  getMyTopup,
  getWalletBalance,
  getWalletConfig,
  listMyTopups,
  listMyWalletTransactions,
  payGradingFeeWithWallet,
  payOrderWithWallet,
  rejectTopup,
} from './services/wallet.service';
import { parseCookie, REFRESH_TOKEN_COOKIE, TOKEN_COOKIE } from './session';

async function getUserIdFromCookie(c: any) {
  try {
    const cookieHeader = c.req.header('cookie');
    const token = parseCookie(cookieHeader, TOKEN_COOKIE);
    if (token) {
      const payload = await verifyJwt(token, c.env.JWT_SECRET, 'access');
      return payload.sub;
    }
  } catch (err) {}
  return null; // fallback
}

const schema = {
  users,
  media,
  roles,
  permissions,
  rolePermissions,
  settings,
  schemaRelations,
  cards,
  products,
  productBadgeAssignments,
  orders,
  orderItems,
  orderEvents,
  paymentAccounts,
  productVariants,
  gradingSubmissions,
  gradingItems,
  gradingEvents,
  auditLogs,
  posts,
  categories,
  badges,
  testimonials,
  featuredItems,
  notifications,
};

// Extract Cloudflare Environment Bindings from Remix AppLoadContext
export type Env = {
  Bindings: CloudflareBindings;
  Variables: {
    userId: string;
    userRole: string;
  };
};

export const api = new OpenAPIHono<Env>({
  // Validation failures: return the first human-readable message only, never the raw Zod dump.
  defaultHook: (result, c) => {
    if (!result.success) {
      const issue = (result.error as any)?.issues?.[0];
      const field = Array.isArray(issue?.path) ? issue.path.join('.') : undefined;
      return c.json({ error: { code: 'VALIDATION_FAILED', message: issue?.message || 'Dữ liệu không hợp lệ', field } }, 400);
    }
  },
}).basePath('/api');

/** Only operational (4xx) errors expose their message; anything else is logged server-side and masked. */
function toErrorResponse(err: any): { status: number; body: { error: string; code?: string; field?: string } } {
  const status = typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
  const field = status !== 500 && typeof err?.context?.field === 'string' ? err.context.field : undefined;
  return {
    status,
    body: {
      error: status === 500 ? 'Internal Server Error' : String(err.message),
      ...(err?.code ? { code: String(err.code) } : {}),
      ...(field ? { field } : {}),
    },
  };
}

/** Name / email / phone of the account, for admin alert mails. */
async function customerOf(db: any, userId: string) {
  const [u] = await db
    .select({ name: schema.users.name, email: schema.users.email, phone: schema.users.phone })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  return u ?? { name: 'Không rõ', email: '', phone: '' };
}

/** Mail a fresh sign-up code unless one went out under a minute ago. Returns seconds until the next resend. */
async function sendSignupCode(
  c: { env: CloudflareBindings; req: { url: string } },
  db: any,
  user: { id: string; email: string; name: string },
): Promise<number> {
  const { code, retryAfter } = await issueVerificationCode(db, user.id);
  if (code) {
    await sendMail(
      c.env,
      user.email,
      verificationCodeMail({ origin: mailOrigin(c.env, c.req.url), name: user.name, code, minutes: CODE_TTL_MINUTES }),
    );
  }
  return retryAfter;
}

api.onError((err, c) => {
  console.error('HONO ERROR:', err);
  const { status, body } = toErrorResponse(err);
  return c.json(body, status as 400);
});

/**
 * Auth + RBAC guard. Reads the access token from the `token` cookie (SSR / browser)
 * or `Authorization: Bearer` (xior client), verifies it, then checks the role against
 * the RBAC policy for the request path/method. Any JWT failure → 401, policy denial → 403.
 */
const requireApiAccess = createMiddleware<Env>(async (c, next) => {
  const token =
    parseCookie(c.req.header('cookie') ?? null, TOKEN_COOKIE) ??
    (c.req.header('authorization')?.startsWith('Bearer ') ? c.req.header('authorization')!.slice(7) : undefined);
  if (!token) return c.json({ error: 'Unauthorized' }, 401);

  let payload: Awaited<ReturnType<typeof verifyJwt>>;
  try {
    payload = await verifyJwt(token, c.env.JWT_SECRET, 'access');
  } catch {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  // Role/status from the DB, not the JWT: a demoted or locked account loses access immediately.
  const [row] = await db
    .select({ role: users.role, status: users.status, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, payload.sub))
    .limit(1);
  const role = effectiveRole(row);
  if (!role) return c.json({ error: 'Unauthorized' }, 401);
  await ensurePolicies(db as any);
  const resource = normaliseResource(new URL(c.req.url).pathname);
  if (!enforce(role, resource, c.req.method.toUpperCase())) {
    return c.json({ error: 'Forbidden' }, 403);
  }

  c.set('userId', payload.sub);
  c.set('userRole', role);
  await next();
});

const requireAuthUser = createMiddleware<Env>(async (c, next) => {
  // HttpOnly `token` cookie (browser), or Bearer for non-browser API clients.
  const token =
    parseCookie(c.req.header('cookie') ?? null, TOKEN_COOKIE) ??
    (c.req.header('authorization')?.startsWith('Bearer ') ? c.req.header('authorization')!.slice(7) : undefined);
  if (!token) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  let payload: Awaited<ReturnType<typeof verifyJwt>>;
  try {
    payload = await verifyJwt(token, c.env.JWT_SECRET, 'access');
  } catch {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  // Status/role from the DB (1 primary-key read): a locked, deleted or demoted account stops at once,
  // instead of keeping wallet/pack/order access until its access token expires.
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const [row] = await db
    .select({ role: users.role, status: users.status, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, payload.sub))
    .limit(1);
  const role = effectiveRole(row);
  if (!role) return c.json({ error: 'Unauthorized' }, 401);
  c.set('userId', payload.sub);
  c.set('userRole', role);
  await next();
});

function createAuthRateLimit(scope: string) {
  return createMiddleware<Env>(async (c, next) => {
    const limiter = (c.env as any)?.API_RATE_LIMITER;
    if (limiter) {
      const ip = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'unknown';
      const { success } = await limiter.limit({ key: `auth:${scope}:${ip}` });
      if (!success) return c.json({ error: 'Too many requests' }, 429);
    }
    return next();
  });
}

/** Per-user limiter (runs after requireAuthUser), shares the auth limiter binding. */
function createUserRateLimit(scope: string) {
  return createMiddleware<Env>(async (c, next) => {
    const limiter = (c.env as any)?.API_RATE_LIMITER;
    if (limiter) {
      const { success } = await limiter.limit({ key: `auth:${scope}:${c.get('userId')}` });
      if (!success) return c.json({ error: 'Too many requests' }, 429);
    }
    return next();
  });
}

// Registration order matters in Hono: guards must be declared BEFORE the route handlers below.
api.use('/auth/login', createAuthRateLimit('login'));
// Stricter login limiter, per IP and per account: slows password guessing even across many IPs.
api.use('/auth/login', async (c, next) => {
  const limiter = (c.env as any)?.LOGIN_RATE_LIMITER;
  if (limiter && c.req.method === 'POST') {
    const ip = c.req.header('cf-connecting-ip') || 'unknown';
    const body = (await c.req.raw
      .clone()
      .json()
      .catch(() => null)) as { email?: unknown } | null;
    const account = typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';
    const checks = [limiter.limit({ key: `ip:${ip}` }), account ? limiter.limit({ key: `acct:${account}` }) : null];
    const results = await Promise.all(checks.filter(Boolean));
    if (results.some((r: any) => !r.success)) {
      return c.json(
        { error: { code: 'RATE_LIMITED', message: 'Bạn đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 1 phút.' } },
        429,
      );
    }
  }
  return next();
});
api.use('/auth/register', createAuthRateLimit('register'));
api.use('/auth/verify-email', createAuthRateLimit('verify-email'));
api.use('/auth/resend-code', createAuthRateLimit('resend-code'));
api.use('/auth/refresh', createAuthRateLimit('refresh'));
api.use('/auth/forgot-password', createAuthRateLimit('forgot-password'));
api.use('/auth/reset-password', createAuthRateLimit('reset-password'));
api.use('/admin/*', requireApiAccess);
// Every successful admin write through the API leaves an audit entry (payment accounts, order payment,
// settings, notifications, product deletes… had none). Written after the response, never blocks it.
api.use('/admin/*', async (c, next) => {
  await next();
  const method = c.req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || c.res.status >= 400) return;
  const path = new URL(c.req.url).pathname.replace(/^\/api/, '');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const write = recordAuditLog(db, {
    actorId: c.get('userId') ?? null,
    action: `api.${method.toLowerCase()}`,
    resource: path.split('/')[2] ?? 'admin',
    resourceId: path.split('/')[3] ?? null,
    summary: `${method} ${path}`,
    ip: c.req.header('cf-connecting-ip') ?? null,
  });
  try {
    c.executionCtx.waitUntil(write);
  } catch {
    await write; // no execution context (tests)
  }
});
// Superadmin-only areas (spec 5.4 §3): admins keep the RBAC wildcard, so this is a hard check on the DB role.
const requireSuperadminApi = createMiddleware<Env>(async (c, next) => {
  try {
    await requireSuperadmin(drizzle(c.env.DB, { schema, relations: schemaRelations }), { id: c.get('userId') });
  } catch {
    return c.json({ error: 'Chỉ quản trị hệ thống được thực hiện thao tác này', code: 'FORBIDDEN' }, 403);
  }
  return next();
});
for (const path of [
  '/admin/roles',
  '/admin/roles/*',
  '/admin/permissions',
  '/admin/permissions/*',
  '/admin/audit-logs',
  '/admin/audit-logs/*',
  '/admin/system',
  '/admin/system/*',
]) {
  api.use(path, requireSuperadminApi);
}
api.patch('/auth/me', requireAuthUser);
api.post('/auth/change-password', requireAuthUser);
api.post('/auth/me/avatar', requireAuthUser);
api.post('/auth/me/avatar', createUserRateLimit('avatar'));
api.post('/auth/change-password', createUserRateLimit('pwchange'));
api.use('/orders', requireAuthUser);
api.use('/orders/*', requireAuthUser);
api.use('/grading/*', requireAuthUser);
// Global search only returns public data (active products, published posts, public certificates),
// so guests may use it too. Abuse is bounded by the per-IP rate limit in the handler.
api.use('/notifications', requireAuthUser);
api.use('/notifications/*', requireAuthUser);
api.use('/wallet', requireAuthUser);
api.use('/wallet/*', requireAuthUser);
api.post('/wallet/topups', createAuthRateLimit('wallet-topup'));
// Feature flags (superadmin system page): switched off → the write is refused, not just hidden.
function requireFeatureApi(feature: 'shop' | 'grading' | 'mysteryOpen', message: string) {
  return createMiddleware<Env>(async (c, next) => {
    const features = await getFeatures(drizzle(c.env.DB, { schema, relations: schemaRelations }) as any);
    if (!features[feature]) return c.json({ error: message, code: 'FEATURE_DISABLED' }, 403);
    return next();
  });
}
api.post('/orders', requireFeatureApi('shop', 'Cửa hàng đang tạm ngưng nhận đơn'));
api.post('/grading/submissions', requireFeatureApi('grading', 'Dịch vụ thẩm định đang tạm ngưng nhận hồ sơ'));
api.post('/grading/submissions/:id/submit', requireFeatureApi('grading', 'Dịch vụ thẩm định đang tạm ngưng nhận hồ sơ'));
api.post('/mystery/packs/:id/open', requireFeatureApi('mysteryOpen', 'VCA đang tạm ngưng mở túi, bạn quay lại sau nhé'));
api.post('/mystery/packs/:id/open', requireAuthUser);
api.post('/mystery/packs/:id/open', createAuthRateLimit('mystery-open'));
api.use('/mystery/collection', requireAuthUser);
api.use('/mystery/pulls', requireAuthUser);
api.use('/mystery/deliveries', requireAuthUser);
api.use('/mystery/deliveries/*', requireAuthUser);
api.use('/media', requireApiAccess);
api.use('/media/*', async (c, next) => {
  // Static file serving stays public (R2 dev proxy)
  if (c.req.path.startsWith('/api/media/files/')) return next();
  return requireApiAccess(c, next);
});

// R2 may not be bound yet (temporary deploy without storage): image endpoints answer 503 instead of crashing.
const requireStorage = createMiddleware<Env>(async (c, next) => {
  if (!(c.env as any).STORAGE) {
    return c.json(
      { error: { code: 'STORAGE_NOT_CONFIGURED', message: 'Chưa cấu hình kho lưu trữ ảnh (R2). Tạm thời chưa tải ảnh lên được.' } },
      503,
    );
  }
  return next();
});
api.use('/media', requireStorage);
api.use('/media/*', requireStorage);
api.post('/auth/me/avatar', requireStorage);

api.openapi(authLoginRoute, async (c) => {
  const { email, password } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  try {
    const jwtSecret = c.env.JWT_SECRET;
    let result;
    try {
      result = await login(db, jwtSecret, email, password);
    } catch (err: any) {
      // Right password, email not confirmed yet: send a code now so the verify screen is ready to use.
      if (err?.code !== 'EMAIL_NOT_VERIFIED') throw err;
      const u = err.context as { userId: string; email: string; name: string };
      const retryAfter = await sendSignupCode(c, db, { id: u.userId, email: u.email, name: u.name });
      return c.json({ error: String(err.message), code: 'EMAIL_NOT_VERIFIED', email: u.email, retryAfter }, 403);
    }

    const { buildAuthCookies } = await import('./session');
    const cookies = buildAuthCookies(result.token, result.refreshToken);
    cookies.forEach((cookieStr) => c.header('Set-Cookie', cookieStr, { append: true }));

    // Tokens travel only in HttpOnly cookies, never in the body where page scripts could read them.
    return c.json({ user: result.user }, 200);
  } catch (err: any) {
    console.error('LOGIN ERROR:', err);
    const { status, body } = toErrorResponse(err);
    return c.json(body, status as 500);
  }
});

// Silent refresh for the browser client: rotates both HttpOnly cookies from the refresh cookie.
api.post('/auth/refresh', async (c) => {
  const refresh = parseCookie(c.req.header('cookie') ?? null, REFRESH_TOKEN_COOKIE);
  if (!refresh) return c.json({ error: 'Unauthorized' }, 401);
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  try {
    const tokens = await refreshAccessToken(db, c.env.JWT_SECRET, refresh);
    const { buildAuthCookies } = await import('./session');
    buildAuthCookies(tokens.token, tokens.refreshToken).forEach((cookieStr) => c.header('Set-Cookie', cookieStr, { append: true }));
    return c.json({ success: true }, 200);
  } catch {
    return c.json({ error: 'Unauthorized' }, 401);
  }
});

// ─── Email verification (6-digit code mailed at sign-up) ─────────────────────
const emailOnly = z.object({ email: z.string().trim().email().max(120) });
const verifyBody = emailOnly.extend({ code: z.string().trim().min(1).max(12) });

api.post('/auth/verify-email', async (c) => {
  const parsed = verifyBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Nhập email và mã 6 số', code: 'VALIDATION_FAILED' }, 400);
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  try {
    const result = await verifyEmailCode(db as any, c.env.JWT_SECRET, parsed.data.email, parsed.data.code);
    const { buildAuthCookies } = await import('./session');
    buildAuthCookies(result.token, result.refreshToken).forEach((cookieStr) => c.header('Set-Cookie', cookieStr, { append: true }));
    return c.json({ user: result.user }, 200);
  } catch (err: any) {
    const { status, body } = toErrorResponse(err);
    return c.json(body, status as 400);
  }
});

// Same answer whether or not the email has a pending account: the endpoint can't be used to probe accounts.
api.post('/auth/resend-code', async (c) => {
  const parsed = emailOnly.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Email không hợp lệ', code: 'VALIDATION_FAILED' }, 400);
  if (!mailEnabled(c.env)) return c.json({ error: 'Hệ thống chưa bật gửi email', code: 'MAIL_DISABLED' }, 503);
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const user = await findUnverifiedUser(db as any, parsed.data.email);
  const retryAfter = user ? await sendSignupCode(c, db, user) : RESEND_COOLDOWN_SECONDS;
  return c.json({ ok: true as const, retryAfter }, 200);
});

// ─── Forgot password (link mailed, 30 minutes, single use) ─────────────────────
/** Mail and other follow-ups after the response, so the answer time never depends on them. */
function runInBackground(c: { executionCtx: { waitUntil(p: Promise<unknown>): void } }, work: Promise<unknown>) {
  try {
    c.executionCtx.waitUntil(work);
  } catch {
    void work; // no execution context (tests)
  }
}

const forgotBody = z.object({ email: z.string().trim().min(3).max(254) });
const newPassword = z
  .string()
  .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
  .max(128, 'Mật khẩu tối đa 128 ký tự')
  .regex(/[a-z]/, 'Mật khẩu cần ít nhất 1 chữ thường')
  .regex(/[A-Z]/, 'Mật khẩu cần ít nhất 1 chữ hoa');
const resetBody = z
  .object({ token: z.string().min(1).max(128), password: newPassword, confirmPassword: z.string().max(128) })
  .refine((v) => v.password === v.confirmPassword, { message: 'Mật khẩu nhập lại không khớp', path: ['confirmPassword'] });

// Same answer whether or not the account exists: the endpoint can't be used to find out who has one.
api.post('/auth/forgot-password', async (c) => {
  const parsed = forgotBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json({ error: 'Nhập email hoặc số điện thoại đã đăng ký', code: 'VALIDATION_FAILED', field: 'email' }, 400);
  if (!mailEnabled(c.env)) {
    return c.json({ error: 'Hệ thống tạm chưa gửi được email. Liên hệ VCA để được hỗ trợ', code: 'MAIL_DISABLED' }, 503);
  }
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const issued = await issuePasswordReset(db as any, parsed.data.email);
  if (issued?.token) {
    const origin = mailOrigin(c.env, c.req.url);
    runInBackground(
      c,
      sendMail(
        c.env,
        issued.user.email,
        passwordResetMail({
          origin,
          name: issued.user.name,
          link: `${origin}/dat-lai-mat-khau?token=${issued.token}`,
          minutes: RESET_TTL_MINUTES,
          requestedAt: new Date(),
        }),
      ),
    );
  }
  return c.json({ ok: true as const, retryAfter: issued?.retryAfter ?? RESET_COOLDOWN_SECONDS }, 200);
});

// The reset page asks first, so an expired link shows "request a new one" instead of a form that fails.
api.get('/auth/reset-password', async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const found = await checkResetToken(db as any, c.req.query('token') ?? '');
  return c.json(found ? { valid: true as const, email: found.email } : { valid: false as const }, 200);
});

api.post('/auth/reset-password', async (c) => {
  const parsed = resetBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return c.json(
      { error: issue?.message || 'Dữ liệu không hợp lệ', code: 'VALIDATION_FAILED', field: issue?.path?.join('.') || undefined },
      400,
    );
  }
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  try {
    const user = await resetPasswordWithToken(db as any, parsed.data.token, parsed.data.password);
    await recordAuditLog(db, {
      actorId: user.id,
      action: 'PASSWORD_RESET',
      resource: 'users',
      resourceId: user.id,
      summary: 'Đặt lại mật khẩu qua liên kết email',
      ip: c.req.header('cf-connecting-ip') ?? null,
    });
    runInBackground(
      c,
      sendMail(
        c.env,
        user.email,
        passwordChangedMail({
          origin: mailOrigin(c.env, c.req.url),
          name: user.name,
          changedAt: new Date(),
          via: 'reset',
          signedOutEverywhere: true,
        }),
      ),
    );
    return c.json({ ok: true as const }, 200);
  } catch (err: any) {
    const { status, body } = toErrorResponse(err);
    return c.json(body, status as 400);
  }
});

api.openapi(authRegisterRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const jwtSecret = c.env.JWT_SECRET;

  try {
    // No mail configured → nobody could receive a code, so the account is active at once (as before).
    const requireEmailVerification = mailEnabled(c.env);
    const result = await register(db, jwtSecret, input, { requireEmailVerification });
    if (!requireEmailVerification) return c.json({ ...result.user, verificationRequired: false }, 201);
    const retryAfter = await sendSignupCode(c, db, {
      id: result.user.id,
      email: result.user.email,
      name: (input as { name: string }).name,
    });
    return c.json({ ...result.user, verificationRequired: true, retryAfter }, 201);
  } catch (err: any) {
    console.error('REGISTER ERROR:', err);
    // toErrorResponse hides internal (D1/SQL) messages on 5xx; validation messages still reach the user.
    const { status, body } = toErrorResponse(err);
    return c.json(body, status as 400);
  }
});

api.openapi(updateMeRoute, async (c) => {
  // valid() is typed `unknown` project-wide (zod-openapi/zod v4 mismatch); the schema already ran.
  const input = c.req.valid('json') as { name: string; detailedAddress?: string; avatar?: string };
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const profile = await updateMyProfile(db, c.get('userId'), input);
  return c.json(profile, 200);
});

api.openapi(changePasswordRoute, async (c) => {
  const { currentPassword, newPassword } = c.req.valid('json') as { currentPassword: string; newPassword: string };
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const userId = c.get('userId');
  const tokens = await changeMyPassword(db, c.env.JWT_SECRET, userId, currentPassword, newPassword);
  const { buildAuthCookies } = await import('./session');
  buildAuthCookies(tokens.token, tokens.refreshToken).forEach((cookieStr) => c.header('Set-Cookie', cookieStr, { append: true }));
  await recordAuditLog(db, {
    actorId: userId,
    action: 'PASSWORD_CHANGED',
    resource: 'users',
    resourceId: userId,
    summary: 'Người dùng tự đổi mật khẩu',
    ip: c.req.header('cf-connecting-ip') ?? null,
  });
  const me = await customerOf(db, userId);
  if (me.email) {
    runInBackground(
      c,
      sendMail(
        c.env,
        me.email,
        passwordChangedMail({
          origin: mailOrigin(c.env, c.req.url),
          name: me.name,
          changedAt: new Date(),
          via: 'account',
          signedOutEverywhere: true,
        }),
      ),
    );
  }
  return c.json({ ok: true as const }, 200);
});

// Own avatar upload. Users have no /api/media permission (that library is admin-only), so this
// writes straight to R2 under avatars/ with a tight type/size allow-list (no SVG: it can carry script).
const AVATAR_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
api.post('/auth/me/avatar', async (c) => {
  const body = await c.req.parseBody();
  const file = body['file'];
  if (!(file instanceof File)) {
    return c.json({ error: { code: 'VALIDATION_FAILED', message: 'Vui lòng chọn một ảnh', field: 'avatar' } }, 400);
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return c.json({ error: { code: 'VALIDATION_FAILED', message: 'Ảnh tối đa 2MB', field: 'avatar' } }, 400);
  }
  const bytes = await file.arrayBuffer();
  const image = verifyImage(bytes, Object.keys(AVATAR_TYPES));
  if (!image) {
    return c.json({ error: { code: 'VALIDATION_FAILED', message: 'Chỉ nhận ảnh JPG, PNG hoặc WEBP', field: 'avatar' } }, 400);
  }
  const userId = c.get('userId');
  const key = `avatars/${userId}-${Date.now().toString(36)}.${image.ext}`;
  await c.env.STORAGE.put(key, bytes, { httpMetadata: { contentType: image.type } });
  const base = getR2Url(c);
  if (!/^https?:\/\//i.test(base)) return c.json({ error: 'Storage URL is not configured' }, 500);
  return c.json({ url: `${base}/${key}` }, 201);
});

// ========================
// PUBLIC CARDS
// ========================
// Registered before /public/cards/:certNumber, otherwise "search" is taken as a cert number.
api.openapi(searchPublicCardsRoute, async (c) => {
  const { q } = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await searchCards(db, q);
  return c.json(results, 200);
});

api.openapi(getPublicCardByCertRoute, async (c) => {
  const { certNumber } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const card = await getCardByCertNumber(db, certNumber);
  if (!card) return c.json({ error: 'Not found' }, 404);
  return c.json(card, 200);
});

// ========================
// ADMIN CARDS
// ========================
api.openapi(adminListCardsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const { items, nextCursor } = await listAdminCards(db, {
    limit: Number(c.req.query('limit')) || undefined,
    cursor: c.req.query('cursor'),
  });
  if (nextCursor) c.header('X-Next-Cursor', nextCursor);
  return c.json(items, 200);
});

api.openapi(adminCreateCardRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const card = await createCard(db, input, c.get('userId'));
  return c.json(card, 201);
});

// ========================
// MEDIA
// ========================
function getR2Url(c: any) {
  const origin = new URL(c.req.url).origin;
  if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
    return `${origin}/api/media/files`;
  }
  return c.env.R2_PUBLIC_URL || '';
}

api.get('/media/files/*', async (c) => {
  const key = c.req.path.replace('/api/media/files/', '');
  const object = await c.env.STORAGE.get(key);
  if (!object) return c.notFound();

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);

  return new Response(object.body as any, { headers });
});

api.openapi(uploadMediaRoute, async (c) => {
  const input = c.req.valid('form');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await uploadMedia(db, c.env.STORAGE, getR2Url(c), {
    file: input.file,
    title: input.title,
    description: input.description,
    uploadedBy: await getUserIdFromCookie(c),
  });
  return c.json(result as any, 201);
});

api.openapi(listMediaRoute, async (c) => {
  const { page, limit } = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await listMedia(db, getR2Url(c), { limit, offset: (page - 1) * limit });
  return c.json({ ...result, page, limit, totalPages: Math.ceil(result.total / limit) }, 200);
});

api.openapi(getMediaRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getMediaById(db, getR2Url(c), id);
  return c.json(result, 200);
});

api.openapi(deleteMediaRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deleteMedia(db, c.env.STORAGE, id, c.get('userId'), c.get('userRole'));
  return c.json({ success: true } as any, 204);
});

api.openapi(adminUpdateCardRoute, async (c) => {
  const { id } = c.req.valid('param');
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const card = await updateCard(db, id, input, c.get('userId'));
  return c.json(card, 200);
});

api.openapi(adminDeleteCardRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deleteCard(db, id, c.get('userId'));
  return c.json({ success: true }, 200);
});

// ========================
// PRODUCTS
// ========================
api.openapi(getPublicProductsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await getPublicProducts(db);
  return c.json(results, 200);
});
api.openapi(getPublicProductBySlugRoute, async (c) => {
  const { slug } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getProductBySlug(db, slug);
  if (!result) return c.json({ error: 'Not found' }, 404);
  return c.json(result, 200);
});
api.openapi(adminListProductsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await listAdminProducts(db);
  return c.json(results, 200);
});
api.openapi(adminCreateProductRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await createProduct(db, input, (await getUserIdFromCookie(c)) as any);
  return c.json(result, 201);
});
api.openapi(adminUpdateProductRoute, async (c) => {
  const { id } = c.req.valid('param');
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await updateProduct(db, id, input, (await getUserIdFromCookie(c)) as any);
  return c.json(result, 200);
});
api.openapi(adminDeleteProductRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deleteProduct(db, id);
  return c.json({ success: true }, 200);
});

// ========================
// ORDERS & PAYMENT ACCOUNTS
// ========================
api.openapi(createOrderRoute, async (c) => {
  const input = c.req.valid('json');
  const userId = c.get('userId');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await createOrder(db, input, userId);
  return c.json(result as any, 201);
});

api.openapi(listMyOrdersRoute, async (c) => {
  const userId = c.get('userId');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await listUserOrders(db, userId);
  return c.json(result as any, 200);
});

api.openapi(getOrderDetailRoute, async (c) => {
  const { id } = c.req.valid('param');
  const userId = c.get('userId');
  const isAdmin = isAdminRole(c.get('userRole'));
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getOrderDetail(db, id, userId, isAdmin);
  if (!result) throw new NotFoundError('Không tìm thấy đơn hàng');
  return c.json(result as any, 200);
});

api.openapi(cancelMyOrderRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { reason } = c.req.valid('json');
  const userId = c.get('userId');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await updateOrderStatus(db, id, 'CANCELLED', userId, 'customer', { note: reason });
  return c.json(result as any, 200);
});

api.openapi(submitPaymentProofRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { proofUrl } = c.req.valid('json');
  const userId = c.get('userId');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await submitPaymentProof(db, id, userId, proofUrl);
  return c.json(result as any, 200);
});

api.openapi(adminListOrdersRoute, async (c) => {
  const query = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const { items, nextCursor } = await listAdminOrders(db, {
    status: query.status,
    paymentStatus: query.paymentStatus,
    search: query.search,
    limit: query.limit,
    cursor: query.cursor,
  });
  if (nextCursor) c.header('X-Next-Cursor', nextCursor);
  return c.json({ items, nextCursor } as any, 200);
});

api.openapi(adminGetOrderRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getOrderDetail(db, id, c.get('userId'), true);
  if (!result) throw new NotFoundError('Không tìm thấy đơn hàng');
  return c.json(result as any, 200);
});

api.openapi(adminUpdateOrderStatusRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { status, note, trackingCode } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await updateOrderStatus(db, id, status, c.get('userId'), 'admin', { note, trackingCode });
  return c.json(result as any, 200);
});

api.openapi(adminVerifyPaymentRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { approved, note } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await verifyOrderPayment(db, id, c.get('userId'), approved, note);
  return c.json(result as any, 200);
});

api.openapi(getDefaultPaymentAccountRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const account = await getDefaultPaymentAccount(db);
  return c.json(account as any, 200);
});

api.openapi(adminListPaymentAccountsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const list = await listPaymentAccounts(db);
  return c.json(list as any, 200);
});

api.openapi(adminCreatePaymentAccountRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const created = await createPaymentAccount(db, input);
  return c.json(created as any, 201);
});

api.openapi(adminUpdatePaymentAccountRoute, async (c) => {
  const { id } = c.req.valid('param');
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const updated = await updatePaymentAccount(db, id, input);
  return c.json(updated as any, 200);
});

api.openapi(adminDeletePaymentAccountRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deletePaymentAccount(db, id);
  return c.json({ success: true }, 200);
});

// ========================
// POSTS
// ========================
api.openapi(getPublicPostsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await getPublicPosts(db);
  return c.json(results, 200);
});
api.openapi(getPublicPostBySlugRoute, async (c) => {
  const { slug } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getPostBySlug(db, slug);
  if (!result) return c.json({ error: 'Not found' }, 404);
  return c.json(result, 200);
});
api.openapi(adminListPostsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await listAdminPosts(db);
  return c.json(results, 200);
});
api.openapi(adminCreatePostRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await createPost(db, input, (await getUserIdFromCookie(c)) as any);
  return c.json(result, 201);
});
api.openapi(adminUpdatePostRoute, async (c) => {
  const { id } = c.req.valid('param');
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await updatePost(db, id, input);
  return c.json(result, 200);
});
api.openapi(adminDeletePostRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deletePost(db, id);
  return c.json({ success: true }, 200);
});

api.openapi(adminListCategoriesRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await listCategories(db);
  return c.json(result, 200);
});
api.openapi(adminCreateCategoryRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await createCategory(db, input, (await getUserIdFromCookie(c)) as any);
  return c.json(result, 201);
});
api.openapi(adminUpdateCategoryRoute, async (c) => {
  const { id } = c.req.valid('param');
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await updateCategory(db, id, input);
  return c.json(result, 200);
});
api.openapi(adminDeleteCategoryRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deleteCategory(db, id);
  return c.json({ success: true }, 200);
});

api.openapi(adminListBadgesRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await listBadges(db);
  return c.json(result, 200);
});
api.openapi(adminCreateBadgeRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await createBadge(db, input, (await getUserIdFromCookie(c)) as any);
  return c.json(result, 201);
});
api.openapi(adminUpdateBadgeRoute, async (c) => {
  const { id } = c.req.valid('param');
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await updateBadge(db, id, input);
  return c.json(result, 200);
});
api.openapi(adminDeleteBadgeRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deleteBadge(db, id);
  return c.json({ success: true }, 200);
});

// ========================
// CATEGORY & BADGE DETAIL
// ========================
api.openapi(adminGetCategoryRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getCategoryById(db, id);
  return c.json(result, 200);
});

api.openapi(adminGetBadgeRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getBadgeById(db, id);
  return c.json(result as any, 200);
});

// ========================
// TESTIMONIALS
// ========================
api.openapi(getPublicTestimonialsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await listVisibleTestimonials(db);
  return c.json(results as any, 200);
});

api.openapi(adminListTestimonialsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await listAdminTestimonials(db);
  return c.json(results as any, 200);
});

api.openapi(adminCreateTestimonialRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await createTestimonial(db, input, c.get('userId'));
  return c.json(result as any, 201);
});

api.openapi(adminUpdateTestimonialRoute, async (c) => {
  const { id } = c.req.valid('param');
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await updateTestimonial(db, id, input);
  return c.json(result as any, 200);
});

api.openapi(adminDeleteTestimonialRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deleteTestimonial(db, id);
  return c.json({ success: true }, 200);
});

api.openapi(adminReorderTestimonialsRoute, async (c) => {
  const { items } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await reorderTestimonials(db, items);
  return c.json({ success: true }, 200);
});

// ========================
// FEATURED ITEMS
// ========================
api.openapi(adminListFeaturedItemsRoute, async (c) => {
  const { section } = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await listFeaturedItems(db, section);
  return c.json(results as any, 200);
});

api.openapi(getPublicFeaturedItemsRoute, async (c) => {
  const { section } = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await listFeaturedItems(db, section);
  return c.json(results as any, 200);
});

api.openapi(adminCreateFeaturedItemRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await createFeaturedItem(db, input, c.get('userId'));
  return c.json(result as any, 201);
});

api.openapi(adminDeleteFeaturedItemRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deleteFeaturedItem(db, id);
  return c.json({ success: true }, 200);
});

api.openapi(adminReorderFeaturedItemsRoute, async (c) => {
  const { items } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await reorderFeaturedItems(db, items);
  return c.json({ success: true }, 200);
});

// ========================
// SETTINGS
// ========================
api.openapi(adminGetSettingsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getSiteSettings(db);
  return c.json(result, 200);
});

api.openapi(adminUpdateSettingsRoute, async (c) => {
  const { updates } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  if (Object.keys(updates ?? {}).some(isSystemSettingKey)) {
    try {
      await requireSuperadmin(db, { id: c.get('userId') });
    } catch {
      throw new AuthorizationError('Cấu hình hệ thống chỉ quản trị hệ thống được sửa', 'FORBIDDEN');
    }
  }
  await updateSettingsMap(db, updates as Record<string, string | number | boolean>);
  const result = await getSiteSettings(db);
  return c.json(result, 200);
});

api.openapi(adminInvalidateSettingsCacheRoute, async (c) => {
  invalidateSettingsCache();
  return c.json({ success: true }, 200);
});

// ========================
// NOTIFICATIONS
// ========================
api.openapi(listNotificationsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const userId = c.get('userId');
  const results = await listUserNotifications(db, userId);
  return c.json(results as any, 200);
});

api.openapi(markNotificationReadRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const userId = c.get('userId');
  const result = await markNotificationAsRead(db, id, userId);
  if (!result) {
    throw new NotFoundError('Notification not found');
  }
  return c.json(result as any, 200);
});

api.openapi(markAllNotificationsReadRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const userId = c.get('userId');
  await markAllNotificationsAsRead(db, userId);
  return c.json({ success: true }, 200);
});

api.openapi(adminSendNotificationRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await createNotification(db, input);
  return c.json(result as any, 201);
});

// ========================
// SEARCH & RELATED
// ========================
api.openapi(globalSearchRoute, async (c) => {
  const ip = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
  const limiter = (c.env as any)?.API_RATE_LIMITER;
  if (limiter) {
    const { success } = await limiter.limit({ key: `search:${ip}` });
    if (!success) return c.json({ error: 'Too many requests' }, 429) as any;
  }
  const { q, limit } = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const results = await globalSearch(db, q, limit);
  return c.json({ query: q, ...results }, 200);
});

api.openapi(getRelatedProductsRoute, async (c) => {
  const { slug } = c.req.valid('param');
  const { limit } = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const product = await getProductBySlug(db, slug, true);
  if (!product || !product.categoryId) {
    return c.json([], 200);
  }
  const related = await getRelatedProducts(db, product.categoryId, slug, limit);
  return c.json(related as any, 200);
});

// ========================
// GRADING
// ========================
api.openapi(createGradingSubmissionRoute, async (c) => {
  const input = c.req.valid('json');
  const userId = c.get('userId');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await createGradingSubmission(db, userId, input);
  return c.json(result as any, 201);
});

api.openapi(listMyGradingSubmissionsRoute, async (c) => {
  const userId = c.get('userId');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const list = await listUserSubmissions(db, userId);
  return c.json(list as any, 200);
});

api.openapi(getMyGradingSubmissionRoute, async (c) => {
  const { id } = c.req.valid('param');
  const userId = c.get('userId');
  const isAdmin = isAdminRole(c.get('userRole'));
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getSubmissionDetail(db, id, userId, isAdmin);
  if (!result) throw new NotFoundError('Không tìm thấy hồ sơ');
  return c.json(result as any, 200);
});

api.openapi(submitGradingSubmissionRoute, async (c) => {
  const { id } = c.req.valid('param');
  const userId = c.get('userId');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await submitGradingSubmission(db, id, userId);
  return c.json(result as any, 200);
});

api.openapi(cancelGradingSubmissionRoute, async (c) => {
  const { id } = c.req.valid('param');
  const userId = c.get('userId');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await cancelGradingSubmission(db, id, userId);
  return c.json(result as any, 200);
});

api.openapi(adminListGradingSubmissionsRoute, async (c) => {
  const q = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await listAdminSubmissions(db, q);
  return c.json(result as any, 200);
});

api.openapi(adminGetGradingSubmissionRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await getSubmissionDetail(db, id, c.get('userId'), true);
  if (!result) throw new NotFoundError('Không tìm thấy hồ sơ');
  return c.json(result as any, 200);
});

api.openapi(adminUpdateGradingStatusRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { status, trackingCode, rejectReason, note } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await updateGradingStatus(db, id, status, c.get('userId'), {
    trackingCode,
    rejectReason,
    note,
  });
  return c.json(result as any, 200);
});

api.openapi(adminSetGradingFeeRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { serviceFee, feePaid } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await setGradingFee(db, id, c.get('userId'), serviceFee, feePaid);
  return c.json(result as any, 200);
});

api.openapi(adminSetGradingItemGradeRoute, async (c) => {
  const { id, itemId } = c.req.valid('param');
  const { itemGrade } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await setGradingItemGrade(db, id, itemId, itemGrade);
  return c.json(result as any, 200);
});

api.openapi(adminCertifyGradingRoute, async (c) => {
  const { id } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await certifyGradingSubmission(db, id, c.get('userId'));
  return c.json(result as any, 200);
});

// ========================
// WALLET (customer) & TOP-UP REVIEW (admin)
// ========================
const clientIp = (c: any): string | null => c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || null;

api.openapi(getMyWalletRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const [balance, config] = await Promise.all([getWalletBalance(db, c.get('userId')), getWalletConfig(db)]);
  return c.json({ balance, minTopup: config.minTopup, maxTopup: config.maxTopup } as any, 200);
});

api.openapi(listMyWalletTransactionsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await listMyWalletTransactions(db, c.get('userId'), c.req.valid('query'))) as any, 200);
});

api.openapi(listMyTopupsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await listMyTopups(db, c.get('userId'), c.req.valid('query'))) as any, 200);
});

api.openapi(createTopupRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const created = await createTopup(db, c.get('userId'), c.req.valid('json'));
  return c.json(created as any, 201);
});

api.openapi(getMyTopupRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await getMyTopup(db, c.get('userId'), c.req.valid('param').id)) as any, 200);
});

api.openapi(confirmTopupRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const { proofUrl } = c.req.valid('json');
  const userId = c.get('userId');
  const result = await confirmTopupTransferred(db, userId, c.req.valid('param').id, proofUrl, (t) => {
    if (!mailEnabled(c.env)) return;
    // After the response: the customer never waits on SMTP.
    c.executionCtx.waitUntil(
      customerOf(db, userId).then((customer) =>
        sendMail(
          c.env,
          adminEmail(c.env),
          topupAdminMail({
            origin: mailOrigin(c.env, c.req.url),
            code: t.code,
            amount: t.amount,
            transferContent: t.transferContent,
            customer,
            note: t.customerNote,
            hasProof: Boolean(t.proofUrl),
          }),
        ),
      ),
    );
  });
  return c.json(result as any, 200);
});

api.openapi(cancelTopupRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await cancelMyTopup(db, c.get('userId'), c.req.valid('param').id)) as any, 200);
});

api.openapi(payOrderWithWalletRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await payOrderWithWallet(db, c.get('userId'), c.req.valid('param').id)) as any, 200);
});

api.openapi(payGradingWithWalletRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await payGradingFeeWithWallet(db, c.get('userId'), c.req.valid('param').id)) as any, 200);
});

api.openapi(adminListTopupsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await adminListTopups(db, c.req.valid('query'))) as any, 200);
});

api.openapi(adminApproveTopupRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const { receivedAmount, note } = c.req.valid('json');
  const result = await approveTopup(db, c.req.valid('param').id, {
    actorId: c.get('userId'),
    receivedAmount,
    note,
    source: 'MANUAL',
    ip: clientIp(c),
  });
  return c.json(result as any, 200);
});

api.openapi(adminRejectTopupRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const { reason } = c.req.valid('json');
  const result = await rejectTopup(db, c.req.valid('param').id, { actorId: c.get('userId'), reason, ip: clientIp(c) });
  return c.json(result as any, 200);
});

// ========================
// MYSTERY PACKS (public / customer / admin)
// ========================
api.openapi(listPublicPacksRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.listPublicPacks(db)) as any, 200);
});

api.openapi(getPublicPackRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.getPublicPack(db, c.req.valid('param').id)) as any, 200);
});

api.openapi(openPackRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const { quantity } = c.req.valid('json');
  return c.json((await mystery.openPack(db, c.get('userId'), c.req.valid('param').id, quantity, clientIp(c))) as any, 200);
});

api.openapi(listMyCollectionRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.listMyCollection(db, c.get('userId'), c.req.valid('query'))) as any, 200);
});

api.openapi(listMyPullsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.listMyPulls(db, c.get('userId'), c.req.valid('query'))) as any, 200);
});

api.openapi(listMyDeliveriesRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.listMyDeliveries(db, c.get('userId'))) as any, 200);
});

api.openapi(createDeliveryRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const input = c.req.valid('json');
  const userId = c.get('userId');
  const created = await mystery.createDeliveryRequest(db, userId, input);
  if (mailEnabled(c.env)) {
    c.executionCtx.waitUntil(
      customerOf(db, userId).then((customer) =>
        sendMail(
          c.env,
          adminEmail(c.env),
          deliveryAdminMail({
            origin: mailOrigin(c.env, c.req.url),
            requestNo: created.requestNo,
            cardCount: created.cardCount,
            shippingFee: created.shippingFee,
            customer,
            recipient: {
              name: input.recipientName,
              phone: input.recipientPhone,
              address: [input.address, input.ward, input.district, input.province].filter(Boolean).join(', '),
            },
            note: input.customerNote,
          }),
        ),
      ),
    );
  }
  return c.json(created as any, 201);
});

api.openapi(cancelMyDeliveryRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.cancelMyDelivery(db, c.get('userId'), c.req.valid('param').id)) as any, 200);
});

api.openapi(adminListPacksRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.adminListPacks(db, c.req.valid('query'))) as any, 200);
});

api.openapi(adminCreatePackRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.adminCreatePack(db, c.req.valid('json'), c.get('userId'))) as any, 201);
});

api.openapi(adminGetPackRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.adminGetPack(db, c.req.valid('param').id)) as any, 200);
});

api.openapi(adminUpdatePackRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.adminUpdatePack(db, c.req.valid('param').id, c.req.valid('json'), c.get('userId'))) as any, 200);
});

api.openapi(adminDeletePackRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.adminDeletePack(db, c.req.valid('param').id, c.get('userId'))) as any, 200);
});

api.openapi(adminAddCardRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.adminAddCard(db, c.req.valid('param').id, c.req.valid('json'), c.get('userId'))) as any, 201);
});

api.openapi(adminUpdateMysteryCardRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const { id, cardId } = c.req.valid('param');
  return c.json((await mystery.adminUpdateCard(db, id, cardId, c.req.valid('json'), c.get('userId'))) as any, 200);
});

api.openapi(adminDeleteMysteryCardRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const { id, cardId } = c.req.valid('param');
  return c.json((await mystery.adminDeleteCard(db, id, cardId, c.get('userId'))) as any, 200);
});

api.openapi(adminSetWeightsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json(
    (await mystery.adminSetWeights(db, c.req.valid('param').id, c.req.valid('json').weights, c.get('userId'))) as any,
    200,
  );
});

api.openapi(adminListPullsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.adminListPulls(db, c.req.valid('query'))) as any, 200);
});

api.openapi(adminListDeliveriesRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await mystery.adminListDeliveries(db, c.req.valid('query'))) as any, 200);
});

api.openapi(adminUpdateDeliveryRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json(
    (await mystery.adminUpdateDeliveryStatus(
      db,
      c.req.valid('param').id,
      c.req.valid('json'),
      c.get('userId'),
      clientIp(c),
    )) as any,
    200,
  );
});

// ========================
// ADMIN USERS & RBAC & AUDIT LOGS
// ========================
api.openapi(adminListUsersEnterpriseRoute, async (c) => {
  const { limit, offset } = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const result = await listUsers(db, { limit, offset });
  return c.json(result as any, 200);
});

api.openapi(adminUpdateUserRoleRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { role } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const updated = await updateUser(db, id, { role: role as any }, c.get('userId'));
  await recordAuditLog(db, {
    actorId: c.get('userId'),
    action: 'user.role_changed',
    resource: 'users',
    resourceId: id,
    summary: `Đổi vai trò tài khoản ${updated.email} → ${role}`,
    ip: c.req.header('cf-connecting-ip') || null,
  });
  return c.json(updated as any, 200);
});

api.openapi(adminToggleUserLockRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { locked } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const updated = await setUserLockStatus(db, id, locked, c.get('userId'));
  await recordAuditLog(db, {
    actorId: c.get('userId'),
    action: locked ? 'user.locked' : 'user.unlocked',
    resource: 'users',
    resourceId: id,
    summary: `${locked ? 'Khóa' : 'Mở khóa'} tài khoản ${updated.email}`,
    ip: c.req.header('cf-connecting-ip') || null,
  });
  return c.json(updated as any, 200);
});

api.openapi(adminListRolesRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await listRoles(db)) as any, 200);
});

api.openapi(adminCreateRoleRoute, async (c) => {
  const input = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  const created = await createRole(db, input);
  await recordAuditLog(db, {
    actorId: c.get('userId'),
    action: 'role.created',
    resource: 'roles',
    resourceId: created.slug,
    summary: `Tạo vai trò mới: ${created.name} (${created.slug})`,
    ip: c.req.header('cf-connecting-ip') || null,
  });
  return c.json(created as any, 201);
});

api.openapi(adminDeleteRoleRoute, async (c) => {
  const { slug } = c.req.valid('param');
  if (slug === 'admin' || slug === 'user' || slug === 'superadmin') {
    throw new ValidationError('Không thể xóa vai trò mặc định của hệ thống', 'VALIDATION_FAILED');
  }
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await deleteRole(db, slug);
  await recordAuditLog(db, {
    actorId: c.get('userId'),
    action: 'role.deleted',
    resource: 'roles',
    resourceId: slug,
    summary: `Xóa vai trò: ${slug}`,
    ip: c.req.header('cf-connecting-ip') || null,
  });
  return c.json({ success: true }, 200);
});

api.openapi(adminListPermissionsRoute, async (c) => {
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await listPermissions(db)) as any, 200);
});

api.openapi(adminGetRolePermissionsRoute, async (c) => {
  const { slug } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await getRolePermissions(db, slug)) as any, 200);
});

api.openapi(adminAssignRolePermissionRoute, async (c) => {
  const { slug } = c.req.valid('param');
  const { permissionId } = c.req.valid('json');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await assignPermission(db, slug, permissionId);
  await recordAuditLog(db, {
    actorId: c.get('userId'),
    action: 'rbac.permission_assigned',
    resource: 'roles',
    resourceId: slug,
    summary: `Gán quyền ${permissionId} cho vai trò ${slug}`,
    ip: c.req.header('cf-connecting-ip') || null,
  });
  return c.json({ success: true }, 200);
});

api.openapi(adminRevokeRolePermissionRoute, async (c) => {
  const { slug, permissionId } = c.req.valid('param');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  await revokePermission(db, slug, permissionId);
  await recordAuditLog(db, {
    actorId: c.get('userId'),
    action: 'rbac.permission_revoked',
    resource: 'roles',
    resourceId: slug,
    summary: `Thu hồi quyền ${permissionId} khỏi vai trò ${slug}`,
    ip: c.req.header('cf-connecting-ip') || null,
  });
  return c.json({ success: true }, 200);
});

api.openapi(adminListAuditLogsRoute, async (c) => {
  const q = c.req.valid('query');
  const db = drizzle(c.env.DB, { schema, relations: schemaRelations });
  return c.json((await listAuditLogs(db, q)) as any, 200);
});

export default api;
