import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Eraser } from 'lucide-react';

type Ponto = { x: number; y: number };

const ESPESSURA = 2.4;
const TRACO_MINIMO = 60;

function desenhar(ctx: CanvasRenderingContext2D, tracos: Ponto[][]) {
  ctx.strokeStyle = '#13324a';
  ctx.fillStyle = '#13324a';
  ctx.lineWidth = ESPESSURA;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const t of tracos) {
    ctx.beginPath();
    if (t.length === 1) {
      ctx.arc(t[0].x, t[0].y, ESPESSURA / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.moveTo(t[0].x, t[0].y);
    for (let i = 1; i < t.length - 1; i++) {
      ctx.quadraticCurveTo(t[i].x, t[i].y, (t[i].x + t[i + 1].x) / 2, (t[i].y + t[i + 1].y) / 2);
    }
    ctx.lineTo(t[t.length - 1].x, t[t.length - 1].y);
    ctx.stroke();
  }
}

function comprimento(tracos: Ponto[][]) {
  return tracos.reduce((total, t) => total + t.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - t[i].x, p.y - t[i].y), 0), 0);
}

function exportar(tracos: Ponto[][]): string {
  if (comprimento(tracos) < TRACO_MINIMO) return '';
  const pontos = tracos.flat();
  const margem = 6;
  const x0 = Math.min(...pontos.map(p => p.x)) - margem;
  const y0 = Math.min(...pontos.map(p => p.y)) - margem;
  const w = Math.max(...pontos.map(p => p.x)) + margem - x0;
  const h = Math.max(...pontos.map(p => p.y)) + margem - y0;
  const escala = Math.min(2, 700 / w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * escala);
  canvas.height = Math.ceil(h * escala);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(escala, escala);
  ctx.translate(-x0, -y0);
  desenhar(ctx, tracos);
  return canvas.toDataURL('image/png');
}

export function AssinaturaPad({ onChange }: { onChange: (imagem: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tracos = useRef<Ponto[][]>([]);
  const ativo = useRef<number | null>(null);
  const [vazio, setVazio] = useState(true);

  function redesenhar() {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    desenhar(ctx, tracos.current);
  }

  useEffect(() => {
    redesenhar();
    window.addEventListener('resize', redesenhar);
    return () => window.removeEventListener('resize', redesenhar);
  }, []);

  function ponto(e: PointerEvent<HTMLCanvasElement>): Ponto {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function iniciar(e: PointerEvent<HTMLCanvasElement>) {
    if (ativo.current !== null) return;
    ativo.current = e.pointerId;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ }
    tracos.current.push([ponto(e)]);
    setVazio(false);
    redesenhar();
  }

  function mover(e: PointerEvent<HTMLCanvasElement>) {
    if (ativo.current !== e.pointerId) return;
    tracos.current[tracos.current.length - 1].push(ponto(e));
    redesenhar();
  }

  function soltar(e: PointerEvent<HTMLCanvasElement>) {
    if (ativo.current !== e.pointerId) return;
    ativo.current = null;
    onChange(exportar(tracos.current));
  }

  function limpar() {
    tracos.current = [];
    ativo.current = null;
    setVazio(true);
    redesenhar();
    onChange('');
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm p-4 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-sm text-slate-700">Sua assinatura *</p>
        {!vazio && (
          <button type="button" onClick={limpar} className="flex items-center gap-1 text-xs text-slate-500 py-1 px-2">
            <Eraser size={14} /> Limpar
          </button>
        )}
      </div>
      <div className="relative">
        <canvas ref={ref} aria-label="Quadro para desenhar a assinatura"
          onPointerDown={iniciar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
          style={{ touchAction: 'none' }}
          className="w-full h-44 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 cursor-crosshair select-none" />
        <div className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-slate-300" />
        {vazio && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">Assine aqui com o dedo ou o mouse</p>}
      </div>
    </div>
  );
}
