import type { Route } from './+types/collection';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useRevalidator } from 'react-router';
import { useForm } from '@mantine/form';
import { eq } from 'drizzle-orm';
import { Check, CheckSquare, Gift, Loader2, SquareMinus, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAuthSession } from '~/.server/guard';
import { getDeliveryConfig, listMyCollection } from '~/.server/services/mystery.service';
import { getWalletBalance } from '~/.server/services/wallet.service';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { EmptyBlock, ListPager, ListSearch, useListControls } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';
import { Tabs, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { Textarea } from '~/components/ui/textarea';
import { apiErrorMessage, http } from '~/lib/http';
import { CARD_STATUS_META, RARITY_META } from '~/lib/mystery';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';
import { users } from '~/models';

const MAX_CARDS_PER_DELIVERY = 50;

export async function loader({ request, context }: Route.LoaderArgs) {
  const { user, headers } = await requireAuthSession(request, context);
  const db = getDb(context) as any;
  const [collection, delivery, balance, [profile]] = await Promise.all([
    listMyCollection(db, user.id, { limit: 200 }),
    getDeliveryConfig(db),
    getWalletBalance(db, user.id),
    db
      .select({ name: users.name, phone: users.phone, address: users.detailedAddress })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1),
  ]);
  return Response.json(
    {
      ...collection,
      delivery,
      balance,
      userName: profile?.name ?? '',
      userPhone: profile?.phone ?? '',
      userAddress: profile?.address ?? '',
    },
    headers ? { headers } : undefined,
  );
}

export const meta: Route.MetaFunction = () => [{ title: 'Bộ sưu tập của tôi — VCA TCG' }];

