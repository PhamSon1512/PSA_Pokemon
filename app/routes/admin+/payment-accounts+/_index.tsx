import type { Route } from './+types/_index';
import type { PaymentAccountErrors, PaymentAccountInput } from '~/lib/vn-banks';
import type { WalletConfigInput } from '~/lib/wallet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { data, useFetcher, useRevalidator } from 'react-router';
import { AlertTriangle, Check, ChevronsUpDown, Copy, ImageOff, Landmark, Pencil, Plus, QrCode, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { getDb } from '~/.server/db';
import { requireAdminSession } from '~/.server/guard';
import { recordAuditLog } from '~/.server/services/audit-log.service';
import {
  createPaymentAccount,
  deletePaymentAccount,
  listPaymentAccounts,
  PaymentAccountValidationError,
  restorePaymentAccount,
  setPaymentAccountActive,
  updatePaymentAccount,
} from '~/.server/services/payment-account.service';
import { getAllSettings, updateSettingsMap } from '~/.server/services/settings.service';
import { getWalletConfig } from '~/.server/services/wallet.service';
import { DataPager, FieldError, FieldLabel, ImageDropzone, Panel, RowActions, usePagedList } from '~/components/admin/kit';
import {
  ErrorSummary,
  focusField,
  MarkedTabs,
  PreviewFrame,
  SaveBar,
  TabPanel,
  useLeaveGuard,
  useShownErrors,
  useUrlTab,
} from '~/components/admin/settings-kit';
import { Button } from '~/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '~/components/ui/command';
import { ConfirmDialog } from '~/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { EmptyBlock, ListSearch, normalizeText } from '~/components/ui/list-controls';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';
import { StatusBadge } from '~/components/ui/status-badge';
import { Switch } from '~/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import { cn } from '~/lib/utils';
import { findBank, OTHER_BANK_CODE, toAccountHolderName, validatePaymentAccount, VN_BANKS } from '~/lib/vn-banks';
import { buildTransferQr, formatVnd, validateWalletConfig } from '~/lib/wallet';

type Account = {
  id: string;
  bankCode: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  qrImageUrl: string | null;
  note: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  isDefault: boolean;
  createdAt: string | Date;
};

export async function loader({ request, context }: Route.LoaderArgs) {
  const { headers } = await requireAdminSession(request, context);
  const db = getDb(context);
  const [accounts, config] = await Promise.all([listPaymentAccounts(db), getWalletConfig(db as any)]);
  const wallet: WalletConfigInput = {
    topupMin: String(config.minTopup),
    topupMax: String(config.maxTopup),
    topupPrefix: config.prefix,
    requireContent: config.requireContent,
  };
  return data({ accounts, wallet }, headers ? { headers } : undefined);
}

type ActionResult = { ok: boolean; message: string; errors?: Record<string, string>; intent?: string; id?: string; undo?: unknown };

export async function action({ request, context }: Route.ActionArgs) {
  const { user } = await requireAdminSession(request, context);
  const db = getDb(context);
  let body: any;
  try {
    body = await request.json();
  } catch {
    return data<ActionResult>({ ok: false, message: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }
  const intent = String(body?.intent ?? '');
  const audit = (action: string, summary: string, resourceId?: string, metadata?: Record<string, unknown>) =>
    recordAuditLog(db as any, {
      actorId: user.id,
      actorEmail: user.email,
      action,
      resource: action.startsWith('WALLET') ? 'settings' : 'payment_accounts',
      resourceId,
      summary,
      metadata,
      ip: request.headers.get('cf-connecting-ip'),
    });

  try {
    switch (intent) {
      case 'create': {
        const created = await createPaymentAccount(db, body.account as PaymentAccountInput);
        await audit('PAYMENT_ACCOUNT_CREATED', `Thêm tài khoản nhận tiền ${created.bankName} ${created.accountNo}`, created.id);
        return data<ActionResult>({
          ok: true,
          intent,
          id: created.id,
          message:
            created.status === 'ACTIVE'
              ? `Đã thêm ${created.bankName} ${created.accountNo} và đặt làm tài khoản nhận tiền`
              : `Đã thêm ${created.bankName} ${created.accountNo} (đang tắt nhận tiền)`,
        });
      }
      case 'update': {
        const updated = await updatePaymentAccount(db, String(body.id), body.account as PaymentAccountInput);
        await audit('PAYMENT_ACCOUNT_UPDATED', `Sửa tài khoản nhận tiền ${updated.bankName} ${updated.accountNo}`, updated.id);
        return data<ActionResult>({ ok: true, intent, id: updated.id, message: `Đã lưu ${updated.bankName} ${updated.accountNo}` });
      }
      case 'activate': {
        const before = (await listPaymentAccounts(db)).find((a) => a.status === 'ACTIVE');
        const acc = await setPaymentAccountActive(db, String(body.id), !!body.active);
        await audit(
          'PAYMENT_ACCOUNT_ACTIVATED',
          body.active ? `Bật nhận tiền: ${acc.bankName} ${acc.accountNo}` : `Tắt nhận tiền: ${acc.bankName} ${acc.accountNo}`,
          acc.id,
          { previousActiveId: before?.id ?? null },
        );
        return data<ActionResult>({
          ok: true,
          intent,
          id: acc.id,
          undo: { previousActiveId: before?.id ?? null },
          message: body.active
            ? `${acc.bankName} ${acc.accountNo} đang nhận tiền${before && before.id !== acc.id ? `; đã tắt ${before.bankName} ${before.accountNo}` : ''}`
            : `Đã tắt nhận tiền ${acc.bankName} ${acc.accountNo}. Khách sẽ chưa nạp ví được cho tới khi bật một tài khoản.`,
        });
      }
      case 'restore-active': {
        // Undo of "activate": bring back the account that was active before (or switch all off).
        const prevId = body.previousActiveId ? String(body.previousActiveId) : null;
        if (prevId) await setPaymentAccountActive(db, prevId, true);
        else if (body.id) await setPaymentAccountActive(db, String(body.id), false);
        await audit('PAYMENT_ACCOUNT_ACTIVATED', 'Hoàn tác thay đổi tài khoản nhận tiền', prevId ?? undefined);
        return data<ActionResult>({ ok: true, intent, message: 'Đã hoàn tác' });
      }
      case 'delete': {
        await deletePaymentAccount(db, String(body.id));
        await audit('PAYMENT_ACCOUNT_DELETED', `Xoá tài khoản nhận tiền ${body.label ?? body.id}`, String(body.id));
        return data<ActionResult>({ ok: true, intent, id: String(body.id), message: `Đã xoá ${body.label ?? 'tài khoản'}` });
      }
      case 'restore': {
        await restorePaymentAccount(db, String(body.id));
        await audit('PAYMENT_ACCOUNT_RESTORED', `Khôi phục tài khoản nhận tiền ${body.label ?? body.id}`, String(body.id));
        return data<ActionResult>({ ok: true, intent, message: 'Đã khôi phục tài khoản (đang tắt nhận tiền)' });
      }
      case 'wallet': {
        const { updates, errors } = validateWalletConfig(body.wallet as WalletConfigInput);
        if (Object.keys(errors).length)
          return data<ActionResult>(
            { ok: false, intent, errors: errors as Record<string, string>, message: 'Vui lòng sửa các ô báo lỗi' },
            { status: 400 },
          );
        const before = await getAllSettings(db);
        const changed = Object.entries(updates).filter(([k, v]) => before[k] !== v);
        if (changed.length) {
          await updateSettingsMap(db, Object.fromEntries(changed));
          await audit(
            'WALLET_SETTINGS_UPDATED',
            `Cập nhật cài đặt ví VCA: ${changed.map(([k]) => k).join(', ')}`,
            undefined,
            Object.fromEntries(changed.map(([k, v]) => [k, { from: before[k] ?? null, to: v }])),
          );
        }
        const toggled = changed.some(([k]) => k === 'wallet.require_transfer_content');
        return data<ActionResult>({
          ok: true,
          intent,
          message: !changed.length
            ? 'Không có thay đổi nào'
            : toggled && changed.length === 1
              ? updates['wallet.require_transfer_content'] === 'true'
                ? 'Đã bật nội dung chuyển khoản theo cú pháp. Lệnh nạp mới sẽ có nội dung riêng.'
                : 'Đã tắt cú pháp. Khách chuyển khoản với nội dung bất kỳ, bạn đối chiếu và duyệt thủ công.'
              : 'Đã lưu cài đặt ví VCA',
        });
      }
      default:
        return data<ActionResult>({ ok: false, message: 'Thao tác không hợp lệ' }, { status: 400 });
    }
  } catch (err: any) {
    if (err instanceof PaymentAccountValidationError) {
      return data<ActionResult>(
        { ok: false, intent, errors: err.fieldErrors as Record<string, string>, message: err.message },
        { status: 400 },
      );
    }
    const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
    return data<ActionResult>(
      { ok: false, intent, message: status < 500 ? err.message : 'Không lưu được, vui lòng thử lại' },
      { status },
    );
  }
}

export const meta: Route.MetaFunction = () => [{ title: 'Thanh toán VietQR — Quản trị VCA TCG' }];

const TABS = ['accounts', 'wallet'] as const;
type Tab = (typeof TABS)[number];

function BankLogo({ code, className }: { code: string; className?: string }) {
  const bank = findBank(code);
  const [broken, setBroken] = useState(false);
  if (!bank || broken)
    return (
      <span
        className={cn(
          'text-vca-700 dark:text-gold-300 grid shrink-0 place-items-center rounded-lg bg-[#eef1f6] dark:bg-white/10',
          className,
        )}
      >
        <Landmark className="h-1/2 w-1/2" />
      </span>
    );
  return (
    <span className={cn('ring-line grid shrink-0 place-items-center overflow-hidden rounded-lg bg-white ring-1', className)}>
      <img src={bank.logo} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-contain p-0.5" />
    </span>
  );
}

export default function AdminPaymentAccountsPage({ loaderData }: Route.ComponentProps) {
  const { accounts, wallet } = loaderData as unknown as { accounts: Account[]; wallet: WalletConfigInput };
  const [tab, setTab] = useUrlTab(TABS, 'accounts');
  const active = accounts.find((a) => a.status === 'ACTIVE') ?? null;

  return (
    <div className="flex flex-col gap-5 p-6">
      <div>
        <h1 className="text-text-main text-[22px] font-bold tracking-tight">Thanh toán VietQR</h1>
        <p className="mt-1 text-[13px] text-[#7a8196]">
          Tài khoản ngân hàng nhận tiền khi khách nạp ví VCA, và cách khách ghi nội dung chuyển khoản. Ô có dấu{' '}
          <span className="text-red-500">*</span> là bắt buộc.
        </p>
      </div>

      <MarkedTabs<Tab>
        label="Thanh toán VietQR"
        idPrefix="pa"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'accounts', label: `Tài khoản nhận tiền (${accounts.length})`, icon: <Landmark className="h-4 w-4" /> },
          { value: 'wallet', label: 'Nạp ví VCA', icon: <Wallet className="h-4 w-4" /> },
        ]}
      />

      <TabPanel value="accounts" current={tab} idPrefix="pa">
        <AccountsSection accounts={accounts} active={active} wallet={wallet} />
      </TabPanel>
      <TabPanel value="wallet" current={tab} idPrefix="pa">
        <WalletSection initial={wallet} active={active} />
      </TabPanel>
    </div>
  );
}

