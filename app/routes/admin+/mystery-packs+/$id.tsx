import type { ReactNode } from 'react';
import type { Route } from './+types/$id';
import type { ActivationTarget } from '~/components/admin/mystery/ActivationConfirm';
import type { EditableCard } from '~/components/admin/mystery/CardDialog';
import { useEffect, useMemo, useState } from 'react';
import { isRouteErrorResponse, Link, useBlocker, useNavigate, useRevalidator, useRouteError } from 'react-router';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  Eye,
  EyeOff,
  Gift,
  Layers,
  Loader2,
  Package,
  Pause,
  Pencil,
  Play,
  Plus,
  Scale,
  ShieldCheck,
  Trash2,
  Truck,
  Wallet,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { adminGetPack, adminListPulls } from '~/.server/services/mystery.service';
import { DataPager, Panel, RowActions, usePagedList } from '~/components/admin/kit';
import { ActivationConfirm } from '~/components/admin/mystery/ActivationConfirm';
import { CardDialog } from '~/components/admin/mystery/CardDialog';
import { PackFormDialog, packToValues } from '~/components/admin/mystery/PackForm';
import { TierSummary } from '~/components/admin/mystery/TierEditor';
import { Button } from '~/components/ui/button';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { EmptyBlock, ListSearch } from '~/components/ui/list-controls';
import { StatusBadge } from '~/components/ui/status-badge';
import { http } from '~/lib/http';
import {
  bpsToPctText,
  computeRates,
  formatBps,
  formatRate,
  FULL_BPS,
  oddsByRarity,
  PACK_STATUS_META,
  parsePctToBps,
  RARITY_META,
  sharesToBps,
  suggestRates,
} from '~/lib/mystery';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';

export async function loader({ request, context, params }: Route.LoaderArgs) {
  await requireAdminSession(request, context);
  const db = getDb(context) as any;
  const [detail, pulls] = await Promise.all([adminGetPack(db, params.id), adminListPulls(db, { packId: params.id, limit: 30 })]);
  return { ...detail, pulls };
}

export const meta: Route.MetaFunction = ({ data }) => [
  { title: `${(data as { pack?: { name?: string } } | undefined)?.pack?.name ?? 'Túi mù'} — VCA TCG Admin` },
];

type Detail = Awaited<ReturnType<typeof adminGetPack>>;
type CardRow = Detail['cards'][number];
type Pulls = Awaited<ReturnType<typeof adminListPulls>>;

function apiErr(err: any, fallback: string) {
  return err?.response?.data?.error || err?.message || fallback;
}

const fmtDateTime = (d: unknown) =>
  d
    ? new Date(d as string).toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
const fmtDate = (d: unknown) =>
  d ? new Date(d as string).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

function Kpi({
  icon,
  label,
  value,
  sub,
  children,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="border-line rounded-2xl border bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#171c22]">
      <div className="flex items-center gap-2 text-[12px] font-semibold text-[#7a8196]">
        <span className="bg-vca-50 text-vca-700 dark:text-gold-300 grid h-7 w-7 place-items-center rounded-lg dark:bg-white/5">
          {icon}
        </span>
        {label}
      </div>
      <div className="text-text-main mt-2 text-[22px] leading-tight font-bold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-[12px] text-[#7a8196]">{sub}</div>}
      {children}
    </div>
  );
}

function notDrawableReason(c: { status: string; weight: number; remainingQuantity: number | null }) {
  if (c.status !== 'ACTIVE') return 'Đang tắt, không quay';
  if (c.weight <= 0) return 'Tỷ lệ 0%, không quay';
  return 'Hết thẻ thật';
}