export default function AccountCollectionPage({ loaderData }: Route.ComponentProps) {
  const { items, counts, delivery, balance, userName, userPhone, userAddress } = loaderData as unknown as {
    userPhone: string;
    userAddress: string;
    items: any[];
    counts: Record<string, number>;
    delivery: { fee: number; minCards: number };
    balance: number;
    userName: string;
  };
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('OWNED');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);

  const [rarity, setRarity] = useState('all');
  useEffect(() => setRarity('all'), [filter]);
  const byStatus = useMemo(() => (filter === 'all' ? items : items.filter((c) => c.status === filter)), [items, filter]);
  const rarities = useMemo(() => Object.keys(RARITY_META).filter((r) => byStatus.some((c) => c.cardRarity === r)), [byStatus]);
  const visible = useMemo(
    () => (rarity === 'all' ? byStatus : byStatus.filter((c) => c.cardRarity === rarity)),
    [byStatus, rarity],
  );
  const list = useListControls(visible, (c) => [c.cardName, c.packName, RARITY_META[c.cardRarity]?.label], 12);
  const owned = items.filter((c) => c.status === 'OWNED');

  const toggle = (id: string) => {
    if (!selected.has(id) && selected.size >= MAX_CARDS_PER_DELIVERY) {
      toast.error(`Tối đa ${MAX_CARDS_PER_DELIVERY} thẻ mỗi yêu cầu giao`);
      return;
    }
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const form = useForm({
    initialValues: {
      recipientName: userName,
      recipientPhone: userPhone,
      address: userAddress,
      ward: '',
      district: '',
      province: '',
      customerNote: '',
    },
    validate: {
      recipientName: (v) => (v.trim().length < 2 ? 'Nhập tên người nhận' : null),
      recipientPhone: (v) => (/^[0-9+\s.-]{8,15}$/.test(v.trim()) ? null : 'Số điện thoại không hợp lệ'),
      address: (v) => (v.trim().length < 5 ? 'Nhập địa chỉ chi tiết' : null),
    },
  });

  const submit = form.onSubmit(async (v) => {
    try {
      const res = await http.post<{ requestNo: string }>('/api/mystery/deliveries', {
        cardIds: [...selected],
        recipientName: v.recipientName.trim(),
        recipientPhone: v.recipientPhone.trim(),
        address: v.address.trim(),
        ward: v.ward.trim() || null,
        district: v.district.trim() || null,
        province: v.province.trim() || null,
        customerNote: v.customerNote.trim() || null,
      });
      toast.success(`Đã tạo yêu cầu giao thẻ ${res.data.requestNo}`);
      setSelected(new Set());
      setDialogOpen(false);
      revalidator.revalidate();
      navigate('/account/deliveries');
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Không thể tạo yêu cầu giao thẻ'));
    }
  });

  const canRequest = selected.size >= delivery.minCards;
  const enoughForFee = balance >= delivery.fee;

  const openRequest = () => {
    if (selected.size === 0) {
      toast.info('Chọn ít nhất một thẻ đang sở hữu để tạo đơn giao');
      return;
    }
    if (!canRequest) {
      toast.info(`Cần chọn tối thiểu ${delivery.minCards} thẻ cho mỗi đơn giao`);
      return;
    }
    setDialogOpen(true);
  };

  // Selectable = owned cards in the current filtered result (all pages), capped per delivery.
  const selectableIds = list.filtered.filter((c) => c.status === 'OWNED').map((c) => c.id as string);
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selected.has(id));
  const selectAll = () => {
    const ids = selectableIds.slice(0, MAX_CARDS_PER_DELIVERY);
    setSelected(new Set(ids));
    if (selectableIds.length > MAX_CARDS_PER_DELIVERY)
      toast.info(`Đã chọn ${MAX_CARDS_PER_DELIVERY} thẻ đầu tiên, tối đa mỗi đơn giao`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10px] font-extrabold tracking-[0.2em] text-[#a17b3b] uppercase">Bộ sưu tập</div>
          <h2 className="font-serif text-2xl dark:text-white">Thẻ của tôi</h2>
          <p className="text-muted-foreground text-sm">
            Chọn những lá bạn muốn cầm trên tay rồi tạo đơn giao. VCA đóng gói cẩn thận và gửi tận nơi.
          </p>
        </div>
        <Button asChild variant="outline" className="rounded-xl">
          <Link to="/">
            <Gift className="mr-1.5 h-4 w-4" /> Mở thêm túi
          </Link>
        </Button>
      </div>

      <Tabs value={filter} onValueChange={setFilter}>
        <TabsList>
          {['OWNED', 'IN_DELIVERY', 'DELIVERED', 'all'].map((s) => (
            <TabsTrigger key={s} value={s}>
              {s === 'all' ? 'Tất cả' : CARD_STATUS_META[s].label}
              <span className="ml-1.5 text-[10px] opacity-70">{s === 'all' ? items.length : counts[s] || 0}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {byStatus.length === 0 ? (
        <EmptyBlock
          icon={<Gift className="h-5 w-5" />}
          title={filter === 'OWNED' ? 'Chưa có thẻ nào trong kho' : 'Không có thẻ ở trạng thái này'}
          hint="Sau khi mở túi thành công, thẻ sẽ được ghi nhận tại đây."
          action={
            <Button asChild className="rounded-xl">
              <Link to="/">Khám phá túi mù</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <ListSearch value={list.query} onChange={list.setQuery} placeholder="Tìm tên thẻ, túi, độ hiếm" />
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo độ hiếm">
              {['all', ...rarities].map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={rarity === r}
                  onClick={() => setRarity(r)}
                  className={cn(
                    'flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition',
                    rarity === r
                      ? 'bg-vca-900 dark:bg-gold-400 dark:text-vca-950 text-white'
                      : 'bg-[#f2f4f8] text-[#4d5872] hover:bg-[#e8ebf1] dark:bg-white/5 dark:text-gray-300',
                  )}
                >
                  {r !== 'all' && <i className="h-2 w-2 rounded-full" style={{ background: RARITY_META[r]?.color }} />}
                  {r === 'all' ? 'Mọi độ hiếm' : (RARITY_META[r]?.label ?? r)}
                </button>
              ))}
            </div>
            {selectableIds.length > 0 && (
              <div className="ml-auto flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 rounded-lg text-[12.5px]"
                  onClick={allSelected ? () => setSelected(new Set()) : selectAll}
                >
                  {allSelected ? <SquareMinus className="mr-1.5 h-4 w-4" /> : <CheckSquare className="mr-1.5 h-4 w-4" />}
                  {allSelected ? 'Bỏ chọn tất cả' : `Chọn tất cả (${Math.min(selectableIds.length, MAX_CARDS_PER_DELIVERY)})`}
                </Button>
              </div>
            )}
          </div>

          {list.filtered.length === 0 ? (
            <EmptyBlock title={`Không có thẻ khớp “${list.query}”`} hint="Thử từ khoá khác hoặc bỏ lọc độ hiếm." />
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
              {list.pageItems.map((c) => {
                const isOwned = c.status === 'OWNED';
                const checked = selected.has(c.id);
                const meta = CARD_STATUS_META[c.status];
                const color = RARITY_META[c.cardRarity]?.color;
                return (
                  <div
                    key={c.id}
                    role={isOwned ? 'checkbox' : undefined}
                    aria-checked={isOwned ? checked : undefined}
                    tabIndex={isOwned ? 0 : undefined}
                    onClick={isOwned ? () => toggle(c.id) : undefined}
                    onKeyDown={
                      isOwned ? (e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), toggle(c.id)) : undefined
                    }
                    className={cn(
                      'group relative rounded-2xl border bg-white p-2.5 transition dark:bg-[#171c22]',
                      isOwned &&
                        'focus-visible:ring-vca-500/40 cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-18px_rgba(13,33,73,0.45)] focus-visible:ring-2 focus-visible:outline-none',
                      checked ? 'border-gold-400 bg-gold-100/40 ring-gold-400/40 dark:bg-gold-400/5 ring-2' : 'border-line',
                    )}
                  >
                    <div
                      className="relative aspect-[5/7] overflow-hidden rounded-xl bg-gradient-to-br from-[#214d4b] to-[#101f30]"
                      style={{ boxShadow: color ? `inset 0 0 0 2px ${color}` : undefined }}
                    >
                      {c.cardImageUrl ? (
                        <img
                          src={String(c.cardImageUrl).replace(/_hires\.png$/, '.png')}
                          alt={c.cardName}
                          className="h-full w-full object-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <span className="grid h-full place-items-center font-serif text-3xl text-[#f1d99e]">✧</span>
                      )}
                      {isOwned && (
                        <span
                          aria-hidden
                          className={cn(
                            'absolute top-2 left-2 grid h-6 w-6 place-items-center rounded-md border-2 transition',
                            checked
                              ? 'border-gold-400 bg-gold-400 text-vca-950'
                              : 'border-white/90 bg-black/25 text-transparent group-hover:bg-black/40',
                          )}
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2.5 mb-0.5 line-clamp-1 text-[13px] font-semibold">{c.cardName}</h3>
                    <p className="text-muted-foreground line-clamp-1 text-[11.5px]">
                      <span style={{ color }}>●</span> {RARITY_META[c.cardRarity]?.label} · {c.packName}
                    </p>
                    {!isOwned && (
                      <div className="mt-2">
                        <StatusBadge status={c.status} label={meta?.label} tone={meta?.tone} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <ListPager
            page={list.page}
            pageCount={list.pageCount}
            pageSize={list.pageSize}
            shown={list.filtered.length}
            onPage={list.setPage}
            unit="thẻ"
          />
        </>
      )}

      {owned.length > 0 && (
        <div className="border-gold-400/40 sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-[#fbf8f2]/95 p-4 shadow-[0_18px_40px_-20px_rgba(13,33,73,0.45)] dark:bg-[#171c22]/95">
          <span className="text-sm">
            Đã chọn <b>{selected.size}</b> thẻ · Phí giao <b>{formatVnd(delivery.fee)}</b>
            {delivery.minCards > 1 && <span className="text-muted-foreground"> (tối thiểu {delivery.minCards} thẻ)</span>}
          </span>
          <div className="flex gap-2">
            {selected.size > 0 && (
              <Button type="button" variant="ghost" onClick={() => setSelected(new Set())}>
                Bỏ chọn
              </Button>
            )}
            <Button
              type="button"
              onClick={openRequest}
              className="rounded-xl bg-gradient-to-br from-[#b98f44] to-[#e2c483] font-extrabold text-[#0d2149]"
            >
              <Truck className="mr-1.5 h-4 w-4" /> Gửi yêu cầu nhận thẻ
            </Button>
          </div>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={(o) => (form.submitting ? undefined : setDialogOpen(o))}>
        <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Yêu cầu giao {selected.size} thẻ</DialogTitle>
            <DialogDescription>
              Phí giao {formatVnd(delivery.fee)} sẽ trừ từ ví (số dư {formatVnd(balance)}). Phí được hoàn nếu yêu cầu bị hủy.
            </DialogDescription>
          </DialogHeader>
          {!enoughForFee ? (
            <div className="space-y-3">
              <p className="text-sm text-red-600">Số dư ví không đủ để trả phí giao.</p>
              <Button asChild className="w-full rounded-xl">
                <Link to="/account/wallet">Nạp ví</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="dv-name">Người nhận *</Label>
                  <Input id="dv-name" className="mt-1" {...form.getInputProps('recipientName')} />
                  {form.errors.recipientName && <p className="text-destructive mt-1 text-xs">{form.errors.recipientName}</p>}
                </div>
                <div>
                  <Label htmlFor="dv-phone">Số điện thoại *</Label>
                  <Input id="dv-phone" className="mt-1" inputMode="tel" {...form.getInputProps('recipientPhone')} />
                  {form.errors.recipientPhone && <p className="text-destructive mt-1 text-xs">{form.errors.recipientPhone}</p>}
                </div>
              </div>
              <div>
                <Label htmlFor="dv-addr">Địa chỉ (số nhà, đường) *</Label>
                <Input id="dv-addr" className="mt-1" {...form.getInputProps('address')} />
                {form.errors.address && <p className="text-destructive mt-1 text-xs">{form.errors.address}</p>}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <Label htmlFor="dv-ward">Phường/Xã</Label>
                  <Input id="dv-ward" className="mt-1" {...form.getInputProps('ward')} />
                </div>
                <div>
                  <Label htmlFor="dv-district">Quận/Huyện</Label>
                  <Input id="dv-district" className="mt-1" {...form.getInputProps('district')} />
                </div>
                <div>
                  <Label htmlFor="dv-prov">Tỉnh/TP</Label>
                  <Input id="dv-prov" className="mt-1" {...form.getInputProps('province')} />
                </div>
              </div>
              <div>
                <Label htmlFor="dv-note">Ghi chú</Label>
                <Textarea id="dv-note" rows={2} className="mt-1" {...form.getInputProps('customerNote')} />
              </div>
              <Button type="submit" disabled={form.submitting} className="w-full rounded-xl font-bold">
                {form.submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Xác nhận & trả {formatVnd(delivery.fee)}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
