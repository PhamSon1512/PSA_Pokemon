import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import { cards, gradingItems } from '~/models';

export async function generateUniqueCertNumber(
  db: DrizzleD1Database<any>,
  submissionNo: string,
  itemIndex: number,
  attempt = 0,
): Promise<string> {
  if (attempt > 10) {
    throw new Error('Could not generate unique cert number');
  }
  const datePart = submissionNo.slice(7, 15) || new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const seq = String(itemIndex + 1).padStart(2, '0');
  const buf = new Uint16Array(1);
  crypto.getRandomValues(buf);
  const rand = String(buf[0] % 100000).padStart(5, '0');
  const candidate = `CV-${datePart}-${rand}-${seq}`;

  const [inItems] = await db
    .select({ id: gradingItems.id })
    .from(gradingItems)
    .where(eq(gradingItems.certNumber, candidate))
    .limit(1);
  const [inCards] = await db.select({ id: cards.id }).from(cards).where(eq(cards.certNumber, candidate)).limit(1);

  if (inItems || inCards) {
    return generateUniqueCertNumber(db, submissionNo, itemIndex, attempt + 1);
  }
  return candidate;
}
