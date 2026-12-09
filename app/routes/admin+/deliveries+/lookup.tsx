import type { LoaderFunctionArgs } from 'react-router';
import { data } from 'react-router';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { listDeliverableCards, searchCustomers } from '~/.server/services/delivery-admin.service';

/**
 * Resource route (JSON only) for admin pickers:
 *   ?type=customers&q=…   → up to 10 customers
 *   ?type=cards&userId=…  → that customer's cards not yet in any delivery
 */

export async function loader({ request, context }: LoaderFunctionArgs) {
  const { headers } = await requireAdminSession(request, context);
  const url = new URL(request.url);
  const db = getDb(context) as any;
  const init = headers ? { headers } : undefined;
  if (url.searchParams.get('type') === 'cards') {
    const userId = url.searchParams.get('userId') ?? '';
    return data({ cards: userId ? await listDeliverableCards(db, userId) : [] }, init);
  }
  const customers = await searchCustomers(db, (url.searchParams.get('q') ?? '').slice(0, 80));
  return data({ customers: customers.map((c: any) => ({ ...c, walletBalance: Number(c.walletBalance ?? 0) })) }, init);
}
