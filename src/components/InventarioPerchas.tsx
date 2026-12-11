import { CSSProperties, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useReactToPrint } from 'react-to-print';
import {
  Producto, Lote, Percha, prefijoArea, codigoPercha, urlPercha, invSavePercha, invDeletePercha,
  diasParaVencer, semaforo, SEMAFORO_INFO, fmtFecha, sinFecha, distintivo, COLOR_NORMA,
} from '../utils/inventario';

const input = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400';
const label = 'block text-xs font-semibold text-slate-600 mb-1';

/** Productos ubicados en una percha, con su nivel. */
export function contenidoPercha(percha: Percha, productos: Producto[]) {
  const out: { p: Producto; nivel: string }[] = [];
  productos.filter(p => p.activo).forEach(p => (p.posiciones ?? []).forEach(pos => {
    if (pos.percha === percha.codigo) out.push({ p, nivel: pos.nivel });
  }));
  return out.sort((a, b) => a.nivel.localeCompare(b.nivel, 'es', { numeric: true }) || a.p.nombre.localeCompare(b.p.nombre));
}

// ─── Vista virtual de la percha (al escanear su QR) ───────────────────────────

export function PerchaVirtual({ percha, codigo, productos, lotes, onClose, onVerProducto }: {
  percha: Percha | undefined; codigo: string; productos: Producto[]; lotes: Lote[];
  onClose: () => void; onVerProducto: (id: string) => void;
}) {
  if (!percha) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 text-center max-w-sm">
          <p className="font-bold text-slate-800">Percha {codigo} no encontrada</p>
          <p className="text-sm text-slate-500 mt-1">Puede haber sido eliminada del registro.</p>
          <button onClick={onClose} className="mt-5 px-5 py-2 rounded-lg bg-teal-700 text-white font-semibold">Cerrar</button>
        </div>
      </div>
    );
  }
  const items = contenidoPercha(percha, productos).map(({ p, nivel }) => {
    const ls = lotes.filter(l => l.productoId === p.id && l.ubicacion === percha.area && l.cantidad > 0)
      .sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
    return { p, nivel, total: ls.reduce((s, l) => s + l.cantidad, 0), prox: ls.find(l => diasParaVencer(l.vencimiento) >= 0 || sinFecha(l.vencimiento)), vencidos: ls.filter(l => !sinFecha(l.vencimiento) && diasParaVencer(l.vencimiento) < 0).length };
  });
  const niveles = [...new Set(items.map(i => i.nivel))];
  const alertas = items.filter(i => i.vencidos > 0 || (i.prox && !sinFecha(i.prox.vencimiento) && diasParaVencer(i.prox.vencimiento) <= 120)).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl fade-up max-h-[95vh] flex flex-col">
        <div className="bg-slate-800 text-white px-6 pt-5 pb-5 relative">
          <button onClick={onClose} className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-lg">✕</button>
          <div className="text-xs font-semibold uppercase tracking-widest text-slate-300">{percha.area}</div>
          <h2 className="text-3xl font-bold font-mono mt-1">{percha.codigo}</h2>
          {percha.descripcion && <p className="text-sm text-slate-300">{percha.descripcion}</p>}
          <div className="flex gap-4 mt-3 text-sm">
            <span><b>{items.length}</b> ítems</span>
            <span><b>{percha.niveles}</b> niveles</span>
            {alertas > 0 && <span className="text-amber-300"><b>{alertas}</b> con caducidad próxima</span>}
          </div>
        </div>
        <div className="p-4 overflow-y-auto flex-1 space-y-4">
          {items.length === 0 && <p className="text-sm text-slate-400 text-center py-8">Aún no hay ítems asignados a esta percha.</p>}
          {niveles.map(n => (
            <div key={n || '—'}>
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">{n ? `Nivel ${n} · ${percha.codigo}-N${n}` : 'Sin nivel'}</div>
              <div className="space-y-1.5">
                {items.filter(i => i.nivel === n).map(({ p, total, prox, vencidos }) => {
                  const d = distintivo(p);
                  return (
                    <button key={p.id} onClick={() => onVerProducto(p.id)} className="w-full text-left rounded-xl border border-slate-200 hover:border-teal-400 p-3 flex items-center gap-3"
                      style={d ? { borderLeft: `4px solid ${COLOR_NORMA[d]}` } : undefined}>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-slate-800 text-sm truncate">{p.nombre} {p.concentracion}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{p.codigo}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {vencidos > 0 && <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-white font-semibold">{vencidos} lote(s) vencido(s)</span>}
                          {prox && (sinFecha(prox.vencimiento)
                            ? <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">Caducidad sin registrar</span>
                            : <span className={`text-[11px] px-1.5 py-0.5 rounded font-semibold ${SEMAFORO_INFO[semaforo(prox.vencimiento)].cls}`}>Caduca {fmtFecha(prox.vencimiento)}</span>)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-xl font-bold ${total === 0 ? 'text-red-600' : 'text-slate-800'}`}>{total}</div>
                        <div className="text-[10px] text-slate-400">{total === 0 ? 'sin stock' : p.unidad}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Rótulo de percha para imprimir ───────────────────────────────────────────

const ARIAL: CSSProperties = { fontFamily: 'Arial, Helvetica, sans-serif', color: '#000' };

export function RotuloPercha({ percha }: { percha: Percha }) {
  return (
    <div style={{ ...ARIAL, width: '125mm', height: '70mm', border: '0.6mm solid #000', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: '5mm', padding: '5mm', background: '#fff' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '14pt', fontWeight: 700, textTransform: 'uppercase' }}>{percha.area}</div>
        <div style={{ fontSize: '48pt', fontWeight: 700, lineHeight: 1.05, letterSpacing: '1pt' }}>{percha.codigo}</div>
        {percha.descripcion && <div style={{ fontSize: '13pt', marginTop: '1mm' }}>{percha.descripcion}</div>}
        <div style={{ fontSize: '10pt', marginTop: '2mm', color: '#334155' }}>Niveles: {Array.from({ length: percha.niveles }, (_, i) => `N${i + 1}`).join(' · ')}</div>
      </div>
      <div style={{ textAlign: 'center' }}>
        <QRCodeSVG value={urlPercha(percha.codigo)} size={170} level="M" />
        <div style={{ fontSize: '7.5pt', color: '#475569', marginTop: '1mm' }}>Escanee para ver el contenido</div>
      </div>
    </div>
  );
}

/** Tira pequeña para cada nivel: B-P01-N2. */
export function RotuloNivel({ percha, nivel }: { percha: Percha; nivel: number }) {
  return (
    <div style={{ ...ARIAL, width: '60mm', height: '18mm', border: '0.4mm solid #000', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '2mm', background: '#fff' }}>
      <span style={{ fontSize: '9pt' }}>NIVEL</span>
      <b style={{ fontSize: '22pt', fontFamily: 'Arial', letterSpacing: '0.5pt' }}>{percha.codigo}-N{nivel}</b>
    </div>
  );
}

// ─── Modal crear/editar percha ────────────────────────────────────────────────

function PerchaModal({ inicial, perchas, areas, onClose, onSaved }: {
  inicial: Percha | null; perchas: Percha[]; areas: string[]; onClose: () => void; onSaved: (p: Percha) => void;
}) {
  const [area, setArea] = useState(inicial?.area ?? (areas.find(a => /bodega/i.test(a)) ?? areas[0] ?? 'Bodega'));
  const [prefijo, setPrefijo] = useState(inicial ? inicial.codigo.split('-P')[0] : prefijoArea(area));
  const [prefijoManual, setPrefijoManual] = useState(!!inicial);
  const siguiente = (pre: string) => Math.max(0, ...perchas.filter(p => p.codigo.startsWith(`${pre}-P`)).map(p => p.numero)) + 1;
  const [numero, setNumero] = useState(inicial?.numero ?? siguiente(prefijo));
  const [niveles, setNiveles] = useState(inicial?.niveles ?? 4);
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? '');
  const [cantidad, setCantidad] = useState(1);
  const [error, setError] = useState('');
  const [otra, setOtra] = useState(false);

  const cambiarArea = (a: string) => {
    setArea(a);
    if (!prefijoManual) { const pre = prefijoArea(a); setPrefijo(pre); setNumero(siguiente(pre)); }
  };
  const codigo = codigoPercha(prefijo.trim().toUpperCase() || 'X', numero);

  const guardar = async () => {
    if (!area.trim()) return setError('Indique el área.');
    if (niveles < 1 || niveles > 20) return setError('Niveles entre 1 y 20.');
    const nuevas: Percha[] = [];
    for (let i = 0; i < (inicial ? 1 : cantidad); i++) {
      const cod = codigoPercha(prefijo.trim().toUpperCase(), numero + i);
      if (!inicial && perchas.some(p => p.codigo === cod)) return setError(`Ya existe la percha ${cod}.`);
      nuevas.push({ id: inicial?.id ?? cod, codigo: inicial?.codigo ?? cod, area: area.trim(), numero: inicial?.numero ?? numero + i, niveles, descripcion: descripcion.trim(), creadoEn: inicial?.creadoEn ?? new Date().toISOString() });
    }
    try { for (const n of nuevas) { await invSavePercha(n); onSaved(n); } onClose(); }
    catch { setError('No se pudo guardar.'); }
  };

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="px-6 py-4 border-b border-slate-100 flex justify-between"><h2 className="font-bold text-slate-800">{inicial ? `Editar percha ${inicial.codigo}` : 'Nueva percha'}</h2><button onClick={onClose} className="text-slate-400 text-xl">✕</button></div>
        <div className="px-6 py-4 space-y-3">
          <div><label className={label}>Área</label>
            {!otra ? (
              <select value={area} onChange={e => e.target.value === '__otra' ? (setOtra(true), cambiarArea('')) : cambiarArea(e.target.value)} disabled={!!inicial} className={input}>
                {[...new Set([...areas, area].filter(Boolean))].map(a => <option key={a} value={a}>{a}</option>)}
                <option value="__otra">＋ Nueva área…</option>
              </select>
            ) : (
              <div className="flex gap-2">
                <input autoFocus value={area} onChange={e => cambiarArea(e.target.value)} className={input} placeholder="Ej: Farmacia, Bodega insumos, Sala HD" />
                <button type="button" onClick={() => { setOtra(false); cambiarArea(areas[0] ?? 'Bodega'); }} className="text-xs text-slate-500 px-2">Cancelar</button>
              </div>
            )}
            <p className="text-[11px] text-slate-400 mt-1">Elija un área existente o cree una nueva (Farmacia, Bodega de insumos…).</p>
          </div>
          {!inicial && (
            <div className="grid grid-cols-3 gap-3">
              <div><label className={label}>Prefijo</label><input value={prefijo} onChange={e => { setPrefijo(e.target.value.toUpperCase()); setPrefijoManual(true); setNumero(siguiente(e.target.value.toUpperCase())); }} className={input} /></div>
              <div><label className={label}>Desde N°</label><input type="number" min={1} value={numero} onChange={e => setNumero(Math.max(1, Number(e.target.value)))} className={input} /></div>
              <div><label className={label}>¿Cuántas?</label><input type="number" min={1} max={50} value={cantidad} onChange={e => setCantidad(Math.min(50, Math.max(1, Number(e.target.value))))} className={input} /></div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><label className={label}>Niveles (repisas)</label><input type="number" min={1} max={20} value={niveles} onChange={e => setNiveles(Number(e.target.value))} className={input} /></div>
            <div><label className={label}>Descripción (opcional)</label><input value={descripcion} onChange={e => setDescripcion(e.target.value)} className={input} placeholder="Sueros, insumos HD…" /></div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm">
            Código: <b className="font-mono">{inicial?.codigo ?? codigo}</b>
            {!inicial && cantidad > 1 && <> … <b className="font-mono">{codigoPercha(prefijo || 'X', numero + cantidad - 1)}</b></>}
            <div className="text-xs text-slate-500 mt-0.5">Lugares: {(inicial?.codigo ?? codigo)}-N1 … -N{niveles}</div>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 text-sm">Cancelar</button>
          <button onClick={guardar} className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold">Guardar</button>
        </div>
      </div>
    </div>
  );
}

// ─── Pestaña Perchas ──────────────────────────────────────────────────────────

export function PerchasTab({ perchas, productos, lotes, areas, puedeAdministrar, onChange, onVer }: {
  perchas: Percha[]; productos: Producto[]; lotes: Lote[]; areas: string[]; puedeAdministrar: boolean;
  onChange: (p: Percha[]) => void; onVer: (codigo: string) => void;
}) {
  const [modal, setModal] = useState<Percha | 'nueva' | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [conNiveles, setConNiveles] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const imprimir = useReactToPrint({ contentRef: ref, documentTitle: 'Rótulos de perchas', pageStyle: '@page { size: A4; margin: 8mm; }' });

  const porArea = useMemo(() => {
    const m = new Map<string, Percha[]>();
    perchas.forEach(p => m.set(p.area, [...(m.get(p.area) ?? []), p]));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [perchas]);
  const sinUbicar = productos.filter(p => p.activo && (p.posiciones ?? []).length === 0).length;
  const elegidas = perchas.filter(p => sel.has(p.id));
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const eliminar = async (p: Percha) => {
    if (contenidoPercha(p, productos).length > 0) { alert('La percha tiene ítems asignados. Reubíquelos antes de eliminarla.'); return; }
    if (!confirm(`¿Eliminar la percha ${p.codigo}?`)) return;
    try { await invDeletePercha(p.id); onChange(perchas.filter(x => x.id !== p.id)); } catch { alert('No se pudo eliminar.'); }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-lg font-bold text-slate-800">Perchas y ubicaciones físicas</h2>
          <p className="text-sm text-slate-500 mt-1">
            Cada percha tiene un código (<b className="font-mono">B-P01</b>) y cada repisa un lugar (<b className="font-mono">B-P01-N2</b>).
            Asigne los ítems a su lugar desde <b>Productos → Editar</b>. El rótulo de la percha lleva un QR que muestra su contenido.
          </p>
          {sinUbicar > 0 && <p className="text-xs text-amber-700 mt-2">{sinUbicar} ítems activos aún no tienen lugar asignado.</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {puedeAdministrar && <button onClick={() => setModal('nueva')} className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold">＋ Nueva percha</button>}
          <label className="flex items-center gap-2 text-sm border border-slate-200 rounded-lg px-3"><input type="checkbox" checked={conNiveles} onChange={e => setConNiveles(e.target.checked)} className="accent-teal-700" />Con tiras de nivel</label>
          <button onClick={() => imprimir()} disabled={elegidas.length === 0} className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold disabled:opacity-40">Imprimir rótulos {elegidas.length || ''}</button>
        </div>
      </div>

      {perchas.length === 0 && <p className="text-sm text-slate-400 text-center py-10 bg-white rounded-xl border border-slate-200">Aún no hay perchas registradas.</p>}

      {porArea.map(([area, ps]) => (
        <div key={area}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold text-slate-700 uppercase tracking-wide">{area} <span className="text-slate-400 font-normal">· {ps.length} perchas</span></h3>
            <button onClick={() => setSel(prev => new Set([...prev, ...ps.map(p => p.id)]))} className="text-xs text-teal-700 font-semibold">Seleccionar todas</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {ps.map(p => {
              const cont = contenidoPercha(p, productos);
              const alerta = cont.filter(({ p: pr }) => lotes.some(l => l.productoId === pr.id && l.ubicacion === p.area && l.cantidad > 0 && !sinFecha(l.vencimiento) && diasParaVencer(l.vencimiento) <= 120)).length;
              return (
                <div key={p.id} className={`bg-white rounded-xl border p-4 ${sel.has(p.id) ? 'border-teal-600 ring-1 ring-teal-600' : 'border-slate-200'}`}>
                  <div className="flex items-start gap-3">
                    <input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} className="mt-1.5 accent-teal-700" />
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-xl font-bold text-slate-800">{p.codigo}</div>
                      <div className="text-xs text-slate-500 truncate">{p.descripcion || '—'} · {p.niveles} niveles</div>
                      <div className="text-xs mt-1"><b>{cont.length}</b> ítems{alerta > 0 && <span className="text-amber-700"> · {alerta} con caducidad ≤ 4 meses</span>}</div>
                    </div>
                  </div>
                  <div className="flex gap-3 mt-3 text-xs font-semibold">
                    <button onClick={() => onVer(p.codigo)} className="text-teal-700 hover:underline">Ver contenido</button>
                    {puedeAdministrar && <><button onClick={() => setModal(p)} className="text-slate-600 hover:underline">Editar</button>
                    <button onClick={() => eliminar(p)} className="text-red-500 hover:underline">Eliminar</button></>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {modal && (
        <PerchaModal inicial={modal === 'nueva' ? null : modal} perchas={perchas} areas={areas} onClose={() => setModal(null)}
          onSaved={n => onChange([...perchas.filter(x => x.id !== n.id), n].sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true })))} />
      )}

      <div style={{ display: 'none' }}>
        <div ref={ref} style={{ display: 'flex', flexDirection: 'column', gap: '6mm' }}>
          {elegidas.map(p => (
            <div key={p.id} style={{ breakInside: 'avoid', display: 'flex', flexDirection: 'column', gap: '3mm' }}>
              <RotuloPercha percha={p} />
              {conNiveles && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3mm' }}>
                  {Array.from({ length: p.niveles }, (_, i) => <RotuloNivel key={i} percha={p} nivel={i + 1} />)}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
