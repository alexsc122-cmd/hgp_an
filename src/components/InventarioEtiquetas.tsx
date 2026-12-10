import { useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useReactToPrint } from 'react-to-print';
import { Producto, Lote, diasParaVencer, semaforo, SEMAFORO_INFO, fmtFecha } from '../utils/inventario';

export const urlEtiqueta = (productoId: string) =>
  `${window.location.origin}/?etiqueta=${encodeURIComponent(productoId)}`;

const nombre = (p: Producto) => [p.nombre, p.concentracion].filter(Boolean).join(' ');

// ─── Etiqueta virtual (lo que se ve al escanear el QR de la percha) ───────────

export function EtiquetaVirtual({ producto, lotes, onClose, onSalida, onEntrada }: {
  producto: Producto | undefined;
  lotes: Lote[];
  onClose: () => void;
  onSalida: (lote: Lote) => void;
  onEntrada: () => void;
}) {
  if (!producto) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-8 text-center max-w-sm">
          <div className="text-5xl mb-3">🔍</div>
          <p className="font-bold text-slate-800">Etiqueta no encontrada</p>
          <p className="text-sm text-slate-500 mt-1">El producto de este QR ya no existe en el catálogo.</p>
          <button onClick={onClose} className="mt-5 px-5 py-2 rounded-xl bg-slate-900 text-white font-semibold">Cerrar</button>
        </div>
      </div>
    );
  }

  const ls = lotes.filter(l => l.productoId === producto.id && l.cantidad > 0)
    .sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
  const total = ls.reduce((s, l) => s + l.cantidad, 0);
  const vigentes = ls.filter(l => diasParaVencer(l.vencimiento) >= 0);
  const proximo = vigentes[0];
  const estado = ls.length === 0 ? 'vacio' : proximo ? semaforo(proximo.vencimiento) : 'vencido';
  const cabecera: Record<string, string> = {
    vacio: 'from-slate-500 to-slate-700',
    vencido: 'from-slate-800 to-black',
    rojo: 'from-rose-500 to-red-700',
    ambar: 'from-orange-400 to-amber-600',
    amarillo: 'from-yellow-400 to-amber-500',
    ok: 'from-emerald-400 to-teal-600',
  };
  const bajo = producto.stockMinimo > 0 && total < producto.stockMinimo;
  const pct = producto.stockMinimo > 0 ? Math.min(100, Math.round((total / (producto.stockMinimo * 2)) * 100)) : 100;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl fade-up max-h-[95vh] flex flex-col">
        <div className={`bg-gradient-to-br ${cabecera[estado]} text-white px-6 pt-5 pb-6 relative`}>
          <button onClick={onClose} className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 text-lg">✕</button>
          <div className="text-xs font-semibold uppercase tracking-widest opacity-80">🏷️ Etiqueta virtual</div>
          <h2 className="text-2xl font-extrabold mt-1 leading-tight pr-10">{producto.nombre}</h2>
          <p className="text-sm opacity-90">{[producto.concentracion, producto.presentacion].filter(Boolean).join(' · ')}</p>
          <div className="mt-5 flex items-end justify-between gap-4">
            <div>
              <div className="text-5xl font-black leading-none">{total}</div>
              <div className="text-xs opacity-90 mt-1">{producto.unidad} en total</div>
            </div>
            <div className="text-right">
              <div className="text-xs opacity-80">Próximo vencimiento</div>
              <div className="text-lg font-bold">{proximo ? fmtFecha(proximo.vencimiento) : '—'}</div>
              {proximo && <div className="text-xs opacity-90">en {diasParaVencer(proximo.vencimiento)} días</div>}
            </div>
          </div>
          {producto.stockMinimo > 0 && (
            <div className="mt-4">
              <div className="h-2 rounded-full bg-white/25 overflow-hidden"><div className="h-full bg-white rounded-full" style={{ width: `${pct}%` }} /></div>
              <div className="text-xs mt-1 opacity-90">{bajo ? `⚠️ Bajo el mínimo (${producto.stockMinimo})` : `Mínimo: ${producto.stockMinimo}`}</div>
            </div>
          )}
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Lotes (primero el que vence antes)</div>
          {ls.length === 0 && <p className="text-sm text-slate-400 text-center py-6">Sin stock registrado.</p>}
          <div className="space-y-2">
            {ls.map((l, i) => {
              const s = semaforo(l.vencimiento);
              const sugerido = l.id === proximo?.id;
              return (
                <div key={l.id} className={`rounded-2xl border p-3 flex items-center gap-3 ${sugerido ? 'border-emerald-300 bg-emerald-50' : 'border-slate-100 bg-slate-50'}`}>
                  <div className={`w-2 self-stretch rounded-full ${s === 'vencido' ? 'bg-slate-800' : s === 'rojo' ? 'bg-red-500' : s === 'ambar' ? 'bg-orange-400' : s === 'amarillo' ? 'bg-yellow-400' : 'bg-emerald-500'}`} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-800">{l.lote}</span>
                      {sugerido && <span className="text-[10px] font-bold bg-emerald-600 text-white px-1.5 py-0.5 rounded">USAR PRIMERO</span>}
                      {i === 0 && s === 'vencido' && <span className="text-[10px] font-bold bg-slate-800 text-white px-1.5 py-0.5 rounded">VENCIDO</span>}
                    </div>
                    <div className="text-xs text-slate-500 truncate">📍 {l.ubicacion} · vence {fmtFecha(l.vencimiento)}</div>
                    <span className={`inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full font-semibold ${SEMAFORO_INFO[s].cls}`}>{SEMAFORO_INFO[s].label}</span>
                  </div>
                  <div className="text-right">
                    <div className="text-xl font-extrabold text-slate-800">{l.cantidad}</div>
                    <button onClick={() => onSalida(l)} className="text-xs font-semibold text-rose-600 hover:underline">Sacar</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 grid grid-cols-2 gap-2">
          <button onClick={onEntrada} className="py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold shadow">➕ Entrada</button>
          <button onClick={() => proximo && onSalida(proximo)} disabled={!proximo} className="py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-red-600 text-white font-bold shadow disabled:opacity-40">➖ Salida</button>
        </div>
      </div>
    </div>
  );
}

// ─── Hoja de etiquetas QR para imprimir y pegar en la percha ──────────────────

export function EtiquetasQRTab({ productos, onVer }: { productos: Producto[]; onVer: (id: string) => void }) {
  const activos = productos.filter(p => p.activo);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState('');
  const [tam, setTam] = useState<'chica' | 'grande'>('grande');
  const ref = useRef<HTMLDivElement>(null);
  const imprimir = useReactToPrint({ contentRef: ref, documentTitle: 'Etiquetas QR — Inventario' });

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return activos.filter(p => !q || `${p.nombre} ${p.concentracion} ${p.presentacion}`.toLowerCase().includes(q));
  }, [activos, busca]);
  const elegidos = activos.filter(p => sel.has(p.id));
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 text-white p-6 shadow-lg relative overflow-hidden">
        <div className="absolute -right-6 -top-6 text-[120px] opacity-10 select-none">▦</div>
        <h2 className="text-xl font-extrabold">🏷️ Etiquetas QR para perchas</h2>
        <p className="text-sm opacity-90 mt-1 max-w-xl">
          Imprime una etiqueta por producto y pégala en la percha. Al escanearla con la cámara del celular se abre la
          <b> etiqueta virtual</b>: stock, lotes, vencimientos y cuál usar primero, siempre actualizado.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔍 Buscar producto…"
          className="flex-1 border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-400" />
        <select value={tam} onChange={e => setTam(e.target.value as 'chica' | 'grande')} className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white">
          <option value="grande">Tamaño grande (6 por hoja)</option>
          <option value="chica">Tamaño chico (12 por hoja)</option>
        </select>
        <button onClick={() => setSel(new Set(lista.map(p => p.id)))} className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold">Seleccionar todos</button>
        <button onClick={() => imprimir()} disabled={elegidos.length === 0}
          className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold disabled:opacity-40">
          🖨️ Imprimir {elegidos.length || ''}
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map(p => (
          <div key={p.id} className={`rounded-2xl bg-white border-2 p-4 flex items-center gap-3 transition-all cursor-pointer ${sel.has(p.id) ? 'border-violet-500 shadow-md' : 'border-transparent shadow-sm hover:shadow'}`}
            onClick={() => toggle(p.id)}>
            <QRCodeSVG value={urlEtiqueta(p.id)} size={64} level="M" />
            <div className="flex-1 min-w-0">
              <div className="font-bold text-slate-800 truncate">{p.nombre}</div>
              <div className="text-xs text-slate-500 truncate">{[p.concentracion, p.presentacion].filter(Boolean).join(' · ')}</div>
              <button onClick={e => { e.stopPropagation(); onVer(p.id); }} className="text-xs font-semibold text-violet-600 mt-1 hover:underline">👁️ Ver etiqueta virtual</button>
            </div>
            <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center text-xs ${sel.has(p.id) ? 'bg-violet-600 border-violet-600 text-white' : 'border-slate-300'}`}>{sel.has(p.id) && '✓'}</div>
          </div>
        ))}
        {lista.length === 0 && <p className="text-sm text-slate-400 col-span-full text-center py-8">No hay productos activos.</p>}
      </div>

      {/* Contenido de impresión (oculto en pantalla) */}
      <div style={{ display: 'none' }}>
        <div ref={ref} style={{ padding: '8mm', fontFamily: 'Arial, sans-serif' }}>
          <div style={{ display: 'grid', gridTemplateColumns: tam === 'grande' ? '1fr 1fr' : '1fr 1fr 1fr', gap: '6mm' }}>
            {elegidos.map(p => (
              <div key={p.id} style={{ border: '1.5px dashed #94a3b8', borderRadius: '4mm', padding: tam === 'grande' ? '6mm' : '3mm', textAlign: 'center', breakInside: 'avoid' }}>
                <div style={{ fontSize: tam === 'grande' ? '9pt' : '7pt', color: '#0f766e', fontWeight: 700, letterSpacing: '1px' }}>VIVENS · INVENTARIO</div>
                <div style={{ fontSize: tam === 'grande' ? '15pt' : '10pt', fontWeight: 800, margin: '2mm 0 1mm' }}>{nombre(p)}</div>
                <div style={{ fontSize: tam === 'grande' ? '9pt' : '7pt', color: '#475569', marginBottom: '3mm' }}>{p.presentacion}</div>
                <QRCodeSVG value={urlEtiqueta(p.id)} size={tam === 'grande' ? 150 : 90} level="M" />
                <div style={{ fontSize: tam === 'grande' ? '8pt' : '6pt', color: '#64748b', marginTop: '2mm' }}>📱 Escanea para ver stock, lotes y vencimientos</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
