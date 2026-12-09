import { createRoute, z } from '@hono/zod-openapi';
import { createInsertSchema, createSelectSchema } from 'drizzle-orm/zod';
import { USER_ROLES } from '~/lib/constants';
import { defaultResponses, IdParamSchema, jsonContent, PaginationQuerySchema } from '~/lib/openapi';
import { users } from '~/models';

// Override nullable text fields drizzle-zod may infer as `unknown`
const UserInsertSchema = createInsertSchema(users, {
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(8),
  name: z.string().min(2).max(100),
  phone: z.string().min(10).max(11),
  provinceId: z.string().nullable().optional(),
  districtId: z.string().nullable().optional(),
  wardId: z.string().nullable().optional(),
  detailedAddress: z.string().nullable().optional(),
  addressType: z.string().nullable().optional(),
});

const UserSelectSchema = createSelectSchema(users, {
  name: z.string().min(2).max(100),
  phone: z.string().min(10).max(11),
  // Derived from USER_ROLES in constants.ts — update roles there, this auto-updates
  role: z.enum(USER_ROLES),
});

// Public-safe user shape (strip sensitive fields)
export const UserPublicSchema = UserSelectSchema.omit({
  password: true,
  refreshToken: true,
});

// ─── With relations ────────────────────────────────────────────────────────────

export const TokenResponseSchema = z.object({
  // Field name matches what auth.service.login() returns
  token: z.string().optional(),
  refreshToken: z.string().optional(),
  user: UserPublicSchema,
});

// ─── Auth input rules (mirrored on the login/register forms) ───────────────────
const VN_PHONE = /^0\d{9,10}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const emailField = z.string().trim().toLowerCase().max(254, 'Email quá dài').regex(EMAIL, 'Email không hợp lệ');
const passwordField = z
  .string()
  .min(8, 'Mật khẩu phải có ít nhất 8 ký tự')
  .max(128, 'Mật khẩu tối đa 128 ký tự')
  .regex(/[a-z]/, 'Mật khẩu cần ít nhất 1 chữ thường')
  .regex(/[A-Z]/, 'Mật khẩu cần ít nhất 1 chữ hoa');

// Named exports — single source of truth for Swagger doc + runtime validation
export const LoginBodySchema = z.object({
  // Accepts an email address or a Vietnamese phone number.
  email: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập email hoặc số điện thoại')
    .max(254)
    .refine((v) => EMAIL.test(v) || VN_PHONE.test(v), 'Email hoặc số điện thoại không hợp lệ'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128),
});

export const RegisterBodySchema = z.object({
  email: emailField,
  password: passwordField,
  name: z
    .string()
    .trim()
    .min(2, 'Họ và tên phải có ít nhất 2 ký tự')
    .max(100, 'Họ và tên tối đa 100 ký tự')
    .refine((v) => !/[0-9<>{}]/.test(v), 'Họ và tên không được chứa số hoặc ký tự đặc biệt'),
  phone: z.string().trim().regex(VN_PHONE, 'Số điện thoại không hợp lệ (10–11 số, bắt đầu bằng 0)'),
  provinceId: z.string().max(64).nullable().optional(),
  districtId: z.string().max(64).nullable().optional(),
  wardId: z.string().max(64).nullable().optional(),
  detailedAddress: z.string().max(255).nullable().optional(),
  addressType: z.string().max(16).nullable().optional(),
});

export const RefreshBodySchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const UpdateUserBodySchema = UserSelectSchema.pick({
  name: true,
  phone: true,
  provinceId: true,
  districtId: true,
  wardId: true,
  detailedAddress: true,
  addressType: true,
  role: true,
}).partial();

// ── Self-service profile ───────────────────────────────────────────────────────
// .strict(): email / phone / role in the body → 400. The server never reads them from here.
export const UpdateMeBodySchema = z.strictObject(
  {
    name: z
      .string()
      .trim()
      .min(2, 'Họ và tên phải có ít nhất 2 ký tự')
      .max(80, 'Họ và tên tối đa 80 ký tự')
      .refine((v) => !/[0-9<>{}]/.test(v), 'Họ và tên không được chứa số hoặc ký tự đặc biệt'),
    detailedAddress: z.string().trim().max(255, 'Địa chỉ tối đa 255 ký tự').optional(),
    avatar: z
      .string()
      .trim()
      .max(500, 'Đường dẫn ảnh quá dài')
      .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Ảnh đại diện không hợp lệ')
      .optional(),
  },
  {
    error: (iss) => (iss.code === 'unrecognized_keys' ? 'Email, số điện thoại và vai trò không sửa được ở đây' : undefined),
  },
);

