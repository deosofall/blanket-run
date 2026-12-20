/**
 * QR codes for Digital Blanket Passports: generate (qrcode) and scan (jsQR).
 * Scanning works with the camera, a photo of the label, or by typing the bundle ID.
 */
import jsQR from 'jsqr';
import { Camera, CameraOff, ImageUp, Search } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { Button } from './motion';

export function QrCodeImage({ value, size = 180, label }: { value: string; size?: number; label: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, color: { dark: '#49382F', light: '#FFFFFF' }, errorCorrectionLevel: 'M' }).then((url) => alive && setSrc(url));
    return () => {
      alive = false;
    };
  }, [value, size]);
  return src ? <img src={src} width={size} height={size} alt={`QR code for ${label}`} className="rounded-2xl border border-line bg-white p-2" /> : <div className="skeleton" style={{ width: size, height: size }} />;
}

/** Extract a bundle id or label from whatever a QR code or a person typed. */
export function parseScan(text: string): string {
  const t = text.trim();
  const m = t.match(/#\/passport\/([A-Za-z0-9-]+)/);
  return m ? m[1] : t;
}

export function QrScanner({ onResult }: { onResult: (value: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let last = 0;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = (t: number) => {
          raf = requestAnimationFrame(tick);
          if (t - last < 200 || !video.current || !canvas.current || video.current.readyState < 2) return;
          last = t;
          const v = video.current;
          const c = canvas.current;
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0);
          const found = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
          if (found?.data) {
            setOn(false);
            onResult(parseScan(found.data));
          }
        };
        raf = requestAnimationFrame(tick);
      } catch {
        setError('Camera unavailable or permission denied. Upload a photo of the label or type the bundle ID instead.');
        setOn(false);
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [on, onResult]);

  const fromFile = async (file: File) => {
    setError(null);
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(bmp, 0, 0);
    const found = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    if (found?.data) onResult(parseScan(found.data));
    else setError('No QR code found in that photo. Try a closer, sharper picture.');
  };

  return (
    <div>
      <div className="relative grid aspect-video place-items-center overflow-hidden rounded-[1.6rem] bg-earth text-cream">
        <video ref={video} className={`h-full w-full object-cover ${on ? '' : 'hidden'}`} muted playsInline />
        <canvas ref={canvas} className="hidden" />
        {on && <div className="pointer-events-none absolute inset-[18%] rounded-3xl border-4 border-mustard/90" aria-hidden />}
        {!on && (
          <div className="p-6 text-center">
            <Camera className="mx-auto size-10 text-mustard" />
            <p className="mt-2 text-sm text-cream/80">Point your camera at a bundle's QR label.</p>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant={on ? 'secondary' : 'primary'} icon={on ? <CameraOff className="size-4" /> : <Camera className="size-4" />} onClick={() => { setError(null); setOn((o) => !o); }}>
          {on ? 'Stop camera' : 'Scan with camera'}
        </Button>
        <label className="btn btn-sm btn-ghost cursor-pointer">
          <ImageUp className="size-4" /> Upload photo
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && fromFile(e.target.files[0])} />
        </label>
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) onResult(parseScan(typed));
        }}
      >
        <label className="sr-only" htmlFor="bundle-code">Bundle ID or label</label>
        <input id="bundle-code" className="input !rounded-full" placeholder="…or type a label, e.g. BL-108" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <Button type="submit" size="sm" variant="secondary" icon={<Search className="size-4" />}>Open</Button>
      </form>
      {error && <p className="mt-2 text-sm font-medium text-terracotta-700" role="alert">{error}</p>}
    </div>
  );
}
