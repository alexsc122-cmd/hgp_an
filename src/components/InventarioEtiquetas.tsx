import { CSSProperties, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useReactToPrint } from 'react-to-print';
import {
  Producto, Lote, diasParaVencer, semaforo, SEMAFORO_INFO, fmtFecha, fechaCaduca,
  distintivo, COLOR_NORMA, textoPosicion, ORIGEN_QR, sinFecha, LOTE_POR_ASIGNAR,
} from '../utils/inventario';

export const urlEtiqueta = (productoId: string) =>
  `${ORIGEN_QR}/?etiqueta=${encodeURIComponent(productoId)}`;

// ─── Etiqueta virtual (lo que se ve al escanear el QR de la percha) ───────────

const DISTINTIVO_TXT = {
  altoRiesgo: { t: 'MEDICAMENTO DE ALTO RIESGO', d: 'Doble verificación antes de preparar y administrar.' },
  lasa: { t: 'LASA · SE PARECE A OTRO', d: 'Nombre o aspecto similar a otro medicamento. Confirme antes de dispensar.' },
  electrolito: { t: 'ELECTROLITO CONCENTRADO', d: 'Debe diluirse antes de administrar. Nunca en bolo directo.' },
} as const;

export function EtiquetaVirtual({ producto, lotes, onClose, onSalida, onEntrada, puedeMover = false }: {
  puedeMover?: boolean;
  producto: Producto | undefined;
  lotes: Lote[];
  onClose: () => void;
  onSalida: (lote: Lote) => void;
  onEntrada: () => void;
}) {
  if (!producto) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 text-center max-w-sm">
          <p className="font-bold text-slate-800">Etiqueta no encontrada</p>
          <p className="text-sm text-slate-500 mt-1">El producto de este QR ya no existe en el catálogo.</p>
          <button onClick={onClose} className="mt-5 px-5 py-2 rounded-lg bg-teal-700 text-white font-semibold">Cerrar</button>
        </div>
      </div>
    );
  }

  const ls = lotes.filter(l => l.productoId === producto.id && l.cantidad > 0)
    .sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
  const total = ls.reduce((s, l) => s + l.cantidad, 0);
  const proximo = ls.find(l => sinFecha(l.vencimiento) || diasParaVencer(l.vencimiento) >= 0);
  const vencidos = ls.filter(l => !sinFecha(l.vencimiento) && diasParaVencer(l.vencimiento) < 0);
  const bajo = producto.stockMinimo > 0 && total < producto.stockMinimo;
  const d = distintivo(producto);
  const col = d ? COLOR_NORMA[d] : null;
  const dias = proximo && !sinFecha(proximo.vencimiento) ? diasParaVencer(proximo.vencimiento) : null;
  const estado = ls.length === 0 ? 'vacio' : !proximo ? 'vencido' : dias === null ? 'sinfecha' : semaforo(proximo.vencimiento);
  const tonoCad: Record<string, string> = {
    vacio: 'text-slate-400', vencido: 'text-slate-900', sinfecha: 'text-slate-500', rojo: 'text-red-600', amarillo: 'text-amber-600', ok: 'text-teal-700',
  };
  const tipoTxt = producto.tipo === 'dispositivo' ? 'Dispositivo médico' : producto.tipo === 'medicamento' ? 'Medicamento' : 'Producto';
  const lugares = producto.posiciones ?? [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-slate-50 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl fade-up max-h-[95vh] flex flex-col">
        {/* Encabezado */}
        <div className="bg-white px-5 pt-5 pb-4 relative border-b border-slate-200">
          <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: col ?? '#0f766e' }} />
          <button onClick={onClose} aria-label="Cerrar" className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600">✕</button>
          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800">{tipoTxt}</span>
            {producto.codigo && <span className="font-mono normal-case">{producto.codigo}</span>}
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mt-2 leading-tight pr-10">{producto.nombre}</h2>
          <p className="text-base text-slate-700 font-medium">{[producto.concentracion, producto.formaFarmaceutica].filter(Boolean).join(' · ')}</p>
          {(producto.envasePrimario || producto.presentacion) && (
            <p className="text-sm text-slate-500 mt-0.5">{[producto.envasePrimario, producto.presentacion].filter(Boolean).join(' · ')}</p>
          )}
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[11px] text-slate-400 font-mono">
            {producto.codigoATC && <span>ATC {producto.codigoATC}</span>}
            {producto.codigoFicha && <span>Ficha {producto.codigoFicha}</span>}
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          {/* Distintivo de la norma */}
          {d && col && (
            <div className="mx-4 mt-4 rounded-2xl p-3.5 flex items-center gap-3 text-white shadow-sm" style={{ background: col }}>
              <div className="w-11 h-11 rounded-full border-[3px] border-white flex items-center justify-center text-xl font-black shrink-0">!</div>
              <div>
                <div className="font-extrabold text-sm tracking-wide">{DISTINTIVO_TXT[d].t}</div>
                <div className="text-xs opacity-95 leading-snug">{DISTINTIVO_TXT[d].d}</div>
              </div>
            </div>
          )}

          {/* Resumen */}
          <div className="grid grid-cols-2 gap-3 px-4 mt-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Stock</div>
              <div className={`text-3xl font-bold mt-1 ${total === 0 || bajo ? 'text-red-600' : 'text-slate-900'}`}>{total}</div>
              <div className="text-xs text-slate-500">{producto.unidad}{bajo ? ` · mínimo ${producto.stockMinimo}` : ''}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Próxima caducidad</div>
              <div className={`text-lg font-bold mt-1.5 leading-tight ${tonoCad[estado]}`}>
                {estado === 'vacio' ? '—' : estado === 'vencido' ? 'Vencido' : estado === 'sinfecha' ? 'Sin registrar' : fmtFecha(proximo!.vencimiento)}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {dias !== null ? (dias === 0 ? 'caduca hoy' : `en ${dias} días`) : estado === 'sinfecha' ? 'registre lote y fecha' : ''}
              </div>
            </div>
          </div>
          {vencidos.length > 0 && (
            <div className="mx-4 mt-3 rounded-xl bg-slate-900 text-white text-sm px-3 py-2 font-semibold">⚠ {vencidos.length} lote(s) vencido(s): retirar y no dispensar.</div>
          )}

          {/* Ubicación */}
          {lugares.length > 0 && (
            <div className="px-4 mt-4">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Dónde está</div>
              <div className="flex flex-wrap gap-1.5">
                {lugares.map((x, k) => (
                  <span key={k} className="text-xs bg-white border border-slate-200 rounded-lg px-2 py-1"><span className="text-slate-500">{x.area}</span> · <b className="font-mono text-slate-800">{textoPosicion(x)}</b></span>
                ))}
              </div>
            </div>
          )}

          {/* Lotes */}
          <div className="px-4 mt-4 pb-4">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Lotes · se usa primero el que caduca antes</div>
            {ls.length === 0 && <p className="text-sm text-slate-400 text-center py-6 bg-white rounded-2xl border border-slate-200">Sin stock registrado.</p>}
            <div className="space-y-2">
              {ls.map(l => {
                const sf = sinFecha(l.vencimiento);
                const s = semaforo(l.vencimiento);
                const sugerido = l.id === proximo?.id;
                const porAsignar = l.lote === LOTE_POR_ASIGNAR;
                const barra = sf ? 'bg-slate-300' : s === 'vencido' ? 'bg-slate-900' : s === 'rojo' ? 'bg-red-500' : s === 'amarillo' ? 'bg-yellow-400' : 'bg-teal-500';
                return (
                  <div key={l.id} className={`bg-white rounded-2xl border p-3 flex items-center gap-3 ${sugerido ? 'border-teal-400 ring-1 ring-teal-400' : 'border-slate-200'}`}>
                    <div className={`w-1.5 self-stretch rounded-full ${barra}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {porAsignar
                          ? <span className="text-sm font-semibold text-slate-500 italic">Lote por asignar</span>
                          : <span className="font-mono font-bold text-slate-800">Lote {l.lote}</span>}
                        {sugerido && ls.length > 1 && <span className="text-[10px] font-bold bg-teal-700 text-white px-1.5 py-0.5 rounded">USAR PRIMERO</span>}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{l.ubicacion}</div>
                      {sf
                        ? <span className="inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-medium">Caducidad sin registrar</span>
                        : <span className={`inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full font-semibold ${SEMAFORO_INFO[s].cls}`}>Caduca {fmtFecha(l.vencimiento)} · {SEMAFORO_INFO[s].label}</span>}
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-slate-800 leading-none">{l.cantidad}</div>
                      {puedeMover && <button onClick={() => onSalida(l)} className="mt-1 text-xs font-semibold text-red-600 hover:underline">Sacar</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {puedeMover && <div className="p-4 bg-white border-t border-slate-200 grid grid-cols-2 gap-2">
          <button onClick={onEntrada} className="py-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold">＋ Entrada</button>
          <button onClick={() => proximo && onSalida(proximo)} disabled={!proximo} className="py-3 rounded-xl border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40">− Salida</button>
        </div>}
      </div>
    </div>
  );
}

// ─── Piezas de impresión según el Manual MSP 00046-2019 ───────────────────────
// Todas: Arial, texto negro, fondo blanco salvo los distintivos.

const ARIAL: CSSProperties = { fontFamily: 'Arial, Helvetica, sans-serif', color: '#000' };
const fit = (texto: string, base: number, maxChars: number) =>
  texto.length > maxChars ? Math.max(base * 0.55, (base * maxChars) / texto.length) : base;

/** Círculo de 17 mm (7.3.4.2 / 7.3.5 / 7.3.6). */
export function CirculoNorma({ tipo }: { tipo: 'altoRiesgo' | 'lasa' | 'electrolito' }) {
  const bg = COLOR_NORMA[tipo];
  return (
    <div style={{ ...ARIAL, width: '17mm', height: '17mm', borderRadius: '50%', background: bg, border: '0.3mm solid #000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', lineHeight: 1.05, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
      {tipo === 'altoRiesgo' && <><b style={{ fontSize: '8pt' }}>ALTO<br />RIESGO</b><span style={{ fontSize: '7pt' }}>⚠</span></>}
      {tipo === 'lasa' && <b style={{ fontSize: '12pt', letterSpacing: '0.5pt' }}>LASA</b>}
      {tipo === 'electrolito' && <><span style={{ fontSize: '5pt' }}>ELECTROLITO<br />CONCENTRADO</span><b style={{ fontSize: '8pt' }}>DILUIR</b></>}
    </div>
  );
}

/** Etiqueta QR de percha (virtual): el QR abre la ficha en vivo. */
export function EtiquetaQR({ p, tam, lugar }: { p: Producto; tam: 'chica' | 'mediana' | 'grande'; lugar?: string }) {
  const dims = { chica: { w: 50, h: 28, qr: 82, n: 8.5, s: 6.5 }, mediana: { w: 70, h: 38, qr: 116, n: 11, s: 8 }, grande: { w: 95, h: 50, qr: 160, n: 14, s: 10 } }[tam];
  const d = distintivo(p);
  const col = d ? COLOR_NORMA[d] : null;
  const sub = [p.concentracion, p.formaFarmaceutica].filter(Boolean).join(' · ');
  return (
    <div style={{ ...ARIAL, width: `${dims.w}mm`, height: `${dims.h}mm`, border: '0.3mm solid #94a3b8', borderRadius: '2mm', boxSizing: 'border-box', background: '#fff', display: 'flex', alignItems: 'center', gap: '2mm', padding: '1.5mm', overflow: 'hidden', borderLeft: col ? `2.5mm solid ${col}` : undefined, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
      <QRCodeSVG value={urlEtiqueta(p.id)} size={dims.qr} level="M" style={{ flexShrink: 0 }} />
      <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '0.8mm' }}>
        <div style={{ fontSize: `${dims.n}pt`, fontWeight: 700, lineHeight: 1.1, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.nombre}</div>
        {sub && <div style={{ fontSize: `${dims.s}pt`, lineHeight: 1.1 }}>{sub}</div>}
        <div style={{ fontSize: `${dims.s - 0.5}pt`, color: '#334155', fontFamily: 'monospace' }}>{p.codigo || p.codigoATC || ''}{lugar && <b style={{ color: '#000' }}> · 📍{lugar}</b>}</div>
        {d && <div style={{ fontSize: `${dims.s - 1}pt`, fontWeight: 700, color: col! }}>{d === 'altoRiesgo' ? 'ALTO RIESGO' : d === 'lasa' ? 'LASA' : 'ELECTROLITO · DILUIR'}</div>}
        <div style={{ fontSize: `${dims.s - 1.5}pt`, color: '#64748b' }}>📱 Escanee: stock, lotes y caducidad</div>
      </div>
    </div>
  );
}

/** 7.3.2 — Estantería/gaveta: 120 × 45 mm. */
export function EtiquetaEstanteria({ p }: { p: Producto }) {
  const d = distintivo(p);
  return (
    <div style={{ ...ARIAL, width: '120mm', height: '45mm', border: '0.4mm solid #000', background: '#fff', position: 'relative', boxSizing: 'border-box', padding: '1.5mm 3mm', textAlign: 'center', overflow: 'hidden' }}>
      <div style={{ fontSize: '18pt', textAlign: 'left', lineHeight: 1 }}>{p.codigoATC || ' '}</div>
      {d && <div style={{ position: 'absolute', top: '1.5mm', right: '2mm', transform: 'scale(0.72)', transformOrigin: 'top right' }}><CirculoNorma tipo={d} /></div>}
      <div style={{ fontSize: `${fit(p.nombre, 36, 16)}pt`, lineHeight: 1.05, whiteSpace: 'nowrap' }}>{p.nombre}</div>
      <div style={{ fontSize: `${fit(p.concentracion, 28, 22)}pt`, lineHeight: 1.1, whiteSpace: 'nowrap' }}>{p.concentracion}</div>
      <div style={{ fontSize: '24pt', lineHeight: 1.1, whiteSpace: 'nowrap' }}>{p.formaFarmaceutica}</div>
    </div>
  );
}

/** QR adjunto (complemento digital, va al lado de la etiqueta oficial). */
export function QRAdjunto({ p, alto }: { p: Producto; alto: string }) {
  return (
    <div style={{ ...ARIAL, height: alto, width: '30mm', border: '0.3mm dashed #64748b', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1mm', background: '#fff' }}>
      <QRCodeSVG value={urlEtiqueta(p.id)} size={86} level="M" />
      <div style={{ fontSize: '6pt', textAlign: 'center', lineHeight: 1.1 }}>Escanee para ver<br />stock y caducidad</div>
    </div>
  );
}

/** 7.2 — Bodega: 150 × 100 mm (por lote). */
export function EtiquetaBodega({ p, l, loteInterno }: { p: Producto; l: Lote; loteInterno: number }) {
  const cell: CSSProperties = { border: '0.3mm solid #000', padding: '1mm 2mm', fontSize: '14pt', textAlign: 'center', verticalAlign: 'middle', fontWeight: 700 };
  const d = distintivo(p);
  return (
    <div style={{ ...ARIAL, width: '150mm', height: '100mm', boxSizing: 'border-box', background: '#fff', position: 'relative' }}>
      <table style={{ width: '100%', height: '100%', borderCollapse: 'collapse', border: '0.5mm solid #000' }}>
        <tbody>
          <tr><td colSpan={3} style={{ ...cell, fontSize: `${fit(p.nombre.toUpperCase(), 30, 18)}pt`, position: 'relative' }}>
            {p.nombre.toUpperCase()}
            {d && <span style={{ position: 'absolute', right: '1.5mm', top: '50%', transform: 'translateY(-50%) scale(0.8)' }}><CirculoNorma tipo={d} /></span>}
          </td></tr>
          <tr>
            <td colSpan={2} style={cell}>{p.concentracion}</td>
            <td style={cell}>{p.envasePrimario}</td>
          </tr>
          <tr><td colSpan={3} style={cell}>{p.formaFarmaceutica}</td></tr>
          <tr>
            <td style={{ ...cell, textAlign: 'left' }}>Lote:<br />{l.lote}</td>
            <td style={cell}>Fecha caducidad:<br />{fmtFecha(l.vencimiento)}</td>
            <td style={cell}>{p.presentacion}</td>
          </tr>
          <tr><td colSpan={3} style={cell}>LOTE {loteInterno}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

/** 7.3.10.1 — Alerta de caducidad: 45 × 55 mm (rojo 2 meses / amarillo 4 meses). */
export function EtiquetaCaduca({ l }: { l: Lote }) {
  const rojo = diasParaVencer(l.vencimiento) <= 60;
  return (
    <div style={{ ...ARIAL, width: '45mm', height: '55mm', background: rojo ? COLOR_NORMA.caducaRojo : COLOR_NORMA.caducaAmarillo, border: '0.3mm solid #000', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2mm', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
      <b style={{ fontSize: '24pt' }}>CADUCA</b>
      <i style={{ fontSize: '10pt', textAlign: 'center' }}>{fechaCaduca(l.vencimiento)}</i>
      <span style={{ fontSize: '10pt', letterSpacing: '1pt' }}>- - - - - - - - -</span>
    </div>
  );
}

/** 7.3.4.1 — Rótulo de sección: 125 × 55 mm naranja. */
export function RotuloAltoRiesgo() {
  return (
    <div style={{ ...ARIAL, width: '125mm', height: '55mm', background: COLOR_NORMA.altoRiesgo, border: '0.5mm solid #000', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
      <b style={{ fontSize: '40pt', lineHeight: 1.05 }}>Medicamentos<br />de Alto Riesgo</b>
    </div>
  );
}

// ─── Centro de impresión ──────────────────────────────────────────────────────

type TipoImpresion = 'qr' | 'estanteria' | 'bodega' | 'caduca' | 'distintivos';

const TIPOS: { id: TipoImpresion; titulo: string; desc: string }[] = [
  { id: 'qr', titulo: 'QR de percha (virtual)', desc: 'Etiqueta compacta: al escanear abre la ficha en vivo' },
  { id: 'estanteria', titulo: 'Estantería / gaveta', desc: '7.3.2 · 120 × 45 mm · por producto, con QR adjunto' },
  { id: 'bodega', titulo: 'Bodega', desc: '7.2 · 150 × 100 mm · por lote, con QR adjunto' },
  { id: 'caduca', titulo: 'Alertas CADUCA', desc: '7.3.10 · 45 × 55 mm · rojo 2 meses, amarillo 4 meses' },
  { id: 'distintivos', titulo: 'Distintivos y rótulos', desc: '7.3.4–7.3.6 · círculos 17 mm y rótulo de alto riesgo' },
];

export function EtiquetasQRTab({ productos, lotes, onVer }: { productos: Producto[]; lotes: Lote[]; onVer: (id: string) => void }) {
  const activos = productos.filter(p => p.activo);
  const [tipo, setTipo] = useState<TipoImpresion>('qr');
  const [tamQR, setTamQR] = useState<'chica' | 'mediana' | 'grande'>('mediana');
  const [filtroTipo, setFiltroTipo] = useState<'' | 'medicamento' | 'dispositivo'>('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState('');
  const [conQR, setConQR] = useState(true);
  const [circ, setCirc] = useState({ altoRiesgo: 0, lasa: 0, electrolito: 0, rotulo: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const imprimir = useReactToPrint({ contentRef: ref, documentTitle: 'Etiquetas — Etiquetado seguro', pageStyle: '@page { size: A4; margin: 8mm; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }' });

  const prodById = useMemo(() => new Map(productos.map(p => [p.id, p])), [productos]);
  const conStock = useMemo(() => lotes.filter(l => l.cantidad > 0 && prodById.has(l.productoId)), [lotes, prodById]);
  // Número de lote interno = orden FEFO dentro del producto
  const loteInterno = useMemo(() => {
    const m = new Map<string, number>();
    const porProd = new Map<string, Lote[]>();
    conStock.forEach(l => porProd.set(l.productoId, [...(porProd.get(l.productoId) ?? []), l]));
    porProd.forEach(ls => {
      const lotesUnicos = [...new Set(ls.sort((a, b) => a.vencimiento.localeCompare(b.vencimiento)).map(l => l.lote))];
      ls.forEach(l => m.set(l.id, lotesUnicos.indexOf(l.lote) + 1));
    });
    return m;
  }, [conStock]);

  const q = busca.trim().toLowerCase();
  const match = (p?: Producto) => !!p && (!filtroTipo || p.tipo === filtroTipo) && (!q || `${p.nombre} ${p.concentracion} ${p.codigoATC ?? ''} ${p.codigo ?? ''} ${p.nombreOriginal ?? ''}`.toLowerCase().includes(q));

  const items: { id: string; titulo: string; sub: string; p?: Producto; l?: Lote }[] =
    tipo === 'estanteria' || tipo === 'qr'
      ? activos.filter(match).map(p => ({ id: p.id, titulo: p.nombre, sub: [p.codigo, p.concentracion, p.formaFarmaceutica].filter(Boolean).join(' · ') || p.nombreOriginal || '', p }))
      : tipo === 'bodega'
        ? conStock.filter(l => match(prodById.get(l.productoId))).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento))
            .map(l => ({ id: l.id, titulo: prodById.get(l.productoId)!.nombre, sub: `Lote ${l.lote} · caduca ${fmtFecha(l.vencimiento)} · ${l.ubicacion}`, p: prodById.get(l.productoId), l }))
        : tipo === 'caduca'
          ? conStock.filter(l => { const d = diasParaVencer(l.vencimiento); return d >= 0 && d <= 120; }).filter(l => match(prodById.get(l.productoId)))
              .sort((a, b) => a.vencimiento.localeCompare(b.vencimiento))
              .map(l => ({ id: l.id, titulo: prodById.get(l.productoId)!.nombre, sub: `Lote ${l.lote} · ${l.ubicacion} · ${fechaCaduca(l.vencimiento)}`, p: prodById.get(l.productoId), l }))
          : [];

  const elegidos = items.filter(i => sel.has(i.id));
  const cambiarTipo = (t: TipoImpresion) => { setTipo(t); setSel(new Set()); };
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const totalDistintivos = circ.altoRiesgo + circ.lasa + circ.electrolito + circ.rotulo;
  const puedeImprimir = tipo === 'distintivos' ? totalDistintivos > 0 : elegidos.length > 0;
  const faltanDatos = (p?: Producto) => !!p && (!p.codigoATC || !p.formaFarmaceutica || !p.concentracion);

  const flex: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '4mm', alignItems: 'flex-start' };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-lg font-bold text-slate-800">Etiquetado seguro de medicamentos</h2>
        <p className="text-sm text-slate-500 mt-1 max-w-3xl">
          Formatos del <b>Manual MSP – Acuerdo Ministerial 00046-2019</b> (Arial, texto negro, colores oficiales). El QR va como
          complemento <b>al lado</b> de la etiqueta oficial y abre la etiqueta virtual con stock, lotes y caducidad en tiempo real.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        {TIPOS.map(t => (
          <button key={t.id} onClick={() => cambiarTipo(t.id)}
            className={`text-left rounded-xl border p-3 transition-colors ${tipo === t.id ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
            <div className="text-sm font-semibold text-slate-800">{t.titulo}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{t.desc}</div>
          </button>
        ))}
      </div>

      {tipo !== 'distintivos' ? (
        <>
          <div className="flex flex-col sm:flex-row gap-2">
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar producto, concentración o ATC…"
              className="flex-1 border border-slate-200 rounded-lg px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-400" />
            <select value={filtroTipo} onChange={e => setFiltroTipo(e.target.value as typeof filtroTipo)} className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white">
              <option value="">Medicamentos y dispositivos</option>
              <option value="medicamento">Solo medicamentos</option>
              <option value="dispositivo">Solo dispositivos médicos</option>
            </select>
            {tipo === 'qr' && (
              <select value={tamQR} onChange={e => setTamQR(e.target.value as typeof tamQR)} className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white">
                <option value="chica">Chica 5 × 2,8 cm (≈ 30 por hoja)</option>
                <option value="mediana">Mediana 7 × 3,8 cm (≈ 14 por hoja)</option>
                <option value="grande">Grande 9,5 × 5 cm (≈ 10 por hoja)</option>
              </select>
            )}
            {tipo !== 'caduca' && tipo !== 'qr' && (
              <label className="flex items-center gap-2 text-sm bg-white border border-slate-200 rounded-lg px-3">
                <input type="checkbox" checked={conQR} onChange={e => setConQR(e.target.checked)} className="accent-teal-700" /> Incluir QR
              </label>
            )}
            <button onClick={() => setSel(new Set(items.map(i => i.id)))} className="px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold">Seleccionar todos</button>
            <button onClick={() => imprimir()} disabled={!puedeImprimir}
              className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-40">
              Imprimir {elegidos.length || ''}
            </button>
          </div>

          {tipo === 'caduca' && <p className="text-xs text-slate-500">Se listan los lotes que caducan en los próximos 4 meses. Colóquela adjunta al lado derecho de la etiqueta de identificación del medicamento.</p>}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {items.map(it => (
              <div key={it.id} onClick={() => toggle(it.id)}
                className={`rounded-xl bg-white border p-3 flex items-center gap-3 cursor-pointer transition-colors ${sel.has(it.id) ? 'border-teal-600 ring-1 ring-teal-600' : 'border-slate-200 hover:border-slate-300'}`}>
                <div className={`w-5 h-5 rounded border flex items-center justify-center text-xs shrink-0 ${sel.has(it.id) ? 'bg-teal-700 border-teal-700 text-white' : 'border-slate-300'}`}>{sel.has(it.id) && '✓'}</div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-800 truncate">{it.titulo}</div>
                  <div className="text-xs text-slate-500 truncate">{it.sub}</div>
                  {tipo !== 'caduca' && tipo !== 'qr' && faltanDatos(it.p) && <div className="text-[11px] text-amber-700">Faltan datos de la norma (ATC / forma / concentración)</div>}
                  {it.l && tipo === 'caduca' && (
                    <span className="inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ background: diasParaVencer(it.l.vencimiento) <= 60 ? COLOR_NORMA.caducaRojo : COLOR_NORMA.caducaAmarillo }}>
                      {diasParaVencer(it.l.vencimiento) <= 60 ? 'ROJA · 2 meses' : 'AMARILLA · 4 meses'}
                    </span>
                  )}
                </div>
                {it.p && <button onClick={e => { e.stopPropagation(); onVer(it.p!.id); }} className="text-xs font-semibold text-teal-700 hover:underline shrink-0">Ver</button>}
              </div>
            ))}
            {items.length === 0 && <p className="text-sm text-slate-400 col-span-full text-center py-8">{tipo === 'caduca' ? 'Ningún lote caduca en los próximos 4 meses.' : 'Sin resultados.'}</p>}
          </div>
        </>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <p className="text-sm text-slate-500">Hojas de distintivos para colocar en el envase primario o secundario sin cubrir nombre, concentración, lote, caducidad ni vía. También aplican a <b>coches de paro</b> y botiquines.</p>
          {([
            ['altoRiesgo', 'Círculos ALTO RIESGO (naranja)', 'altoRiesgo'],
            ['lasa', 'Círculos LASA (azul)', 'lasa'],
            ['electrolito', 'Círculos ELECTROLITO CONCENTRADO · DILUIR (verde)', 'electrolito'],
          ] as const).map(([k, t, tp]) => (
            <div key={k} className="flex items-center gap-4">
              <CirculoNorma tipo={tp} />
              <div className="flex-1 text-sm font-medium text-slate-700">{t}</div>
              <input type="number" min={0} step={10} value={circ[k]} onChange={e => setCirc({ ...circ, [k]: Math.max(0, Number(e.target.value)) })}
                className="w-24 border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            </div>
          ))}
          <div className="flex items-center gap-4">
            <div className="w-[68px] h-[30px] rounded" style={{ background: COLOR_NORMA.altoRiesgo, border: '1px solid #000' }} />
            <div className="flex-1 text-sm font-medium text-slate-700">Rótulo de sección “Medicamentos de Alto Riesgo” (125 × 55 mm)</div>
            <input type="number" min={0} value={circ.rotulo} onChange={e => setCirc({ ...circ, rotulo: Math.max(0, Number(e.target.value)) })}
              className="w-24 border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end">
            <button onClick={() => imprimir()} disabled={!puedeImprimir} className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-40">Imprimir</button>
          </div>
        </div>
      )}

      {/* Contenido de impresión (oculto en pantalla) */}
      <div style={{ display: 'none' }}>
        <div ref={ref}>
          {tipo === 'qr' && (
            <div style={{ ...flex, gap: '3mm' }}>
              {elegidos.flatMap(it => {
                const pos = it.p!.posiciones ?? [];
                return pos.length === 0
                  ? [<div key={it.id} style={{ breakInside: 'avoid' }}><EtiquetaQR p={it.p!} tam={tamQR} /></div>]
                  : pos.map((x, k) => <div key={`${it.id}-${k}`} style={{ breakInside: 'avoid' }}><EtiquetaQR p={it.p!} tam={tamQR} lugar={textoPosicion(x)} /></div>);
              })}
            </div>
          )}
          {tipo === 'estanteria' && (
            <div style={flex}>
              {elegidos.map(it => (
                <div key={it.id} style={{ display: 'flex', breakInside: 'avoid' }}>
                  <EtiquetaEstanteria p={it.p!} />
                  {conQR && <QRAdjunto p={it.p!} alto="45mm" />}
                </div>
              ))}
            </div>
          )}
          {tipo === 'bodega' && (
            <div style={flex}>
              {elegidos.map(it => (
                <div key={it.id} style={{ display: 'flex', breakInside: 'avoid' }}>
                  <EtiquetaBodega p={it.p!} l={it.l!} loteInterno={loteInterno.get(it.l!.id) ?? 1} />
                  {conQR && <QRAdjunto p={it.p!} alto="100mm" />}
                </div>
              ))}
            </div>
          )}
          {tipo === 'caduca' && (
            <div style={flex}>
              {elegidos.map(it => <div key={it.id} style={{ breakInside: 'avoid' }}><EtiquetaCaduca l={it.l!} /></div>)}
            </div>
          )}
          {tipo === 'distintivos' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6mm' }}>
              {(['altoRiesgo', 'lasa', 'electrolito'] as const).filter(k => circ[k] > 0).map(k => (
                <div key={k} style={{ ...flex, gap: '3mm' }}>
                  {Array.from({ length: circ[k] }, (_, i) => <CirculoNorma key={i} tipo={k} />)}
                </div>
              ))}
              {circ.rotulo > 0 && (
                <div style={flex}>{Array.from({ length: circ.rotulo }, (_, i) => <div key={i} style={{ breakInside: 'avoid' }}><RotuloAltoRiesgo /></div>)}</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
