import type { DrizzleDb } from '../db';
import { and, desc, eq } from 'drizzle-orm';
import { notifications } from '~/models';

export async function listUserNotifications(db: DrizzleDb, userId: string) {
  // BR-NOTIF-01: Thông báo chỉ gửi cho đúng user sở hữu
  return db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(50);
}

export async function markNotificationAsRead(db: DrizzleDb, id: string, userId: string) {
  // BR-NOTIF-01: Chỉ đánh dấu đọc thông báo của chính mình
  const [updated] = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
    .returning();
  return updated ?? null;
}

export async function markAllNotificationsAsRead(db: DrizzleDb, userId: string) {
  await db.update(notifications).set({ readAt: new Date() }).where(eq(notifications.userId, userId));
  return true;
}

export async function createNotification(
  db: DrizzleDb,
  data: {
    userId: string;
    type: string;
    title: string;
    body: string;
    refType?: string;
    refId?: string;
  },
) {
  const [created] = await db
    .insert(notifications)
    .values({
      userId: data.userId,
      type: data.type,
      title: data.title,
      body: data.body,
      refType: data.refType,
      refId: data.refId,
    })
    .returning();
  return created;
}
