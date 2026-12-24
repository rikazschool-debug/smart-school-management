import { useEffect, useState } from "react";
import { ImageIcon, Maximize2 } from "lucide-react";
import { db } from "@/components/crud-page";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { FamilyUniform, UniformImage } from "./model";

export function useUniformImage(path: string | undefined) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setSrc(null);
    setFailed(false);
    if (!path) return;
    void db.storage
      .from("rikaz-files")
      .createSignedUrl(path, 300)
      .then(({ data, error }: { data: { signedUrl: string } | null; error: unknown }) => {
        if (!live) return;
        if (error || !data) setFailed(true);
        else setSrc(data.signedUrl);
      });
    return () => {
      live = false;
    };
  }, [path]);
  return { src, failed };
}

export function UniformImageView({
  image,
  className = "h-44 w-full object-cover",
}: {
  image: UniformImage;
  className?: string;
}) {
  const { src, failed } = useUniformImage(image.path);
  if (!src || failed)
    return (
      <span className={`grid place-items-center bg-muted text-muted-foreground ${className}`}>
        <ImageIcon className="size-8" />
        <span className="sr-only">{image.name}</span>
      </span>
    );
  return (
    <img
      src={src}
      alt={image.name}
      className={className}
      loading="lazy"
      onError={() => undefined}
    />
  );
}

export function LocalImageView({ file, className }: { file: File; className: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? (
    <img src={src} alt={file.name} className={className} />
  ) : (
    <span className={`grid place-items-center bg-muted ${className}`}>
      <ImageIcon className="size-6" />
    </span>
  );
}

export function UniformGallery({ uniform }: { uniform: FamilyUniform }) {
  const images = [...uniform.images].sort((a, b) => a.position - b.position);
  const primary = images.find((image) => image.is_primary) ?? images[0];
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  if (!primary)
    return (
      <div className="grid h-56 place-items-center rounded-xl border border-dashed bg-muted/40 text-muted-foreground">
        <ImageIcon className="size-9" />
        <span className="sr-only">لا توجد صور</span>
      </div>
    );
  const current = images.find((image) => image.file_id === selected) ?? primary;
  return (
    <div className="space-y-2">
      <button
        type="button"
        aria-label={`تكبير صورة ${uniform.name}`}
        onClick={() => {
          setSelected(current.file_id);
          setOpen(true);
        }}
        className="group relative block w-full overflow-hidden rounded-xl border bg-muted text-start"
      >
        <UniformImageView image={current} className="h-64 w-full object-cover sm:h-80" />
        <span className="absolute bottom-3 end-3 grid size-10 place-items-center rounded-full bg-background/90 text-foreground shadow-sm">
          <Maximize2 className="size-4" />
        </span>
      </button>
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {images.map((image) => (
            <button
              key={image.file_id}
              type="button"
              aria-label={`عرض ${image.name}`}
              aria-pressed={current.file_id === image.file_id}
              onClick={() => setSelected(image.file_id)}
              className={`shrink-0 overflow-hidden rounded-lg border-2 ${current.file_id === image.file_id ? "border-primary" : "border-transparent"}`}
            >
              <UniformImageView image={image} className="size-16 object-cover" />
            </button>
          ))}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="max-h-[94vh] w-[96vw] max-w-5xl overflow-auto p-3">
          <DialogTitle className="px-3 pt-2">{uniform.name}</DialogTitle>
          <UniformImageView image={current} className="max-h-[80vh] w-full object-contain" />
        </DialogContent>
      </Dialog>
    </div>
  );
}
