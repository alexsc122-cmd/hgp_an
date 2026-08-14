import { useRef, useEffect, useState } from 'react';

interface Props {
  onSave: (dataUrl: string) => void;
  onCancel: () => void;
}

// Simple Dropbox-style signature pad: draw with finger/mouse, save as PNG.
export default function SignaturePad({ onSave, onCancel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const hasDrawn = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Scale for crisp lines on high-DPI screens
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
  }, []);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    drawing.current = true;
    const ctx = canvasRef.current!.getContext('2d')!;
    const { x, y } = pos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = canvasRef.current!.getContext('2d')!;
    const { x, y } = pos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    hasDrawn.current = true;
    if (empty) setEmpty(false);
  };

  const end = () => { drawing.current = false; };

  const clear = () => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasDrawn.current = false;
    setEmpty(true);
  };

  const save = () => {
    if (!hasDrawn.current) return;
    onSave(canvasRef.current!.toDataURL('image/png'));
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4" onClick={onCancel}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5" onClick={e => e.stopPropagation()}>
        <h3 className="text-base font-bold text-teal-900 mb-1">Firma del responsable</h3>
        <p className="text-xs text-gray-500 mb-3">Dibuja tu firma con el dedo o el mouse.</p>
        <canvas
          ref={canvasRef}
          className="w-full h-40 border-2 border-dashed border-teal-300 rounded-xl bg-teal-50/30 touch-none"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
        />
        <div className="flex justify-between items-center mt-4">
          <button onClick={clear} className="text-sm text-gray-500 hover:text-gray-700 font-semibold">🧹 Limpiar</button>
          <div className="flex gap-2">
            <button onClick={onCancel} className="text-sm px-4 py-2 rounded-lg text-gray-600 hover:bg-gray-100 font-semibold">Cancelar</button>
            <button
              onClick={save}
              disabled={empty}
              className={`text-sm px-4 py-2 rounded-lg font-semibold text-white ${empty ? 'bg-gray-300 cursor-not-allowed' : 'bg-teal-600 hover:bg-teal-700'}`}
            >
              Guardar firma
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
