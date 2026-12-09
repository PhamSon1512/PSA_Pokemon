import type { TierValidation } from '~/lib/mystery';
import { Plus, Trash2 } from 'lucide-react';
import { FieldError } from '~/components/admin/kit';
import { CurrencyInput } from '~/components/ui/currency-input';
import { MAX_TIER_PULLS, MAX_TIERS, perPullPrice, savingPct } from '~/lib/mystery';
import { cn } from '~/lib/utils';
import { formatVnd } from '~/lib/wallet';

/** One editable row. `pulls`/`price` stay undefined while the admin is typing. */
export interface TierDraft {
  key: string;
  pulls: number | undefined;
  price: number | undefined;
}

let seq = 0;
export const newTierKey = () => `t${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Suggested next bundle size when the admin clicks "Thêm gói". */
function nextPulls(rows: TierDraft[]) {
  const used = new Set(rows.map((r) => r.pulls));
  return [5, 10, 20, 30, 50, 2, 3, 15, 25, 40].find((n) => !used.has(n) && n <= MAX_TIER_PULLS);
}

export function TierEditor({
  rows,
  onChange,
  validation,
  showErrors,
}: {
  rows: TierDraft[];
  onChange: (rows: TierDraft[]) => void;
  validation: TierValidation;
  /** Errors appear after the first submit or once a row was touched (validate late). */
  showErrors: boolean;
}) {
  const single = rows.find((r) => r.pulls === 1)?.price;
  const set = (key: string, patch: Partial<TierDraft>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div>
      <div className="border-line overflow-hidden rounded-xl border dark:border-white/10">
        <table className="w-full text-[13px]">
          <thead className="bg-[#f7f8fb] text-[11.5px] font-semibold text-[#6b7287] dark:bg-white/[0.03]">
            <tr>
              <th scope="col" className="px-3 py-2 text-left">
                Số lượt
              </th>
              <th scope="col" className="px-3 py-2 text-left">
                Giá gói
              </th>
              <th scope="col" className="hidden px-3 py-2 text-right sm:table-cell">
                Mỗi lượt
              </th>
              <th scope="col" className="w-9 px-1 py-2">
                <span className="sr-only">Xoá</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const isSingle = r.pulls === 1 && rows.findIndex((x) => x.pulls === 1) === i;
              const err = showErrors ? validation.rows[i] : undefined;
              const warn = validation.warnings[i];
              const complete = r.pulls && r.price && r.pulls > 0;
              const save = complete && single ? savingPct({ pulls: r.pulls!, price: r.price! }, single) : 0;
              return (
                <tr key={r.key} className="border-line border-t align-top dark:border-white/10">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        aria-label={`Số lượt của gói ${i + 1}`}
                        inputMode="numeric"
                        value={r.pulls ?? ''}
                        readOnly={isSingle}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '');
                          set(r.key, { pulls: raw === '' ? undefined : Number(raw) });
                        }}
                        aria-invalid={Boolean(err?.pulls) || undefined}
                        className={cn(
                          'border-line focus:border-vca-500/50 focus:ring-vca-500/10 h-9 w-16 rounded-lg border bg-white px-2 text-right text-[13.5px] font-semibold tabular-nums outline-none focus:ring-4 dark:bg-white/[0.03]',
                          isSingle && 'bg-[#f3f4f7] text-[#6b7287] dark:bg-white/[0.06]',
                          err?.pulls && 'border-red-400',
                        )}
                      />
                      <span className="text-[12px] text-[#7a8196]">lượt</span>
                    </div>
                    {isSingle && <p className="mt-1 text-[11px] text-[#7a8196]">Giá mở lẻ (bắt buộc)</p>}
                    <FieldError>{err?.pulls}</FieldError>
                  </td>
                  <td className="px-3 py-2">
                    <CurrencyInput
                      aria-label={`Giá gói ${r.pulls ?? ''} lượt`}
                      value={r.price}
                      onChange={(v) => set(r.key, { price: v })}
                      currencySuffix="₫"
                      className={cn('h-9', err?.price && 'border-red-400')}
                    />
                    <FieldError>{err?.price}</FieldError>
                    {!err?.price && warn && <p className="mt-1 text-[11.5px] font-medium text-amber-600">{warn}</p>}
                  </td>
                  <td className="hidden px-3 py-2 text-right sm:table-cell">
                    {complete ? (
                      <>
                        <div className="text-text-main pt-2 font-semibold tabular-nums">
                          {formatVnd(perPullPrice({ pulls: r.pulls!, price: r.price! }))}
                        </div>
                        {r.pulls! > 1 && single ? (
                          <div
                            className={cn(
                              'text-[11.5px] font-semibold tabular-nums',
                              save > 0 ? 'text-emerald-600' : save < 0 ? 'text-amber-600' : 'text-[#9aa1b3]',
                            )}
                          >
                            {save > 0
                              ? `Tiết kiệm ${save.toFixed(1).replace('.', ',')}%`
                              : save < 0
                                ? `Đắt hơn ${Math.abs(save).toFixed(1).replace('.', ',')}%`
                                : 'Bằng giá lẻ'}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <span className="inline-block pt-2 text-[#9aa1b3]">—</span>
                    )}
                  </td>
                  <td className="px-1 py-2 text-center">
                    {!isSingle && (
                      <button
                        type="button"
                        onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
                        aria-label={`Xoá gói ${r.pulls ?? ''} lượt`}
                        className="mt-0.5 grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-[#8a91a5] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {showErrors && <FieldError>{validation.formError}</FieldError>}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (rows.length >= MAX_TIERS) return;
            const pulls = nextPulls(rows);
            onChange([...rows, { key: newTierKey(), pulls, price: single && pulls ? single * pulls : undefined }]);
          }}
          className={cn(
            'text-vca-700 hover:bg-vca-50 dark:text-gold-300 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-semibold dark:hover:bg-white/5',
            rows.length >= MAX_TIERS && 'cursor-not-allowed opacity-60',
          )}
          aria-disabled={rows.length >= MAX_TIERS}
        >
          <Plus className="h-4 w-4" /> Thêm gói
        </button>
        <span className="text-[11.5px] text-[#7a8196]">
          {rows.length >= MAX_TIERS ? `Đã đủ ${MAX_TIERS} gói` : `Tối đa ${MAX_TIERS} gói, mỗi gói 1 đến ${MAX_TIER_PULLS} lượt`}
        </span>
      </div>
    </div>
  );
}

/** Read-only tier list with per-pull price and saving (detail page, list tooltips). */
export function TierSummary({ tiers }: { tiers: { pulls: number; price: number }[] }) {
  const single = tiers.find((t) => t.pulls === 1)?.price ?? 0;
  return (
    <ul className="divide-line divide-y dark:divide-white/10">
      {tiers.map((t) => {
        const save = savingPct(t, single);
        return (
          <li key={t.pulls} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
            <span className="text-text-main font-semibold">{t.pulls === 1 ? '1 lượt (giá lẻ)' : `Gói ${t.pulls} lượt`}</span>
            <span className="text-right">
              <span className="text-text-main block font-bold tabular-nums">{formatVnd(t.price)}</span>
              <span className="block text-[11.5px] text-[#7a8196] tabular-nums">
                {formatVnd(perPullPrice(t))}/lượt
                {t.pulls > 1 && save !== 0 && (
                  <b className={cn('ml-1.5', save > 0 ? 'text-emerald-600' : 'text-amber-600')}>
                    {save > 0 ? '−' : '+'}
                    {Math.abs(save).toFixed(1).replace('.', ',')}%
                  </b>
                )}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
