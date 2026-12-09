import { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { apiErrorMessage } from '~/lib/http';
import { cn } from '~/lib/utils';

const MAX_BYTES = 5 * 1024 * 1024;

/** Uploads one image to R2 via POST /api/media and returns its public URL. */
export async function uploadImageToMedia(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Chỉ chấp nhận file ảnh (PNG, JPG, WEBP)');
  if (file.size > MAX_BYTES) throw new Error('Ảnh vượt quá 5MB');
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/media', { method: 'POST', body: formData, credentials: 'same-origin' });
  if (!res.ok) throw new Error('Tải ảnh thất bại');
  const json: any = await res.json();
  const url = json?.url ?? json?.data?.url;
  if (!url) throw new Error('Không nhận được đường dẫn ảnh');
  return url as string;
}

interface SingleImageUploadProps {
  value: string | null | undefined;
  onChange: (url: string | null) => void | Promise<void>;
  label?: string;
  className?: string;
  imgClassName?: string;
}

export function SingleImageUpload({ value, onChange, label = 'Tải ảnh', className, imgClassName }: SingleImageUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadImageToMedia(file);
      await onChange(url);
    } catch (err: any) {
      toast.error(apiErrorMessage(err, 'Không thể tải ảnh'));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className={cn('flex items-center gap-3', className)}>
      {value ? (
        <img src={value} alt="" className={cn('h-20 w-20 rounded-lg border bg-white object-contain', imgClassName)} />
      ) : (
        <div
          className={cn(
            'text-muted-foreground flex h-20 w-20 items-center justify-center rounded-lg border border-dashed',
            imgClassName,
          )}
        >
          <ImagePlus className="h-5 w-5" />
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="rounded-xl text-xs font-bold"
        >
          {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="mr-1 h-3.5 w-3.5" />}
          {value ? 'Đổi ảnh' : label}
        </Button>
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => onChange(null)}
            className="rounded-xl text-xs text-red-500"
          >
            <Trash2 className="mr-1 h-3.5 w-3.5" /> Gỡ ảnh
          </Button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
    </div>
  );
}