/* ═════════════════════════ Accounts ═════════════════════════ */

function AccountsSection({ accounts, active, wallet }: { accounts: Account[]; active: Account | null; wallet: WalletConfigInput }) {
  const fetcher = useFetcher<ActionResult>();
  const revalidator = useRevalidator();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const list = usePagedList(accounts, (a) => [a.bankName, a.bankCode, a.accountNo, a.accountName, a.note]);
  const lastSent = useRef<any>(null);

  const send = (payload: any) => {
    lastSent.current = payload;
    fetcher.submit(payload, { method: 'post', encType: 'application/json' });
  };

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const res = fetcher.data;
    setPendingId(null);
    const sent = lastSent.current;
    if (!res.ok) {
      toast.error(res.message, { action: sent ? { label: 'Thử lại', onClick: () => send(sent) } : undefined });
      return;
    }
    if (res.intent === 'activate') {
      const undo = res.undo as { previousActiveId: string | null };
      toast.success(res.message, {
        duration: 10_000,
        action: {
          label: 'Hoàn tác',
          onClick: () => send({ intent: 'restore-active', previousActiveId: undo.previousActiveId, id: res.id }),
        },
      });
    } else if (res.intent === 'delete') {
      toast.success(res.message, {
        duration: 10_000,
        action: { label: 'Hoàn tác', onClick: () => send({ intent: 'restore', id: res.id, label: sent?.label }) },
      });
    } else toast.success(res.message);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const toggleActive = (a: Account, on: boolean) => {
    setPendingId(a.id);
    send({ intent: 'activate', id: a.id, active: on });
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Panel
        title="Tài khoản nhận tiền"
        description="Chỉ một tài khoản nhận tiền tại một thời điểm. Bật tài khoản này thì tài khoản đang bật sẽ tự tắt."
        actions={
          <Button type="button" onClick={() => setEditing('new')} className="rounded-xl font-semibold">
            <Plus className="mr-1.5 h-4 w-4" /> Thêm tài khoản
          </Button>
        }
        className="min-w-0"
      >
        {!active && accounts.length > 0 && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Chưa có tài khoản nào đang nhận tiền nên khách chưa nạp ví được. Bật “Nhận tiền” cho một tài khoản bên dưới.
          </div>
        )}
        {accounts.length === 0 ? (
          <EmptyBlock
            icon={<Landmark className="h-5 w-5" />}
            title="Chưa có tài khoản ngân hàng nào"
            hint="Thêm tài khoản để khách quét mã VietQR và nạp tiền vào ví."
            action={
              <Button type="button" onClick={() => setEditing('new')} className="rounded-xl">
                <Plus className="mr-1.5 h-4 w-4" /> Thêm tài khoản đầu tiên
              </Button>
            }
          />
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <ListSearch value={list.query} onChange={list.setQuery} placeholder="Tìm ngân hàng, số tài khoản…" />
            </div>
            <div className="border-line overflow-x-auto rounded-xl border dark:border-white/10">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12 text-center">STT</TableHead>
                    <TableHead>Ngân hàng</TableHead>
                    <TableHead>Số tài khoản</TableHead>
                    <TableHead>Ảnh QR</TableHead>
                    <TableHead>Nhận tiền</TableHead>
                    <TableHead className="w-12">
                      <span className="sr-only">Thao tác</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.pageItems.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-[13px] text-[#7a8196]">
                        Không tìm thấy tài khoản khớp “{list.query}”.
                      </TableCell>
                    </TableRow>
                  ) : (
                    list.pageItems.map((a, i) => {
                      const on = a.status === 'ACTIVE';
                      const busy = pendingId === a.id && fetcher.state !== 'idle';
                      return (
                        <TableRow key={a.id} className="group cursor-pointer" onClick={() => setEditing(a)}>
                          <TableCell className="text-center text-[12.5px] text-[#7a8196] tabular-nums">
                            {list.offset + i + 1}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <BankLogo code={a.bankCode} className="h-9 w-14" />
                              <div className="min-w-0">
                                <div className="text-text-main truncate text-[13.5px] font-semibold">{a.bankName}</div>
                                <div className="truncate text-[12px] text-[#7a8196]">{a.accountName}</div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-[13px] font-semibold tracking-wide">{a.accountNo}</TableCell>
                          <TableCell>
                            {findBank(a.bankCode) ? (
                              <StatusBadge status="VIETQR" label="VietQR tự sinh" tone="success" />
                            ) : a.qrImageUrl ? (
                              <img
                                src={a.qrImageUrl}
                                alt={`QR ${a.bankName}`}
                                className="ring-line h-10 w-10 rounded-md object-contain ring-1"
                              />
                            ) : (
                              <StatusBadge status="NO_QR" label="Thiếu ảnh QR" tone="warning" />
                            )}
                          </TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <label className="flex items-center gap-2">
                              <Switch
                                checked={on}
                                disabled={busy}
                                onCheckedChange={(v) => toggleActive(a, v)}
                                aria-label={`${on ? 'Tắt' : 'Bật'} nhận tiền cho ${a.bankName} ${a.accountNo}`}
                              />
                              <StatusBadge
                                status={a.status}
                                label={on ? 'Đang nhận tiền' : 'Đang tắt'}
                                tone={on ? 'success' : 'neutral'}
                              />
                            </label>
                          </TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <RowActions
                              label={`Thao tác cho ${a.bankName} ${a.accountNo}`}
                              actions={[
                                { label: 'Sửa', icon: <Pencil className="h-4 w-4" />, onSelect: () => setEditing(a) },
                                ...(on
                                  ? []
                                  : [
                                      {
                                        label: 'Bật nhận tiền',
                                        icon: <Check className="h-4 w-4" />,
                                        onSelect: () => toggleActive(a, true),
                                      },
                                    ]),
                                {
                                  label: 'Xoá',
                                  icon: <Trash2 className="h-4 w-4" />,
                                  destructive: true,
                                  separated: true,
                                  onSelect: () => {
                                    if (on)
                                      toast.error('Tài khoản đang nhận tiền nên chưa xoá được. Hãy bật tài khoản khác trước.');
                                    else setDeleting(a);
                                  },
                                },
                              ]}
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
              <DataPager
                page={list.page}
                pageCount={list.pageCount}
                pageSize={list.pageSize}
                shown={list.filtered.length}
                onPage={list.setPage}
                onPageSize={list.setPageSize}
                unit="tài khoản"
              />
            </div>
          </>
        )}
      </Panel>

      <PreviewFrame title="Khách đang thấy" hint="Bước chuyển khoản khi nạp ví">
        <CustomerTransferPreview account={active} wallet={wallet} />
      </PreviewFrame>

      {editing && (
        <AccountDialog
          key={editing === 'new' ? 'new' : editing.id}
          account={editing === 'new' ? null : editing}
          hasActive={!!active}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            revalidator.revalidate();
          }}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={`Xoá tài khoản ${deleting?.bankName ?? ''} ${deleting?.accountNo ?? ''}?`}
        description="Tài khoản sẽ biến mất khỏi danh sách. Các lệnh nạp cũ vẫn giữ thông tin. Bạn có thể bấm “Hoàn tác” ngay sau khi xoá."
        confirmLabel="Xoá tài khoản"
        cancelLabel="Giữ lại"
        variant="destructive"
        onConfirm={() => {
          if (!deleting) return;
          send({ intent: 'delete', id: deleting.id, label: `${deleting.bankName} ${deleting.accountNo}` });
          setDeleting(null);
        }}
      />
    </div>
  );
}

function CustomerTransferPreview({
  account,
  wallet,
  contentRequired,
}: {
  account: Account | null;
  wallet: WalletConfigInput;
  contentRequired?: boolean;
}) {
  const required = contentRequired ?? wallet.requireContent;
  if (!account)
    return (
      <div className="border-line rounded-xl border border-dashed p-6 text-center text-[13px] text-[#7a8196] dark:border-white/10">
        <QrCode className="mx-auto mb-2 h-8 w-8 opacity-40" />
        Chưa có tài khoản đang nhận tiền — khách sẽ thấy thông báo “chưa cấu hình tài khoản nhận tiền”.
      </div>
    );
  const sample = `${(wallet.topupPrefix || 'VCA').toUpperCase()} NAP8K2P1QX`;
  const previewQr =
    findBank(account.bankCode) || account.qrImageUrl ? buildTransferQr(account, 100_000, required ? sample : '') : null;
  return (
    <div className="rounded-2xl bg-[#f7f8fb] p-3 text-[12px] dark:bg-white/[0.03]">
      <div className="mx-auto mb-3 w-fit rounded-xl bg-white p-2 shadow-xs">
        {previewQr ? (
          <img src={previewQr.src} alt="Mã QR khách sẽ quét" className="h-36 w-36 object-contain" />
        ) : (
          <div className="grid h-36 w-36 place-items-center text-center text-[11px] text-amber-700">
            <span>
              <ImageOff className="mx-auto mb-1 h-6 w-6" />
              Thiếu ảnh QR — bấm Sửa để tải lên
            </span>
          </div>
        )}
      </div>
      <dl className="divide-y divide-white overflow-hidden rounded-xl bg-white/60 dark:divide-white/5 dark:bg-white/[0.03]">
        {[
          ['Ngân hàng', account.bankName],
          ['Số tài khoản', account.accountNo],
          ['Chủ tài khoản', account.accountName],
          ['Số tiền', formatVnd(100_000)],
        ].map(([k, val]) => (
          <div key={k} className="flex justify-between gap-2 px-3 py-1.5">
            <dt className="text-[#7a8196]">{k}</dt>
            <dd className="text-text-main text-right font-semibold">{val}</dd>
          </div>
        ))}
        {required ? (
          <div className="flex items-center justify-between gap-2 bg-amber-50 px-3 py-2 dark:bg-amber-500/10">
            <dt className="font-semibold text-amber-800 dark:text-amber-300">Nội dung CK (bắt buộc)</dt>
            <dd className="flex items-center gap-1 font-mono font-bold text-amber-900 dark:text-amber-200">
              {sample} <Copy className="h-3 w-3" />
            </dd>
          </div>
        ) : (
          <div className="flex justify-between gap-2 px-3 py-1.5">
            <dt className="text-[#7a8196]">Nội dung CK</dt>
            <dd className="text-text-main font-semibold">Ghi tùy ý</dd>
          </div>
        )}
      </dl>
      {account.note && <p className="mt-2 text-[11.5px] text-[#7a8196]">{account.note}</p>}
    </div>
  );
}

/* ───────────── Add / edit dialog ───────────── */

const EMPTY_ACCOUNT: PaymentAccountInput = {
  bankCode: '',
  bankName: '',
  accountNo: '',
  accountName: '',
  qrImageUrl: null,
  note: '',
};
const ACCOUNT_LABEL: Record<string, string> = {
  bankCode: 'Ngân hàng',
  bankName: 'Tên ngân hàng',
  accountNo: 'Số tài khoản',
  accountName: 'Tên chủ tài khoản',
  qrImageUrl: 'Ảnh mã QR',
  note: 'Ghi chú cho khách',
};

function AccountDialog({
  account,
  hasActive,
  onClose,
  onSaved,
}: {
  account: Account | null;
  hasActive: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const fetcher = useFetcher<ActionResult>();
  const initial: PaymentAccountInput = account
    ? {
        bankCode: findBank(account.bankCode) ? account.bankCode : OTHER_BANK_CODE,
        bankName: account.bankName,
        accountNo: account.accountNo,
        accountName: account.accountName,
        qrImageUrl: account.qrImageUrl,
        note: account.note ?? '',
      }
    : EMPTY_ACCOUNT;
  const [v, setV] = useState<PaymentAccountInput>(initial);
  const [activate, setActivate] = useState(!hasActive);
  const [summary, setSummary] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const saving = fetcher.state !== 'idle';
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const all = useMemo(() => validatePaymentAccount(v).errors as Record<string, string | undefined>, [v]);
  const { shown, blur, showAll, replace } = useShownErrors(all);

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    if (fetcher.data.ok) {
      toast.success(fetcher.data.message);
      onSaved();
    } else {
      replace(fetcher.data.errors ?? {});
      setSummary(true);
      toast.error(fetcher.data.message, { description: 'Thông tin bạn nhập vẫn được giữ nguyên.' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const set = <K extends keyof PaymentAccountInput>(k: K, val: PaymentAccountInput[K]) => setV((x) => ({ ...x, [k]: val }));

  const submit = () => {
    if (!showAll()) {
      setSummary(true);
      const first = Object.keys(all).find((k) => all[k]);
      if (first) focusField(`pa-${first}`);
      return;
    }
    setSummary(false);
    fetcher.submit(
      account
        ? { intent: 'update', id: account.id, account: v }
        : { intent: 'create', account: { ...v, status: activate ? 'ACTIVE' : 'INACTIVE' } },
      { method: 'post', encType: 'application/json' },
    );
  };

  const requestClose = () => {
    if (dirty && !saving) setConfirmClose(true);
    else onClose();
  };

  const isOther = v.bankCode === OTHER_BANK_CODE;
  const field = (
    k: 'accountNo' | 'accountName' | 'note',
    opts: {
      required?: boolean;
      placeholder: string;
      hint?: string;
      mono?: boolean;
      transform?: (s: string) => string;
      inputMode?: 'numeric';
    },
  ) => {
    const id = `pa-${k}`;
    const err = shown[k];
    return (
      <div>
        <FieldLabel htmlFor={id} required={opts.required} hint={opts.required ? undefined : '(không bắt buộc)'}>
          {ACCOUNT_LABEL[k]}
        </FieldLabel>
        <Input
          id={id}
          value={String(v[k] ?? '')}
          placeholder={opts.placeholder}
          inputMode={opts.inputMode}
          aria-invalid={!!err || undefined}
          aria-describedby={err ? `${id}-err` : opts.hint ? `${id}-hint` : undefined}
          onChange={(e) => set(k, opts.transform ? opts.transform(e.target.value) : e.target.value)}
          onBlur={() => blur(k)}
          className={cn('rounded-xl', opts.mono && 'font-mono tracking-wide')}
        />
        {err ? (
          <div id={`${id}-err`}>
            <FieldError>{err}</FieldError>
          </div>
        ) : (
          opts.hint && (
            <p id={`${id}-hint`} className="mt-1 text-[12px] text-[#7a8196]">
              {opts.hint}
            </p>
          )
        )}
      </div>
    );
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && requestClose()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>{account ? `Sửa tài khoản ${account.bankName}` : 'Thêm tài khoản nhận tiền'}</DialogTitle>
            <DialogDescription>
              Ô có dấu <span className="text-red-500">*</span> là bắt buộc. Ảnh mã QR lấy từ app ngân hàng (mục “Mã QR nhận tiền”).
            </DialogDescription>
          </DialogHeader>

          <ErrorSummary
            id="pa-error-summary"
            items={
              summary
                ? Object.entries(shown).map(([k, message]) => ({
                    key: k,
                    label: ACCOUNT_LABEL[k] ?? k,
                    message,
                    onJump: () => focusField(`pa-${k}`),
                  }))
                : []
            }
          />

          <div className="grid gap-4">
            <div>
              <FieldLabel htmlFor="pa-bankCode" required>
                Ngân hàng
              </FieldLabel>
              <BankPicker
                id="pa-bankCode"
                value={v.bankCode}
                invalid={!!shown.bankCode}
                onChange={(code) => {
                  setV((x) => ({
                    ...x,
                    bankCode: code,
                    bankName: code === OTHER_BANK_CODE ? (findBank(x.bankCode) ? '' : x.bankName) : (findBank(code)?.name ?? ''),
                  }));
                  blur('bankCode');
                }}
              />
              <FieldError>{shown.bankCode}</FieldError>
            </div>
            {isOther && (
              <div>
                <FieldLabel htmlFor="pa-bankName" required>
                  Tên ngân hàng
                </FieldLabel>
                <Input
                  id="pa-bankName"
                  value={v.bankName ?? ''}
                  placeholder="VD: Ngân hàng TMCP ABC"
                  aria-invalid={!!shown.bankName || undefined}
                  onChange={(e) => set('bankName', e.target.value)}
                  onBlur={() => blur('bankName')}
                  className="rounded-xl"
                />
                {shown.bankName ? (
                  <FieldError>{shown.bankName}</FieldError>
                ) : (
                  <p className="mt-1 text-[12px] text-[#7a8196]">
                    Ngân hàng ngoài danh sách VietQR: khách sẽ quét ảnh QR bạn tải lên.
                  </p>
                )}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {field('accountNo', {
                required: true,
                placeholder: '0123456789',
                mono: true,
                inputMode: 'numeric',
                transform: (s) => s.replace(/\s/g, ''),
              })}
              {field('accountName', {
                required: true,
                placeholder: 'NGUYEN VAN A',
                transform: toAccountHolderName,
                hint: 'Tự chuyển IN HOA, không dấu',
              })}
            </div>
            <div>
              <FieldLabel htmlFor="pa-qrImageUrl" required={v.bankCode === OTHER_BANK_CODE}>
                Ảnh mã QR {v.bankCode !== OTHER_BANK_CODE && '(không bắt buộc)'}
              </FieldLabel>
              <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
                <ImageDropzone
                  id="pa-qrImageUrl"
                  value={v.qrImageUrl}
                  onChange={(url) => {
                    set('qrImageUrl', url);
                  }}
                  invalid={!!shown.qrImageUrl}
                  aspect="aspect-square"
                  hint="PNG/JPG"
                />
                <div className="text-[12px] leading-relaxed text-[#7a8196]">
                  {shown.qrImageUrl ? <FieldError>{shown.qrImageUrl}</FieldError> : null}
                  {v.bankCode === OTHER_BANK_CODE ? (
                    <p>
                      Ngân hàng ngoài danh sách VietQR: khách quét ảnh này để chuyển khoản và phải tự gõ nội dung. Mở app ngân hàng
                      → “Mã QR nhận tiền” → lưu ảnh, rồi kéo thả hoặc dán (Ctrl+V) vào ô bên cạnh.
                    </p>
                  ) : (
                    <p>
                      <strong className="text-vca-950 font-semibold dark:text-white">Không cần tải ảnh.</strong> Hệ thống tự sinh mã
                      VietQR cho từng lệnh nạp từ ngân hàng, số tài khoản và tên chủ tài khoản ở trên. Khách quét bằng app ngân hàng
                      bất kỳ sẽ ra đúng tài khoản này, số tiền và nội dung chuyển khoản điền sẵn.
                    </p>
                  )}
                  {account?.qrImageUrl && <p className="mt-2">Không đổi ảnh thì giữ nguyên ảnh cũ.</p>}
                </div>
              </div>
            </div>
            {field('note', {
              placeholder: 'VD: Chi nhánh Hà Nội — chuyển 24/7',
              hint: 'Hiện dưới thông tin chuyển khoản cho khách',
            })}
            {!account && (
              <label className="border-line flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3 dark:border-white/10">
                <span>
                  <span className="text-text-main block text-[13px] font-semibold">Dùng tài khoản này để nhận tiền ngay</span>
                  <span className="block text-[12px] text-[#7a8196]">
                    {hasActive ? 'Tài khoản đang nhận tiền hiện tại sẽ tự tắt.' : 'Chưa có tài khoản nào đang nhận tiền.'}
                  </span>
                </span>
                <Switch checked={activate} onCheckedChange={setActivate} aria-label="Dùng tài khoản này để nhận tiền ngay" />
              </label>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={requestClose} className="rounded-xl">
              Huỷ
            </Button>
            <Button type="button" onClick={submit} disabled={saving} className="rounded-xl font-semibold">
              {saving ? 'Đang lưu…' : account ? 'Lưu thay đổi' : 'Thêm tài khoản'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Đóng khi chưa lưu?"
        description="Thông tin bạn vừa nhập sẽ bị mất."
        confirmLabel="Bỏ thay đổi"
        cancelLabel="Ở lại sửa tiếp"
        onConfirm={() => {
          setConfirmClose(false);
          onClose();
        }}
      />
    </>
  );
}

function BankPicker({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (code: string) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const bank = findBank(value);
  const isOther = value === OTHER_BANK_CODE;
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          className={cn(
            'focus-visible:ring-vca-500/10 flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border bg-white px-3 text-left text-[13.5px] outline-none focus-visible:ring-4 dark:bg-white/[0.03]',
            invalid ? 'border-red-400' : 'border-line focus-visible:border-vca-500/50',
          )}
        >
          {bank ? (
            <>
              <BankLogo code={bank.code} className="h-7 w-11" />
              <span className="min-w-0 flex-1 truncate">
                <span className="text-text-main font-semibold">{bank.name}</span>
                <span className="ml-1.5 text-[12px] text-[#7a8196]">{bank.fullName}</span>
              </span>
            </>
          ) : isOther ? (
            <>
              <BankLogo code="" className="h-7 w-11" />
              <span className="text-text-main flex-1 font-semibold">Ngân hàng khác (tự nhập tên)</span>
            </>
          ) : (
            <span className="flex-1 text-[#9aa1b3]">Chọn ngân hàng…</span>
          )}
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-[#9aa1b3]" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <Command filter={(itemValue, search) => (normalizeText(itemValue).includes(normalizeText(search)) ? 1 : 0)}>
          <CommandInput placeholder="Tìm tên ngân hàng hoặc mã (VD: VCB, MB)…" />
          <CommandList className="max-h-72">
            <CommandEmpty>Không thấy ngân hàng. Chọn “Ngân hàng khác” để tự nhập.</CommandEmpty>
            <CommandGroup>
              {VN_BANKS.map((b) => (
                <CommandItem
                  key={b.code}
                  value={`${b.name} ${b.code} ${b.fullName}`}
                  onSelect={() => {
                    onChange(b.code);
                    setOpen(false);
                  }}
                  className="gap-2.5"
                >
                  <BankLogo code={b.code} className="h-7 w-11" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{b.name}</span>
                    <span className="block truncate text-[11.5px] text-[#7a8196]">{b.fullName}</span>
                  </span>
                  {value === b.code && <Check className="text-vca-700 h-4 w-4" />}
                </CommandItem>
              ))}
              <CommandItem
                value="Ngân hàng khác tự nhập other"
                onSelect={() => {
                  onChange(OTHER_BANK_CODE);
                  setOpen(false);
                }}
                className="gap-2.5"
              >
                <BankLogo code="" className="h-7 w-11" />
                <span className="flex-1 font-semibold">Ngân hàng khác (tự nhập tên)</span>
                {isOther && <Check className="text-vca-700 h-4 w-4" />}
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* ═════════════════════════ Wallet settings ═════════════════════════ */

const WALLET_LABEL: Record<string, string> = {
  topupMin: 'Nạp tối thiểu',
  topupMax: 'Nạp tối đa',
  topupPrefix: 'Tiền tố nội dung chuyển khoản',
};

function WalletSection({ initial, active }: { initial: WalletConfigInput; active: Account | null }) {
  const fetcher = useFetcher<ActionResult>();
  const toggleFetcher = useFetcher<ActionResult>();
  const [v, setV] = useState<WalletConfigInput>(initial);
  const [summary, setSummary] = useState(false);
  const initialKey = JSON.stringify(initial);
  // Keep unsaved limit edits when only the toggle changed on the server.
  useEffect(
    () =>
      setV((x) => ({
        ...JSON.parse(initialKey),
        ...(JSON.stringify({ ...x, requireContent: initial.requireContent }) !== initialKey
          ? { topupMin: x.topupMin, topupMax: x.topupMax, topupPrefix: x.topupPrefix }
          : {}),
      })),
    [initialKey],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const saving = fetcher.state !== 'idle';
  const dirty = v.topupMin !== initial.topupMin || v.topupMax !== initial.topupMax || v.topupPrefix !== initial.topupPrefix;
  const leaveGuard = useLeaveGuard(dirty && !saving);
  const all = useMemo(() => validateWalletConfig(v).errors as Record<string, string | undefined>, [v]);
  const { shown, blur, showAll, replace } = useShownErrors(all);
  const undoRef = useRef<WalletConfigInput | null>(null);
  const isUndo = useRef(false);

  // Optimistic toggle: shows the new state while saving.
  const pendingToggle = toggleFetcher.json as { wallet?: WalletConfigInput } | undefined;
  const requireContent =
    toggleFetcher.state !== 'idle' && pendingToggle?.wallet ? pendingToggle.wallet.requireContent : initial.requireContent;

  const onResult = (res: ActionResult | undefined, prev: WalletConfigInput | null, retry: () => void) => {
    if (!res) return;
    if (!res.ok) {
      if (res.errors) replace(res.errors);
      setSummary(!!res.errors);
      toast.error(res.message, { action: { label: 'Thử lại', onClick: retry } });
      return;
    }
    replace({});
    setSummary(false);
    if (isUndo.current) {
      isUndo.current = false;
      toast.success('Đã khôi phục cài đặt trước đó');
      return;
    }
    if (res.message === 'Không có thay đổi nào' || !prev) return void toast.info(res.message);
    toast.success(res.message, {
      duration: 10_000,
      action: {
        label: 'Hoàn tác',
        onClick: () => {
          isUndo.current = true;
          fetcher.submit({ intent: 'wallet', wallet: prev }, { method: 'post', encType: 'application/json' });
        },
      },
    });
  };

  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data) onResult(fetcher.data, undoRef.current, save);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);
  useEffect(() => {
    if (toggleFetcher.state === 'idle' && toggleFetcher.data)
      onResult(toggleFetcher.data, undoRef.current, () => toggle(!initial.requireContent));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggleFetcher.state, toggleFetcher.data]);

  function save() {
    if (!showAll()) {
      setSummary(true);
      const first = Object.keys(all).find((k) => all[k]);
      if (first) focusField(`wl-${first}`);
      return;
    }
    undoRef.current = initial;
    fetcher.submit(
      { intent: 'wallet', wallet: { ...v, requireContent: initial.requireContent } },
      { method: 'post', encType: 'application/json' },
    );
  }

  // The toggle takes effect immediately (no Save needed); it reuses the stored limits.
  function toggle(on: boolean) {
    undoRef.current = initial;
    toggleFetcher.submit(
      { intent: 'wallet', wallet: { ...initial, requireContent: on } },
      { method: 'post', encType: 'application/json' },
    );
  }

  const money = (k: 'topupMin' | 'topupMax', placeholder: string) => {
    const id = `wl-${k}`;
    const err = shown[k];
    return (
      <div>
        <FieldLabel htmlFor={id} required>
          {WALLET_LABEL[k]}
        </FieldLabel>
        <div className="relative">
          <Input
            id={id}
            inputMode="numeric"
            value={v[k]}
            placeholder={placeholder}
            aria-invalid={!!err || undefined}
            aria-describedby={err ? `${id}-err` : `${id}-hint`}
            onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value.replace(/[^\d.]/g, '') }))}
            onBlur={() => blur(k)}
            className="rounded-xl pr-8 tabular-nums"
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[12px] text-[#7a8196]">₫</span>
        </div>
        {err ? (
          <div id={`${id}-err`}>
            <FieldError>{err}</FieldError>
          </div>
        ) : (
          <p id={`${id}-hint`} className="mt-1 text-[12px] text-[#7a8196] tabular-nums">
            = {formatVnd(Number(String(v[k]).replace(/\D/g, '')) || 0)}
          </p>
        )}
      </div>
    );
  };

  const prefixShown = (v.topupPrefix || 'VCA').toUpperCase();

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      {leaveGuard}
      <div className="grid content-start gap-5">
        <Panel
          title="Nội dung chuyển khoản theo cú pháp"
          description="Bật/tắt có hiệu lực ngay cho các lệnh nạp mới. Lệnh đã tạo giữ nguyên cách cũ."
        >
          <label className="flex cursor-pointer items-start justify-between gap-4">
            <span>
              <span className="text-text-main block text-[14px] font-semibold">
                {requireContent ? 'Đang bật — khách phải ghi đúng nội dung' : 'Đang tắt — khách ghi nội dung tùy ý'}
              </span>
              <span className="mt-1 block text-[12.5px] leading-relaxed text-[#7a8196]">
                {requireContent ? (
                  <>
                    Mỗi lệnh nạp có nội dung riêng dạng <b className="text-text-main font-mono">{prefixShown} NAPxxxxxxx</b>. Khi
                    xem sao kê, bạn nhìn nội dung là biết tài khoản nào nạp.
                  </>
                ) : (
                  <>
                    Khách chuyển với nội dung bất kỳ. Bạn tự đối chiếu số tiền, thời gian, tên người chuyển rồi duyệt ở mục Duyệt
                    nạp ví.
                  </>
                )}
              </span>
            </span>
            <Switch
              checked={requireContent}
              disabled={toggleFetcher.state !== 'idle'}
              onCheckedChange={toggle}
              aria-label="Nội dung chuyển khoản theo cú pháp"
            />
          </label>
        </Panel>

        <Panel title="Hạn mức và tiền tố" description="Áp dụng cho mỗi lệnh nạp ví.">
          <ErrorSummary
            id="wl-error-summary"
            items={
              summary
                ? Object.entries(shown).map(([k, message]) => ({
                    key: k,
                    label: WALLET_LABEL[k] ?? k,
                    message,
                    onJump: () => focusField(`wl-${k}`),
                  }))
                : []
            }
          />
          <div className="mt-1 grid gap-4 sm:grid-cols-2">
            {money('topupMin', '10000')}
            {money('topupMax', '50000000')}
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="wl-topupPrefix" required>
                {WALLET_LABEL.topupPrefix}
              </FieldLabel>
              <Input
                id="wl-topupPrefix"
                value={v.topupPrefix}
                maxLength={8}
                placeholder="VCA"
                aria-invalid={!!shown.topupPrefix || undefined}
                onChange={(e) => setV((x) => ({ ...x, topupPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))}
                onBlur={() => blur('topupPrefix')}
                className="max-w-[200px] rounded-xl font-mono uppercase"
              />
              {shown.topupPrefix ? (
                <FieldError>{shown.topupPrefix}</FieldError>
              ) : (
                <p className="mt-1 text-[12px] text-[#7a8196]">
                  2–8 chữ in hoa hoặc số. Nội dung sẽ là <b className="font-mono">{prefixShown} NAP8K2P1QX</b>
                  {requireContent ? '' : ' (chỉ dùng khi bật cú pháp)'}.
                </p>
              )}
            </div>
          </div>
          <SaveBar
            dirty={dirty}
            saving={saving}
            onSave={save}
            onDiscard={() => {
              setV(initial);
              replace({});
              setSummary(false);
              toast.info('Đã bỏ các thay đổi chưa lưu');
            }}
            saveLabel="Lưu hạn mức"
          />
        </Panel>
      </div>

      <PreviewFrame title="Khách sẽ thấy" hint={requireContent ? 'Có nội dung bắt buộc' : 'Nội dung tùy ý'}>
        <p className="mb-2 text-[12px] text-[#7a8196]">
          Số tiền mỗi lệnh: từ {formatVnd(Number(String(v.topupMin).replace(/\D/g, '')) || 0)} đến{' '}
          {formatVnd(Number(String(v.topupMax).replace(/\D/g, '')) || 0)}
        </p>
        <CustomerTransferPreview account={active} wallet={{ ...v, topupPrefix: prefixShown }} contentRequired={requireContent} />
      </PreviewFrame>
    </div>
  );
}