export const ChangePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128),
    newPassword: passwordField,
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu mới').max(128),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'Mật khẩu nhập lại không khớp',
    path: ['confirmPassword'],
  });

const MeResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  avatar: z.string().nullable(),
  detailedAddress: z.string().nullable(),
  role: z.string().nullable(),
});

export const updateMeRoute = createRoute({
  method: 'patch',
  path: '/auth/me',
  tags: ['Auth'],
  summary: 'Update own profile (name, address, avatar)',
  request: { body: jsonContent(UpdateMeBodySchema, 'Editable profile fields') },
  responses: {
    200: jsonContent(MeResponseSchema, 'Updated profile'),
    ...defaultResponses,
  },
});

export const changePasswordRoute = createRoute({
  method: 'post',
  path: '/auth/change-password',
  tags: ['Auth'],
  summary: 'Change own password (revokes other refresh tokens)',
  request: { body: jsonContent(ChangePasswordBodySchema, 'Current and new password') },
  responses: {
    200: jsonContent(z.object({ ok: z.literal(true) }), 'Password changed'),
    ...defaultResponses,
  },
});

// ── Auth routes ────────────────────────────────────────────────────────────────

export const authLoginRoute = createRoute({
  method: 'post',
  path: '/auth/login',
  tags: ['Auth'],
  summary: 'Login with email and password',
  security: [],
  request: {
    body: jsonContent(LoginBodySchema, 'Login credentials'),
  },
  responses: {
    200: jsonContent(TokenResponseSchema, 'Access token + refresh token'),
    ...defaultResponses,
  },
});

export const authRegisterRoute = createRoute({
  method: 'post',
  path: '/auth/register',
  tags: ['Auth'],
  summary: 'Register a new user',
  security: [],
  request: {
    body: jsonContent(RegisterBodySchema, 'Registration payload'),
  },
  responses: {
    201: jsonContent(UserPublicSchema, 'Created user'),
    ...defaultResponses,
  },
});

export const authRefreshRoute = createRoute({
  method: 'post',
  path: '/auth/refresh',
  tags: ['Auth'],
  summary: 'Issue a new access token using refresh token',
  security: [],
  request: {
    body: jsonContent(RefreshBodySchema, 'Refresh token payload'),
  },
  responses: {
    200: jsonContent(TokenResponseSchema, 'New access token'),
    ...defaultResponses,
  },
});

export const authMeRoute = createRoute({
  method: 'get',
  path: '/auth/me',
  tags: ['Auth'],
  summary: 'Get current authenticated user profile',
  responses: {
    200: jsonContent(UserPublicSchema, 'Current user'),
    ...defaultResponses,
  },
});

// ── Users routes ───────────────────────────────────────────────────────────────

export const listUsersRoute = createRoute({
  method: 'get',
  path: '/users',
  tags: ['Users'],
  summary: 'List all users — admin only',
  request: { query: PaginationQuerySchema },
  responses: {
    200: jsonContent(
      z.object({
        data: z.array(UserPublicSchema),
        total: z.number(),
        page: z.number(),
        limit: z.number(),
        totalPages: z.number(),
      }),
      'Paginated user list',
    ),
    ...defaultResponses,
  },
});

export const getUserRoute = createRoute({
  method: 'get',
  path: '/users/{id}',
  tags: ['Users'],
  summary: 'Get user by ID — self or admin',
  request: { params: IdParamSchema },
  responses: {
    200: jsonContent(UserPublicSchema, 'User object'),
    ...defaultResponses,
  },
});

export const updateUserRoute = createRoute({
  method: 'patch',
  path: '/users/{id}',
  tags: ['Users'],
  summary: 'Update user — self or admin',
  request: {
    params: IdParamSchema,
    body: jsonContent(UpdateUserBodySchema, 'Fields to update'),
  },
  responses: {
    200: jsonContent(UserPublicSchema, 'Updated user'),
    ...defaultResponses,
  },
});

export const deleteUserRoute = createRoute({
  method: 'delete',
  path: '/users/{id}',
  tags: ['Users'],
  summary: 'Soft-delete user — admin only',
  request: { params: IdParamSchema },
  responses: {
    204: { description: 'Deleted' },
    ...defaultResponses,
  },
});

// Auto-discovered by openapi.ts via import.meta.glob
const routes = [
  authLoginRoute,
  authRegisterRoute,
  authRefreshRoute,
  authMeRoute,
  listUsersRoute,
  getUserRoute,
  updateUserRoute,
  deleteUserRoute,
];

export default routes;
