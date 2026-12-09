import type { Rarity } from '~/lib/mystery';
import { useEffect } from 'react';
import { useForm } from '@mantine/form';
import { Loader2 } from 'lucide-react';
import { FieldError, FieldLabel, ImageDropzone } from '~/components/admin/kit';
import { Button } from '~/components/ui/button';
import { CurrencyInput } from '~/components/ui/currency-input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { Switch } from '~/components/ui/switch';
import { Textarea } from '~/components/ui/textarea';
import { RARITIES, RARITY_META } from '~/lib/mystery';

export interface CardFormValues {
  name: string;
  rarity: Rarity;
  imageUrl: string | null;
  description: string;
  estimatedValue: number | undefined;
  weight: number | undefined;
  /** '' = unlimited */
  quantity: string;
  active: boolean;
}

export interface EditableCard {
  id: string;
  name: string;
  rarity: string;
  imageUrl: string | null;
  description: string | null;
  estimatedValue: number | null;
  weight: number;
  quantity: number | null;
  remainingQuantity: number | null;
  status: string;
}

interface CardDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  card: EditableCard | null;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
}

const blank: CardFormValues = {
  name: '',
  rarity: 'COMMON',
  imageUrl: null,
  description: '',
  estimatedValue: undefined,
  weight: 100,
  quantity: '',
  active: true,
};

export function CardDialog({ open, onOpenChange, card, onSubmit }: CardDialogProps) {
  const form = useForm<CardFormValues>({
    initialValues: blank,
    validate: {
      name: (v) => (!v.trim() ? 'Nhập tên thẻ' : null),
      weight: (v) => (v == null || v < 0 || !Number.isInteger(v) ? 'Trọng số là số nguyên ≥ 0' : null),
      quantity: (v) => (v !== '' && (!/^\d+$/.test(v) ? 'Số lượng là số nguyên ≥ 0 hoặc để trống' : null)) || null,
    },
  });

  useEffect(() => {
    if (!open) return;
    form.setValues(
      card
        ? {
            name: card.name,
            rarity: (RARITIES as readonly string[]).includes(card.rarity) ? (card.rarity as Rarity) : 'COMMON',
            imageUrl: card.imageUrl,
            description: card.description ?? '',
            estimatedValue: card.estimatedValue ?? undefined,
            weight: card.weight,
            quantity: card.quantity == null ? '' : String(card.quantity),
            active: card.status === 'ACTIVE',
          }
        : blank,
    );
    form.resetDirty();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, card?.id]);

  const handle = form.onSubmit(async (v) => {
    await onSubmit({
      name: v.name.trim(),
      rarity: v.rarity,
      imageUrl: v.imageUrl || null,
      description: v.description.trim() || null,
      estimatedValue: v.estimatedValue ?? null,
      weight: v.weight,
      quantity: v.quantity === '' ? null : Number(v.quantity),
      status: v.active ? 'ACTIVE' : 'INACTIVE',
    });
  });

  const drawn = card?.quantity != null ? card.quantity - (card.remainingQuantity ?? card.quantity) : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{card ? 'Sửa thẻ' : 'Thêm thẻ vào túi'}</DialogTitle>
          <DialogDescription>Trọng số quyết định tỷ lệ: tỷ lệ = trọng số ÷ tổng trọng số các thẻ đang quay được.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handle} className="space-y-4">
          <div>
            <FieldLabel htmlFor="cd-name" required>
              Tên thẻ
            </FieldLabel>
            <Input id="cd-name" autoFocus placeholder="Charizard ex SAR 201/165" {...form.getInputProps('name')} />
            <FieldError>{form.errors.name}</FieldError>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Độ hiếm</Label>
              <Select value={form.values.rarity} onValueChange={(v) => form.setFieldValue('rarity', v as Rarity)}>
                <SelectTrigger className="mt-1 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RARITIES.map((r) => (
                    <SelectItem key={r} value={r}>
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: RARITY_META[r].color }} />
                      {RARITY_META[r].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Giá trị ước tính</Label>
              <CurrencyInput
                className="mt-1"
                value={form.values.estimatedValue}
                onChange={(v) => form.setFieldValue('estimatedValue', v)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel htmlFor="cd-weight" required>
                Trọng số quay
              </FieldLabel>
              <Input
                id="cd-weight"
                type="number"
                min={0}
                step={1}
                value={form.values.weight ?? ''}
                onChange={(e) => form.setFieldValue('weight', e.target.value === '' ? undefined : Number(e.target.value))}
              />
              <FieldError>{form.errors.weight}</FieldError>
            </div>
            <div>
              <Label htmlFor="cd-qty">Số lượng thẻ thật</Label>
              <Input
                id="cd-qty"
                inputMode="numeric"
                className="mt-1"
                placeholder="Để trống = không giới hạn"
                {...form.getInputProps('quantity')}
              />
              {form.errors.quantity ? (
                <p className="text-destructive mt-1 text-xs">{form.errors.quantity}</p>
              ) : (
                drawn > 0 && <p className="text-muted-foreground mt-1 text-[11px]">Đã trúng {drawn} — không đặt thấp hơn.</p>
              )}
            </div>
          </div>
          <div>
            <FieldLabel hint="(tuỳ chọn)">Ảnh thẻ</FieldLabel>
            <ImageDropzone
              value={form.values.imageUrl}
              onChange={(url) => form.setFieldValue('imageUrl', url)}
              aspect="aspect-[16/9]"
            />
          </div>
          <div>
            <Label htmlFor="cd-desc">Mô tả</Label>
            <Textarea id="cd-desc" rows={2} className="mt-1" {...form.getInputProps('description')} />
          </div>
          <div className="flex items-center justify-between rounded-xl border p-3">
            <span className="text-sm font-semibold">Đang hoạt động (được đưa vào lượt quay)</span>
            <Switch checked={form.values.active} onCheckedChange={(v) => form.setFieldValue('active', v)} />
          </div>
          <Button type="submit" disabled={form.submitting} className="w-full rounded-xl font-bold">
            {form.submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {card ? 'Lưu thay đổi' : 'Thêm thẻ'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