export default function AdminMysteryPackDetail({ loaderData }: Route.ComponentProps) {
  const { pack, tiers, cards, stats, activeOther, pulls } = loaderData as unknown as Detail & { pulls: Pulls };
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const [cardDialog, setCardDialog] = useState<{ open: boolean; card: EditableCard | null }>({ open: false, card: null });
  const [deleteCard, setDeleteCard] = useState<CardRow | null>(null);
  const [deletePackOpen, setDeletePackOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [activation, setActivation] = useState<ActivationTarget | null>(null);
  /** null = not editing weights; otherwise the draft text per card id. */
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [savingWeights, setSavingWeights] = useState(false);

  // Reset the weight draft when the server data changes underneath (after saving or another admin's edit).
  useEffect(() => setDraft(null), [pack.id]);

  const statusMeta = PACK_STATUS_META[pack.status];
  const isActive = pack.status === 'ACTIVE';
  const drawableSaved = cards.filter((c) => c.drawable);
  const stockPct = pack.totalStock ? Math.max(0, Math.min(100, (pack.remainingStock / pack.totalStock) * 100)) : 0;

  // ── Rates: admins type %, saved as basis points that must add up to exactly 100% ──
  const activeCards = useMemo(() => cards.filter((c) => c.status === 'ACTIVE'), [cards]);
  /** Current saved rates of the active cards, normalised to exactly 10000 bps. */
  const savedBps = useMemo(() => sharesToBps(Object.fromEntries(activeCards.map((c) => [c.id, c.weight]))), [activeCards]);
  const draftBps = useMemo(() => {
    const out: Record<string, number | null> = {};
    if (!draft) return out;
    for (const [id, v] of Object.entries(draft)) out[id] = parsePctToBps(v);
    return out;
  }, [draft]);
  const weightErrors = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [id, v] of Object.entries(draftBps)) if (v == null) out[id] = '0–100, tối đa 2 số lẻ';
    return out;
  }, [draftBps]);
  const draftTotal = useMemo(() => Object.values(draftBps).reduce<number>((s, v) => s + (v ?? 0), 0), [draftBps]);
  const effective = useMemo(
    () =>
      cards.map((c) => ({
        ...c,
        weight: draft && draftBps[c.id] != null ? (draftBps[c.id] as number) : c.weight,
      })),
    [cards, draft, draftBps],
  );
  const live = useMemo(() => computeRates(effective), [effective]);
  const liveById = useMemo(() => new Map(live.cards.map((c) => [c.id, c])), [live]);
  const changed = draft ? activeCards.filter((c) => draftBps[c.id] != null && draftBps[c.id] !== savedBps[c.id]) : [];
  const dirty = changed.length > 0 || (!!draft && Object.keys(weightErrors).length > 0);
  const shownOdds = useMemo(() => oddsByRarity(cards), [cards]);
  const draftOdds = useMemo(() => oddsByRarity(effective), [effective]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  /** Open the % editor for the active cards, from the saved rates or a suggestion (bps). */
  const startEditing = (preset?: Record<string, number>) => {
    setDraft(Object.fromEntries(activeCards.map((c) => [c.id, bpsToPctText(preset?.[c.id] ?? savedBps[c.id] ?? 0)])));
  };

  const saveWeights = async () => {
    if (!draft) return;
    if (Object.keys(weightErrors).length) {
      toast.error('Có tỷ lệ chưa hợp lệ, xem các ô viền đỏ');
      return;
    }
    if (draftTotal !== FULL_BPS) {
      toast.error(`Tổng tỷ lệ phải đúng 100%, hiện là ${formatBps(draftTotal)}`);
      return;
    }
    setSavingWeights(true);
    try {
      await http.put(`/api/admin/mystery-packs/${pack.id}/weights`, {
        weights: activeCards.map((c) => ({ id: c.id, weight: draftBps[c.id] as number })),
      });
      toast.success('Đã lưu tỷ lệ. Khách thấy tỷ lệ mới ngay.');
      setDraft(null);
      revalidator.revalidate();
    } catch (err) {
      toast.error(apiErr(err, 'Chưa lưu được tỷ lệ'));
    } finally {
      setSavingWeights(false);
    }
  };

  const list = usePagedList(cards as CardRow[], (c) => [c.name, RARITY_META[c.rarity]?.label], 20);

  const saveCard = async (payload: Record<string, unknown>) => {
    try {
      if (cardDialog.card) await http.patch(`/api/admin/mystery-packs/${pack.id}/cards/${cardDialog.card.id}`, payload);
      else await http.post(`/api/admin/mystery-packs/${pack.id}/cards`, payload);
      toast.success(cardDialog.card ? 'Đã lưu thẻ' : 'Đã thêm thẻ');
      setCardDialog({ open: false, card: null });
      revalidator.revalidate();
    } catch (err) {
      toast.error(apiErr(err, 'Chưa lưu được thẻ'));
    }
  };

  const toggleCard = async (c: CardRow) => {
    try {
      await http.patch(`/api/admin/mystery-packs/${pack.id}/cards/${c.id}`, {
        status: c.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      toast.success(c.status === 'ACTIVE' ? `Đã tắt "${c.name}" khỏi lượt quay` : `Đã bật lại "${c.name}"`);
      revalidator.revalidate();
    } catch (err) {
      toast.error(apiErr(err, 'Chưa đổi được trạng thái thẻ'));
    }
  };

  const requestActivation = () => {
    if (!isActive && drawableSaved.length === 0) {
      toast.error('Thêm ít nhất 1 thẻ đang bật có tỷ lệ lớn hơn 0% trước khi mở bán.');
      return;
    }
    setActivation({ pack, to: isActive ? 'INACTIVE' : 'ACTIVE', activeOther: isActive ? null : activeOther });
  };

  // Why customers can't open right now even though the pack is on sale.
  const now = Date.now();
  const notStarted = pack.startsAt && new Date(pack.startsAt as any).getTime() > now;
  const ended = pack.endsAt && new Date(pack.endsAt as any).getTime() < now;
  const issues: string[] = [];
  if (isActive) {
    if (notStarted) issues.push(`Chưa tới ngày bán: khách mở được từ ${fmtDateTime(pack.startsAt)}.`);
    if (ended) issues.push('Đã hết thời gian bán: khách không mở được nữa. Đổi thời gian bán hoặc tạm dừng đợt.');
    if (pack.remainingStock <= 0) issues.push('Đã bán hết lượt. Tăng “Tổng lượt bán” để bán tiếp.');
    if (drawableSaved.length === 0) issues.push('Không còn thẻ nào quay được. Thêm thẻ hoặc bật lại thẻ.');
  }
  const windowState =
    !pack.startsAt && !pack.endsAt
      ? 'Không thời hạn'
      : notStarted
        ? 'Chưa bắt đầu'
        : ended
          ? 'Đã kết thúc'
          : 'Đang trong thời gian bán';

  return (
    <div className="space-y-5">
      {/* ── Header ── */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <Button asChild variant="ghost" size="icon" className="mt-1 shrink-0">
            <Link to="/admin/mystery-packs" aria-label="Về danh sách túi mù">
              <ChevronLeft className="h-5 w-5" />
            </Link>
          </Button>
          {pack.coverImageUrl ? (
            <img src={pack.coverImageUrl} alt="" className="hidden h-16 w-24 shrink-0 rounded-xl object-cover sm:block" />
          ) : (
            <div className="bg-vca-900 text-gold-300 hidden h-16 w-24 shrink-0 place-items-center rounded-xl sm:grid">
              <Gift className="h-6 w-6" />
            </div>
          )}
          <div className="min-w-0">
            {pack.label && (
              <div className="text-gold-700 dark:text-gold-300 text-[11px] font-bold tracking-[0.16em] uppercase">{pack.label}</div>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-text-main truncate text-[22px] font-bold">{pack.name}</h1>
              <StatusBadge status={pack.status} label={isActive ? 'Đang bán' : statusMeta?.label} tone={statusMeta?.tone} />
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12.5px] text-[#7a8196]">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" />
                {pack.startsAt || pack.endsAt
                  ? `${fmtDate(pack.startsAt) || '…'} → ${fmtDate(pack.endsAt) || '…'}`
                  : 'Bán không thời hạn'}
              </span>
              <span>Tạo {fmtDate(pack.createdAt)}</span>
              {!isActive && activeOther && (
                <span>
                  Đang bán:{' '}
                  <Link
                    to={`/admin/mystery-packs/${activeOther.id}`}
                    className="text-vca-700 dark:text-gold-300 font-semibold hover:underline"
                  >
                    {activeOther.name}
                  </Link>
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isActive && (
            <Button asChild variant="outline" className="rounded-xl">
              <a href="/" target="_blank" rel="noreferrer">
                <Eye className="mr-1.5 h-4 w-4" /> Xem trang khách
              </a>
            </Button>
          )}
          <Button type="button" variant="outline" className="rounded-xl" onClick={() => setEditOpen(true)}>
            <Pencil className="mr-1.5 h-4 w-4" /> Sửa thông tin
          </Button>
          <Button
            type="button"
            variant={isActive ? 'outline' : 'default'}
            className={cn(
              'rounded-xl font-bold',
              isActive && 'border-amber-300 text-amber-700 hover:bg-amber-50 dark:text-amber-400',
            )}
            onClick={requestActivation}
          >
            {isActive ? <Pause className="mr-1.5 h-4 w-4" /> : <Play className="mr-1.5 h-4 w-4" />}
            {isActive ? 'Tạm dừng bán' : 'Mở bán'}
          </Button>
          <RowActions
            label="Thao tác khác"
            actions={[
              {
                label: 'Xoá đợt túi mù',
                icon: <Trash2 className="h-4 w-4" />,
                destructive: true,
                onSelect: () => setDeletePackOpen(true),
              },
            ]}
          />
        </div>
      </div>

      {issues.length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Đợt đang bật bán nhưng khách chưa mở được</p>
            <ul className="mt-0.5 list-disc pl-4">
              {issues.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* ── KPIs ── */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Kpi
          icon={<Package className="h-4 w-4" />}
          label="Lượt đã mở"
          value={pack.openedCount.toLocaleString('vi-VN')}
          sub={`${stats.buyers.toLocaleString('vi-VN')} khách đã mua`}
        />
        <Kpi
          icon={<Layers className="h-4 w-4" />}
          label="Còn lại"
          value={pack.remainingStock.toLocaleString('vi-VN')}
          sub={`trên ${pack.totalStock.toLocaleString('vi-VN')} lượt`}
        >
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10"
            role="progressbar"
            aria-label="Lượt còn lại"
            aria-valuenow={Math.round(stockPct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="from-gold-500 to-gold-300 h-full rounded-full bg-gradient-to-r" style={{ width: `${stockPct}%` }} />
          </div>
        </Kpi>
        <Kpi
          icon={<Wallet className="h-4 w-4" />}
          label="Doanh thu"
          value={formatVnd(stats.revenue)}
          sub="Tổng tiền khách đã trả"
        />
        <Kpi
          icon={<Gift className="h-4 w-4" />}
          label="Số thẻ"
          value={cards.length.toLocaleString('vi-VN')}
          sub={`${drawableSaved.length} thẻ đang quay được`}
        />
        <Kpi
          icon={<Truck className="h-4 w-4" />}
          label="Đã giao"
          value={stats.delivered.toLocaleString('vi-VN')}
          sub={`${stats.inDelivery.toLocaleString('vi-VN')} thẻ đang giao`}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* ── Card pool ── */}
        <Panel
          title="Thẻ trong túi & tỷ lệ quay"
          description={
            draft
              ? 'Nhập % cho từng thẻ đang bật. Tổng phải đúng 100% mới lưu được.'
              : 'Thêm thẻ và nhập số lượng, hệ thống tự chia tỷ lệ (tổng 100%). Thẻ hết hàng hoặc đang tắt không được quay, phần % của nó chia đều lại cho các thẻ còn lại.'
          }
          actions={
            draft ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl"
                  disabled={savingWeights}
                  onClick={() => setDraft(null)}
                >
                  Huỷ
                </Button>
                <span
                  className={cn(
                    'self-center rounded-lg px-2.5 py-1 text-[13px] font-semibold tabular-nums',
                    draftTotal === FULL_BPS ? 'bg-emerald-500/10 text-emerald-700' : 'bg-red-500/10 text-red-700',
                  )}
                  aria-live="polite"
                >
                  Tổng {formatBps(draftTotal)}
                  {draftTotal !== FULL_BPS &&
                    (draftTotal < FULL_BPS
                      ? ` · thiếu ${formatBps(FULL_BPS - draftTotal)}`
                      : ` · thừa ${formatBps(draftTotal - FULL_BPS)}`)}
                </span>
                <Button
                  type="button"
                  className="rounded-xl font-bold"
                  disabled={savingWeights || !dirty || draftTotal !== FULL_BPS || Object.keys(weightErrors).length > 0}
                  onClick={saveWeights}
                >
                  {savingWeights && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  Lưu tỷ lệ
                </Button>
              </>
            ) : (
              <>
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" className="rounded-xl" disabled={!cards.length}>
                      <Wand2 className="mr-1.5 h-4 w-4" /> Tự chia tỷ lệ
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-72 rounded-xl p-1">
                    <DropdownMenuLabel className="text-[12px] font-normal text-[#7a8196]">
                      Điền sẵn để bạn xem trước, chưa lưu
                    </DropdownMenuLabel>
                    <DropdownMenuItem
                      className="flex-col items-start gap-0.5 rounded-lg px-2.5 py-2"
                      onSelect={() => startEditing(suggestRates(cards as any, 'quantity'))}
                    >
                      <span className="text-[13px] font-semibold">Theo số thẻ thật còn lại</span>
                      <span className="text-[12px] text-[#7a8196]">10 trên 100 thẻ = 10%</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="flex-col items-start gap-0.5 rounded-lg px-2.5 py-2"
                      onSelect={() => startEditing(suggestRates(cards as any, 'rarity'))}
                    >
                      <span className="text-[13px] font-semibold">Theo độ hiếm</span>
                      <span className="text-[12px] text-[#7a8196]">
                        Common 60% · Rare 25% · Epic 10% · Legendary 4% · Mythic 1%
                      </span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl"
                  disabled={!cards.length}
                  onClick={() => startEditing()}
                >
                  <Scale className="mr-1.5 h-4 w-4" /> Chỉnh tỷ lệ %
                </Button>
                <Button type="button" className="rounded-xl font-bold" onClick={() => setCardDialog({ open: true, card: null })}>
                  <Plus className="mr-1.5 h-4 w-4" /> Thêm thẻ
                </Button>
              </>
            )
          }
          className="min-w-0"
        >
          {cards.length === 0 ? (
            <EmptyBlock
              icon={<Gift className="h-5 w-5" />}
              title="Túi chưa có thẻ"
              hint="Thêm thẻ và nhập số lượng, hệ thống tự chia tỷ lệ để mở bán."
              action={
                <Button type="button" className="rounded-xl font-bold" onClick={() => setCardDialog({ open: true, card: null })}>
                  <Plus className="mr-1.5 h-4 w-4" /> Thêm thẻ đầu tiên
                </Button>
              }
            />
          ) : (
            <>
              {live.total > 0 && (
                <div className="mb-4 flex h-2.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10" aria-hidden>
                  {live.cards
                    .filter((c) => c.drawable)
                    .map((c) => (
                      <div
                        key={c.id}
                        title={`${c.name} · ${formatRate(c.ratePct)}`}
                        style={{ width: `${c.ratePct}%`, background: RARITY_META[c.rarity]?.color }}
                      />
                    ))}
                </div>
              )}
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <ListSearch value={list.query} onChange={list.setQuery} placeholder="Tìm thẻ theo tên hoặc độ hiếm" />
                {draft && (
                  <span className="text-[12.5px] text-[#7a8196]" aria-live="polite">
                    {dirty ? `${changed.length} thẻ đã đổi, chưa lưu` : 'Chưa có thay đổi'}
                  </span>
                )}
              </div>
              {list.filtered.length === 0 ? (
                <EmptyBlock title="Không có thẻ khớp" hint="Thử từ khoá khác." />
              ) : (
                <div className="border-line overflow-x-auto rounded-xl border dark:border-white/10">
                  <table className="w-full min-w-[760px] text-[13px]">
                    <thead className="border-line border-b bg-[#f7f8fb] text-left text-[12px] font-semibold text-[#6b7287] dark:bg-white/[0.03]">
                      <tr>
                        <th scope="col" className="w-12 px-3 py-2.5 text-center">
                          STT
                        </th>
                        <th scope="col" className="px-3 py-2.5">
                          Thẻ
                        </th>
                        <th scope="col" className="px-3 py-2.5">
                          Độ hiếm
                        </th>
                        <th scope="col" className="px-3 py-2.5 text-right">
                          Còn / Tổng
                        </th>
                        <th scope="col" className="px-3 py-2.5 text-right">
                          Đã trúng
                        </th>
                        <th scope="col" className="px-3 py-2.5 text-right">
                          Tỷ lệ cài đặt
                        </th>
                        <th scope="col" className="px-3 py-2.5 text-right">
                          Tỷ lệ
                        </th>
                        <th scope="col" className="w-11 px-2 py-2.5">
                          <span className="sr-only">Thao tác</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.pageItems.map((c, i) => {
                        const lc = liveById.get(c.id)!;
                        const err = weightErrors[c.id];
                        const rateChanged = draft && Math.abs(lc.ratePct - c.ratePct) >= 0.005;
                        return (
                          <tr
                            key={c.id}
                            onClick={() => !draft && setCardDialog({ open: true, card: c as unknown as EditableCard })}
                            className={cn(
                              'group border-line border-b transition last:border-0 dark:border-white/10',
                              !draft && 'cursor-pointer hover:bg-[#f9fafc] dark:hover:bg-white/[0.03]',
                              !lc.drawable && 'text-[#9aa1b3]',
                            )}
                          >
                            <td className="px-3 py-2.5 text-center text-[#7a8196] tabular-nums">{list.offset + i + 1}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2.5">
                                {c.imageUrl ? (
                                  <img
                                    src={c.imageUrl}
                                    alt=""
                                    className={cn('h-12 w-9 shrink-0 rounded object-cover', !lc.drawable && 'opacity-50')}
                                  />
                                ) : (
                                  <div className="bg-vca-900 text-gold-300 grid h-12 w-9 shrink-0 place-items-center rounded text-[11px]">
                                    ✧
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className={cn('max-w-[240px] truncate font-semibold', lc.drawable ? 'text-text-main' : '')}>
                                    {c.name}
                                  </div>
                                  {!lc.drawable && (
                                    <div className="text-[11.5px] font-medium text-amber-700 dark:text-amber-400">
                                      {notDrawableReason(lc)}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold">
                                <span className="h-2 w-2 rounded-full" style={{ background: RARITY_META[c.rarity]?.color }} />
                                {RARITY_META[c.rarity]?.label ?? c.rarity}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums">
                              {c.quantity == null ? (
                                <span className="text-[#7a8196]">Không giới hạn</span>
                              ) : (
                                `${(c.remainingQuantity ?? 0).toLocaleString('vi-VN')} / ${c.quantity.toLocaleString('vi-VN')}`
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{c.pulledCount.toLocaleString('vi-VN')}</td>
                            <td className="px-3 py-2.5 text-right" onClick={(e) => draft && e.stopPropagation()}>
                              {draft && draft[c.id] !== undefined ? (
                                <div>
                                  <div className="relative inline-block">
                                    <input
                                      aria-label={`Tỷ lệ (%) của ${c.name}`}
                                      inputMode="decimal"
                                      value={draft[c.id] ?? ''}
                                      onChange={(e) =>
                                        setDraft((d) => ({ ...(d ?? {}), [c.id]: e.target.value.replace(/[^\d.,]/g, '') }))
                                      }
                                      aria-invalid={Boolean(err) || undefined}
                                      className={cn(
                                        'border-line focus:border-vca-500/50 focus:ring-vca-500/10 h-8 w-24 rounded-lg border bg-white pr-6 pl-2 text-right font-mono text-[13px] tabular-nums outline-none focus:ring-4 dark:bg-white/[0.03]',
                                        draftBps[c.id] !== savedBps[c.id] && 'border-vca-500/60 bg-vca-50/60',
                                        err && 'border-red-400',
                                      )}
                                    />
                                    <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[12px] text-[#7a8196]">
                                      %
                                    </span>
                                  </div>
                                  {err && <div className="mt-0.5 text-[11px] font-medium text-red-500">{err}</div>}
                                </div>
                              ) : c.status === 'ACTIVE' ? (
                                <span className="font-mono tabular-nums">{formatBps(savedBps[c.id] ?? 0)}</span>
                              ) : (
                                <span className="text-[#9aa1b3]">Đang tắt</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums">
                              <b className={cn(lc.drawable ? 'text-text-main' : '')}>{formatRate(lc.ratePct)}</b>
                              {rateChanged && (
                                <div className="text-[11px] text-[#9aa1b3] line-through">{formatRate(c.ratePct)}</div>
                              )}
                            </td>
                            <td className="px-2 py-2.5 text-right">
                              <RowActions
                                actions={[
                                  {
                                    label: 'Sửa thẻ',
                                    icon: <Pencil className="h-4 w-4" />,
                                    onSelect: () => setCardDialog({ open: true, card: c as unknown as EditableCard }),
                                  },
                                  {
                                    label: c.status === 'ACTIVE' ? 'Tắt khỏi lượt quay' : 'Bật lại vào lượt quay',
                                    icon: c.status === 'ACTIVE' ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />,
                                    onSelect: () => toggleCard(c),
                                    disabled: Boolean(draft),
                                  },
                                  {
                                    label: 'Xoá thẻ',
                                    icon: <Trash2 className="h-4 w-4" />,
                                    destructive: true,
                                    separated: true,
                                    onSelect: () => setDeleteCard(c),
                                  },
                                ]}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="border-line border-t bg-[#f7f8fb] text-[12.5px] dark:border-white/10 dark:bg-white/[0.03]">
                      <tr>
                        <td colSpan={5} className="px-3 py-2.5 font-semibold text-[#5b6478] dark:text-white/70">
                          {live.cards.filter((c) => c.drawable).length} thẻ đang quay được
                        </td>
                        <td className="text-text-main px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                          {formatBps(draft ? draftTotal : activeCards.length ? FULL_BPS : 0)}
                        </td>
                        <td className="text-text-main px-3 py-2.5 text-right font-bold tabular-nums">
                          {live.total > 0 ? '100%' : '0%'}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                  <DataPager
                    page={list.page}
                    pageCount={list.pageCount}
                    pageSize={list.pageSize}
                    shown={list.filtered.length}
                    onPage={list.setPage}
                    onPageSize={list.setPageSize}
                    unit="thẻ"
                  />
                </div>
              )}
            </>
          )}
        </Panel>

        {/* ── Side column ── */}
        <div className="space-y-5">
          <Panel
            title={
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Tỷ lệ khách hàng nhìn thấy
              </span>
            }
            description="Đúng bằng tỷ lệ hệ thống dùng để quay. Không có tỷ lệ hiển thị riêng."
          >
            {shownOdds.length === 0 && (!draft || draftOdds.length === 0) ? (
              <p className="text-[13px] text-[#7a8196]">
                Chưa có thẻ nào quay được, trang khách sẽ ghi “Tỷ lệ sẽ hiện khi túi được mở bán”.
              </p>
            ) : (
              <table className="w-full text-[13px]">
                <thead className="text-[11.5px] font-semibold text-[#7a8196]">
                  <tr>
                    <th scope="col" className="pb-2 text-left">
                      Độ hiếm
                    </th>
                    <th scope="col" className="pb-2 text-right">
                      Khách đang thấy
                    </th>
                    {dirty && (
                      <th scope="col" className="pb-2 text-right">
                        Sau khi lưu
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(dirty ? draftOdds.map((g) => g.rarity) : shownOdds.map((g) => g.rarity))
                    .concat(dirty ? shownOdds.map((g) => g.rarity).filter((r) => !draftOdds.some((g) => g.rarity === r)) : [])
                    .map((rarity) => {
                      const s = shownOdds.find((g) => g.rarity === rarity);
                      const d = draftOdds.find((g) => g.rarity === rarity);
                      return (
                        <tr key={rarity} className="border-line border-t dark:border-white/10">
                          <td className="py-2">
                            <span className="text-text-main inline-flex items-center gap-1.5 font-semibold">
                              <span className="h-2 w-2 rounded-full" style={{ background: RARITY_META[rarity]?.color }} />
                              {RARITY_META[rarity]?.label}
                              <span className="font-normal text-[#9aa1b3]">· {(d ?? s)?.count ?? 0} thẻ</span>
                            </span>
                          </td>
                          <td className="text-text-main py-2 text-right font-bold tabular-nums">{formatRate(s?.pct ?? 0)}</td>
                          {dirty && (
                            <td className="text-vca-700 dark:text-gold-300 py-2 text-right font-bold tabular-nums">
                              {formatRate(d?.pct ?? 0)}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            )}
            <p className="mt-3 rounded-lg bg-[#f7f8fb] px-3 py-2 text-[12px] text-[#5b6478] dark:bg-white/[0.04] dark:text-white/60">
              Trang khách hiện tỷ lệ từng lá trong mục “Xem đủ các lá”. Tỷ lệ của mỗi lượt đã quay được lưu lại trong “Lượt mở gần
              đây”.
            </p>
          </Panel>

          <Panel
            title="Gói giá"
            description={`Mỗi gói là một nút mở trên trang khách. Mỗi lần mở tối đa ${tiers[tiers.length - 1].pulls} lượt.`}
            actions={
              <Button type="button" variant="ghost" size="sm" className="rounded-lg" onClick={() => setEditOpen(true)}>
                <Pencil className="mr-1 h-3.5 w-3.5" /> Sửa giá
              </Button>
            }
          >
            <TierSummary tiers={tiers} />
            {!pack.priceTiers && (
              <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-400">
                Đợt cũ chưa đặt gói riêng: đang bán theo giá lẻ × số lượt. Bấm “Sửa giá” để đặt gói.
              </p>
            )}
          </Panel>

          <Panel
            title="Thời gian bán"
            actions={
              <Button type="button" variant="ghost" size="sm" className="rounded-lg" onClick={() => setEditOpen(true)}>
                <Pencil className="mr-1 h-3.5 w-3.5" /> Đổi
              </Button>
            }
          >
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-[#7a8196]">Bắt đầu</dt>
                <dd className="text-text-main font-semibold">{pack.startsAt ? fmtDateTime(pack.startsAt) : 'Ngay khi mở bán'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#7a8196]">Kết thúc</dt>
                <dd className="text-text-main font-semibold">{pack.endsAt ? fmtDateTime(pack.endsAt) : 'Đến khi hết lượt'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#7a8196]">Tình trạng</dt>
                <dd className={cn('font-semibold', ended ? 'text-amber-700 dark:text-amber-400' : 'text-text-main')}>
                  {windowState}
                </dd>
              </div>
            </dl>
          </Panel>
        </div>
      </div>

      {/* ── Recent pulls ── */}
      <Panel title="Lượt mở gần đây" description="30 lượt mới nhất của đợt này, kèm tỷ lệ của lá trúng tại thời điểm quay.">
        {pulls.length === 0 ? (
          <EmptyBlock
            title="Chưa có lượt mở nào"
            hint={isActive ? 'Lượt mở của khách sẽ hiện ở đây.' : 'Mở bán để khách bắt đầu mở túi.'}
          />
        ) : (
          <div className="border-line overflow-x-auto rounded-xl border dark:border-white/10">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead className="border-line border-b bg-[#f7f8fb] text-left text-[12px] font-semibold text-[#6b7287] dark:bg-white/[0.03]">
                <tr>
                  <th scope="col" className="w-12 px-3 py-2.5 text-center">
                    STT
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Thời gian
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Khách
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Thẻ trúng
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Gói
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Tỷ lệ lúc quay
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Giá mỗi lượt
                  </th>
                </tr>
              </thead>
              <tbody>
                {pulls.map((p, i) => (
                  <tr key={p.id} className="border-line border-b last:border-0 dark:border-white/10">
                    <td className="px-3 py-2.5 text-center text-[#7a8196] tabular-nums">{i + 1}</td>
                    <td className="px-3 py-2.5 text-[12.5px] whitespace-nowrap text-[#5b6478] dark:text-white/70">
                      {fmtDateTime(p.createdAt)}
                    </td>
                    <td className="px-3 py-2.5 text-[12.5px]">{p.userEmail}</td>
                    <td className="text-text-main px-3 py-2.5 font-semibold">
                      <span
                        className="mr-1.5 inline-block h-2 w-2 rounded-full"
                        style={{ background: RARITY_META[p.cardRarity]?.color }}
                      />
                      {p.cardName}
                    </td>
                    <td className="px-3 py-2.5 text-[12.5px] text-[#5b6478] dark:text-white/70">
                      {Number(p.batchSize) > 1 ? `Gói ${Number(p.batchSize)} lượt` : '1 lượt'}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatBps(p.rateBps)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatVnd(p.pricePaid)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <CardDialog
        open={cardDialog.open}
        card={cardDialog.card}
        packCards={cards as any}
        onOpenChange={(v) => setCardDialog((s) => ({ ...s, open: v }))}
        onSubmit={saveCard}
      />

      <PackFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        initial={packToValues(pack, tiers)}
        openedCount={pack.openedCount}
        onSubmit={async (payload) => {
          try {
            await http.patch(`/api/admin/mystery-packs/${pack.id}`, payload);
            toast.success('Đã lưu thông tin túi mù');
            setEditOpen(false);
            revalidator.revalidate();
          } catch (err) {
            throw new Error(apiErr(err, 'Chưa lưu được'));
          }
        }}
      />

      <ActivationConfirm target={activation} onClose={() => setActivation(null)} onDone={() => revalidator.revalidate()} />

      <ConfirmDialog
        open={Boolean(deleteCard)}
        onOpenChange={(v) => !v && !busy && setDeleteCard(null)}
        loading={busy}
        title={`Xoá thẻ "${deleteCard?.name ?? ''}" khỏi túi?`}
        description="Thẻ sẽ không còn được quay, tỷ lệ các thẻ còn lại tăng tương ứng. Lịch sử các lượt đã trúng vẫn được giữ."
        confirmLabel="Xoá thẻ"
        cancelLabel="Huỷ"
        onConfirm={async () => {
          if (!deleteCard) return;
          setBusy(true);
          try {
            await http.delete(`/api/admin/mystery-packs/${pack.id}/cards/${deleteCard.id}`);
            toast.success(`Đã xoá "${deleteCard.name}"`);
            setDeleteCard(null);
            revalidator.revalidate();
          } catch (err) {
            toast.error(apiErr(err, 'Chưa xoá được thẻ'));
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={deletePackOpen}
        onOpenChange={(v) => !busy && setDeletePackOpen(v)}
        loading={busy}
        title={`Xoá đợt "${pack.name}"?`}
        description={
          isActive
            ? 'Đợt này đang bán: khách sẽ không mở được nữa và trang chủ sẽ trống. Thẻ khách đã trúng và lịch sử vẫn được giữ.'
            : 'Đợt sẽ bị ẩn khỏi danh sách. Thẻ khách đã trúng và lịch sử vẫn được giữ.'
        }
        confirmLabel="Xoá đợt"
        cancelLabel="Huỷ"
        onConfirm={async () => {
          setBusy(true);
          try {
            await http.delete(`/api/admin/mystery-packs/${pack.id}`);
            toast.success('Đã xoá đợt túi mù');
            setDraft(null);
            navigate('/admin/mystery-packs');
          } catch (err) {
            toast.error(apiErr(err, 'Chưa xoá được'));
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(v) => !v && blocker.state === 'blocked' && blocker.reset()}
        title="Rời trang khi chưa lưu tỷ lệ?"
        description={`${changed.length} thẻ đã đổi tỷ lệ nhưng chưa lưu. Rời trang sẽ bỏ các thay đổi này.`}
        confirmLabel="Bỏ thay đổi và rời trang"
        cancelLabel="Ở lại"
        onConfirm={() => {
          if (blocker.state === 'blocked') blocker.proceed();
        }}
      />
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error)
    ? error.status === 404
    : /không tìm thấy/i.test(String((error as Error)?.message ?? ''));
  return (
    <div className="space-y-3">
      <Link
        to="/admin/mystery-packs"
        className="text-vca-700 inline-flex items-center gap-1 text-[13px] font-semibold hover:underline"
      >
        <ChevronLeft className="h-4 w-4" /> Về danh sách túi mù
      </Link>
      <div
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
        role="alert"
      >
        <p className="font-semibold">{notFound ? 'Không tìm thấy đợt túi mù này' : 'Chưa tải được trang túi mù'}</p>
        <p className="mt-1">{notFound ? 'Đợt có thể đã bị xoá.' : 'Bạn thử tải lại trang nhé.'}</p>
        {!notFound && (
          <Button type="button" variant="outline" className="mt-3 rounded-xl" onClick={() => window.location.reload()}>
            Tải lại trang
          </Button>
        )}
      </div>
    </div>
  );
}
