import type { DrizzleDb } from '../db';
import { and, desc, eq, gte } from 'drizzle-orm';
import { testimonials } from '~/models';

export async function listVisibleTestimonials(db: DrizzleDb, minRating = 1) {
  // BR-TEST-01: Lọc theo minRating (cấu hình trong settings, mặc định >= 1)
  return db
    .select()
    .from(testimonials)
    .where(and(eq(testimonials.isVisible, true), gte(testimonials.rating, minRating)))
    .orderBy(testimonials.sortOrder, desc(testimonials.createdAt));
}

export async function listAdminTestimonials(db: DrizzleDb) {
  return db.select().from(testimonials).orderBy(testimonials.sortOrder, desc(testimonials.createdAt));
}

export async function getTestimonialById(db: DrizzleDb, id: string) {
  const [item] = await db.select().from(testimonials).where(eq(testimonials.id, id)).limit(1);
  return item ?? null;
}

export async function createTestimonial(
  db: DrizzleDb,
  data: {
    name: string;
    avatarUrl?: string | null;
    role?: string | null;
    content: string;
    rating?: number;
    sortOrder?: number;
    isVisible?: boolean;
  },
  actorId?: string,
) {
  const [created] = await db
    .insert(testimonials)
    .values({
      ...data,
      createdBy: actorId,
    })
    .returning();
  return created;
}

export async function updateTestimonial(
  db: DrizzleDb,
  id: string,
  data: Partial<{
    name: string;
    avatarUrl: string | null;
    role: string | null;
    content: string;
    rating: number;
    sortOrder: number;
    isVisible: boolean;
  }>,
) {
  const [updated] = await db
    .update(testimonials)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(testimonials.id, id))
    .returning();
  return updated;
}

export async function deleteTestimonial(db: DrizzleDb, id: string) {
  await db.delete(testimonials).where(eq(testimonials.id, id));
  return true;
}

export async function reorderTestimonials(db: DrizzleDb, items: { id: string; sortOrder: number }[]) {
  for (const item of items) {
    await db.update(testimonials).set({ sortOrder: item.sortOrder, updatedAt: new Date() }).where(eq(testimonials.id, item.id));
  }
  return true;
}
