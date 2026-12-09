import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, ImageOff } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '~/components/ui/dialog';

interface ImageGalleryProps {
  images: string[];
  alt: string;
}

export function ImageGallery({ images, alt }: ImageGalleryProps) {
  const validImages = images.filter(Boolean);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const currentImage = validImages[activeIndex];
  const thumbnails = validImages.slice(0, 5);

  useEffect(() => {
    if (!lightboxOpen || validImages.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) => (prev - 1 + validImages.length) % validImages.length);
      } else if (e.key === 'ArrowRight') {
        setActiveIndex((prev) => (prev + 1) % validImages.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, validImages.length]);

  if (validImages.length === 0) {
    return (
      <div className="border-line flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-2xl border bg-gradient-to-br from-[#fdf8f0] to-[#f4ece0] text-[#9b8b75] dark:border-white/10 dark:from-[#161b22] dark:to-[#0f1318] dark:text-gray-500">
        <ImageOff className="h-10 w-10 opacity-60" />
        <span className="text-xs font-medium tracking-wide uppercase">Chưa có hình ảnh sản phẩm</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="button"
        tabIndex={0}
        aria-label="Phóng to ảnh sản phẩm"
        onClick={() => setLightboxOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setLightboxOpen(true);
          }
        }}
        className="group border-line relative flex aspect-[4/3] w-full cursor-zoom-in items-center justify-center overflow-hidden rounded-2xl border bg-gradient-to-br from-[#fdf8f0] via-[#faf4ea] to-[#f2e8d9] p-6 shadow-sm dark:border-white/10 dark:from-[#171c23] dark:via-[#141920] dark:to-[#0d1117]"
      >
        <img
          src={currentImage}
          alt={alt}
          className="max-h-full max-w-full object-contain drop-shadow-[0_18px_28px_rgba(20,16,12,0.18)] transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white/85 px-3 py-1.5 text-xs font-semibold text-gray-700 opacity-0 shadow-sm backdrop-blur-sm transition-opacity group-hover:opacity-100 dark:border-white/10 dark:bg-black/60 dark:text-gray-200">
          <Expand className="h-3.5 w-3.5" /> Phóng to
        </span>
      </div>

      {thumbnails.length > 1 && (
        <div className="grid grid-cols-5 gap-2.5">
          {thumbnails.map((src, idx) => (
            <button
              key={`${src}-${idx}`}
              type="button"
              onClick={() => setActiveIndex(idx)}
              aria-label={`Xem ảnh ${idx + 1}`}
              className={`relative aspect-square cursor-pointer overflow-hidden rounded-xl border bg-[#faf6f0] p-1.5 transition-all dark:bg-[#161b22] ${
                idx === activeIndex
                  ? 'border-brand ring-brand/25 ring-2'
                  : 'border-line hover:border-brand/50 opacity-75 hover:opacity-100 dark:border-white/10'
              }`}
            >
              <img src={src} alt={`${alt} - ${idx + 1}`} className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
      )}

      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] border-white/10 bg-[#0d1117]/95 p-4 text-white backdrop-blur-xl sm:max-w-4xl sm:p-6">
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          <div className="relative flex min-h-[60vh] items-center justify-center">
            <img src={currentImage} alt={alt} className="max-h-[75vh] max-w-full rounded-lg object-contain" />
            {validImages.length > 1 && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label="Ảnh trước"
                  onClick={() => setActiveIndex((prev) => (prev - 1 + validImages.length) % validImages.length)}
                  className="absolute left-2 rounded-full bg-white/15 text-white hover:bg-white/25"
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label="Ảnh tiếp theo"
                  onClick={() => setActiveIndex((prev) => (prev + 1) % validImages.length)}
                  className="absolute right-2 rounded-full bg-white/15 text-white hover:bg-white/25"
                >
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </>
            )}
          </div>
          {validImages.length > 1 && (
            <div className="text-center text-xs text-gray-400">
              {activeIndex + 1} / {validImages.length} (Dùng phím ← → để chuyển ảnh)
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
