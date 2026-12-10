import { useEffect, useMemo, useState } from 'react';
import { Usuario } from '../types';
import { ModuleNav } from './ModuleHub';
import { EtiquetaVirtual, EtiquetasQRTab } from './InventarioEtiquetas';
import {
  Producto, Lote, Movimiento, CocheParo, CocheItem, TipoMovimiento, StockError,
  invLoadProductos, invLoadLotes, invLoadMovimientos, invLoadCoches,
  invSaveProducto, invDeleteProducto, invSaveCoche, invDeleteCoche,
  invEntrada, invSalida, invTransferencia, invAjuste,
  diasParaVencer, semaforo, SEMAFORO_INFO, fmtFecha,
} from '../utils/inventario';

type Tab = 'alertas' | 'stock' | 'coches' | 'etiquetas' | 'movimientos' | 'productos';

const input = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400';
const label = 'block text-xs font-semibold text-gray-600 mb-1';
const btnPrimary = 'bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-semibold px-4 py-2 rounded-xl text-sm shadow-sm transition-all disabled:opacity-50';
const btnGhost = 'px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition-colors';

const nombreProducto = (p?: Producto) =>
  p ? [p.nombre, p.concentracion, p.presentacion].filter(Boolean).join(' · ') : '(producto eliminado)';

function Badge({ venc }: { venc: string }) {
  const s = semaforo(venc);
  const d = diasParaVencer(venc);
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${SEMAFORO_INFO[s].cls}`}>
      {s === 'vencido' ? `Vencido hace ${-d} d` : `${d} d`}
    </span>
  );
}

function Modal({ titulo, onClose, children, footer }: { titulo: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between shrink-0">
          <h2 className="font-bold text-teal-900 text-base">{titulo}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">✕</button>
        </div>
        <div className="px-6 py-4 space-y-4 overflow-y-auto flex-1">{children}</div>
        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-2 shrink-0">{footer}</div>
      </div>
    </div>
  );
}

// ─── Modal de movimiento ──────────────────────────────────────────────────────

const MOTIVOS: Record<TipoMovimiento, string[]> = {
  entrada: ['Compra / recepción', 'Donación', 'Devolución', 'Saldo inicial'],
  salida: ['Despacho a paciente', 'Consumo en procedimiento', 'Uso en coche de paro', 'Baja por vencimiento', 'Baja por daño'],
  transferencia: ['Reposición coche de paro', 'Cambio de ubicación'],
  ajuste: ['Conteo físico', 'Corrección de error'],
};

const TITULO_MOV: Record<TipoMovimiento, string> = {
  entrada: '➕ Registrar entrada',
  salida: '➖ Registrar salida',
  transferencia: '↔️ Transferir entre ubicaciones',
  ajuste: '⚖️ Ajuste por conteo físico',
};

function MovimientoModal({ tipo, productos, lotes, ubicaciones, usuario, inicial, onClose, onDone }: {
  tipo: TipoMovimiento;
  productos: Producto[];
  lotes: Lote[];
  ubicaciones: string[];
  usuario: string;
  inicial?: { productoId?: string; loteId?: string; ubicacion?: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const activos = productos.filter(p => p.activo);
  const [productoId, setProductoId] = useState(inicial?.productoId ?? '');
  const [ubicacion, setUbicacion] = useState(inicial?.ubicacion ?? '');
  const [loteNum, setLoteNum] = useState('');
  const [venc, setVenc] = useState('');
  const [loteId, setLoteId] = useState(inicial?.loteId ?? '');
  const [cantidad, setCantidad] = useState('');
  const [destino, setDestino] = useState('');
  const [motivo, setMotivo] = useState(MOTIVOS[tipo][0]);
  const [obs, setObs] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const producto = productos.find(p => p.id === productoId);

  // Lotes con stock del producto, ordenados FEFO (vence primero → primero)
  const lotesFefo = useMemo(() => lotes
    .filter(l => l.productoId === productoId && l.cantidad > 0 && (!ubicacion || l.ubicacion === ubicacion))
    .sort((a, b) => a.vencimiento.localeCompare(b.vencimiento) || a.ubicacion.localeCompare(b.ubicacion)),
  [lotes, productoId, ubicacion]);

  // Sugerencia FEFO: el primer lote NO vencido (o el primero si todos vencieron)
  useEffect(() => {
    if (tipo === 'entrada') return;
    if (lotesFefo.some(l => l.id === loteId)) return;
    const sugerido = lotesFefo.find(l => diasParaVencer(l.vencimiento) >= 0) ?? lotesFefo[0];
    setLoteId(sugerido?.id ?? '');
  }, [lotesFefo, loteId, tipo]);

  const lote = lotes.find(l => l.id === loteId);
  const sugeridoId = (lotesFefo.find(l => diasParaVencer(l.vencimiento) >= 0) ?? lotesFefo[0])?.id;
  const ubicacionesConStock = [...new Set(lotes.filter(l => l.productoId === productoId && l.cantidad > 0).map(l => l.ubicacion))].sort();

  const guardar = async () => {
    setError('');
    const q = Number(cantidad);
    if (!producto) return setError('Selecciona un producto.');
    if (!Number.isFinite(q) || q < 0 || (tipo !== 'ajuste' && q <= 0) || !Number.isInteger(q)) {
      return setError('Ingresa una cantidad válida (número entero).');
    }
    const motivoTxt = obs.trim() ? `${motivo} — ${obs.trim()}` : motivo;
    setSaving(true);
    try {
      if (tipo === 'entrada') {
        if (!loteNum.trim()) throw new StockError('Ingresa el número de lote.');
        if (!venc) throw new StockError('Ingresa la fecha de vencimiento.');
        if (!ubicacion.trim()) throw new StockError('Indica la ubicación.');
        await invEntrada({ producto, lote: loteNum.trim(), vencimiento: venc, ubicacion: ubicacion.trim(), cantidad: q, motivo: motivoTxt, usuario });
      } else {
        if (!lote) throw new StockError('Selecciona el lote.');
        if (tipo === 'salida') {
          if (diasParaVencer(lote.vencimiento) < 0 && motivo !== 'Baja por vencimiento'
            && !confirm('⚠️ Este lote está VENCIDO. ¿Seguro que deseas despacharlo?')) { setSaving(false); return; }
          await invSalida(lote, producto, q, motivoTxt, usuario);
        } else if (tipo === 'transferencia') {
          if (!destino.trim()) throw new StockError('Indica la ubicación de destino.');
          await invTransferencia(lote, producto, q, destino.trim(), motivoTxt, usuario);
        } else {
          await invAjuste(lote, producto, q, motivoTxt, usuario);
        }
      }
      onDone();
    } catch (e) {
      setError(e instanceof StockError ? e.message : 'No se pudo guardar. Verifica tu conexión e intenta de nuevo.');
      setSaving(false);
    }
  };

  return (
    <Modal
      titulo={TITULO_MOV[tipo]}
      onClose={onClose}
      footer={<>
        <button onClick={onClose} className={btnGhost}>Cancelar</button>
        <button onClick={guardar} disabled={saving} className={btnPrimary}>{saving ? 'Guardando…' : 'Guardar'}</button>
      </>}
    >
      <div>
        <label className={label}>Producto</label>
        <select value={productoId} onChange={e => { setProductoId(e.target.value); setLoteId(''); }} className={input}>
          <option value="">— Selecciona —</option>
          {activos.map(p => <option key={p.id} value={p.id}>{nombreProducto(p)}</option>)}
        </select>
        {activos.length === 0 && <p className="text-xs text-amber-700 mt-1">Primero registra productos en la pestaña “Productos”.</p>}
      </div>

      {tipo === 'entrada' ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>N° de lote</label>
              <input value={loteNum} onChange={e => setLoteNum(e.target.value)} className={input} placeholder="Ej: L2345" />
            </div>
            <div>
              <label className={label}>Fecha de vencimiento</label>
              <input type="date" value={venc} onChange={e => setVenc(e.target.value)} className={input} />
            </div>
          </div>
          <div>
            <label className={label}>Ubicación</label>
            <input list="inv-ubicaciones" value={ubicacion} onChange={e => setUbicacion(e.target.value)} className={input} placeholder="Ej: Bodega de farmacia" />
          </div>
          {venc && diasParaVencer(venc) < 0 && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">⚠️ La fecha de vencimiento ya pasó.</p>}
        </>
      ) : (
        <>
          <div>
            <label className={label}>Ubicación de origen</label>
            <select value={ubicacion} onChange={e => { setUbicacion(e.target.value); setLoteId(''); }} className={input} disabled={!productoId}>
              <option value="">Todas</option>
              {ubicacionesConStock.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
          <div>
            <label className={label}>Lote <span className="font-normal text-teal-600">— ordenados por vencimiento (se sugiere el que vence primero)</span></label>
            {productoId && lotesFefo.length === 0 ? (
              <p className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">No hay stock de este producto{ubicacion ? ' en esta ubicación' : ''}.</p>
            ) : (
              <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-48 overflow-y-auto">
                {lotesFefo.map(l => (
                  <label key={l.id} className={`flex items-center gap-2 px-3 py-2 cursor-pointer text-sm ${loteId === l.id ? 'bg-teal-50' : 'hover:bg-gray-50'}`}>
                    <input type="radio" name="lote" checked={loteId === l.id} onChange={() => setLoteId(l.id)} className="accent-teal-700" />
                    <span className="font-mono font-semibold">{l.lote}</span>
                    <span className="text-xs text-gray-500 truncate">{l.ubicacion}</span>
                    <span className="ml-auto text-xs text-gray-600 whitespace-nowrap">{l.cantidad} u · {fmtFecha(l.vencimiento)}</span>
                    <Badge venc={l.vencimiento} />
                    {l.id === sugeridoId && <span className="text-xs text-teal-700 font-bold">★</span>}
                  </label>
                ))}
              </div>
            )}
          </div>
          {tipo === 'transferencia' && (
            <div>
              <label className={label}>Ubicación de destino</label>
              <input list="inv-ubicaciones" value={destino} onChange={e => setDestino(e.target.value)} className={input} placeholder="Ej: Coche de paro — Hemodiálisis" />
            </div>
          )}
        </>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={label}>{tipo === 'ajuste' ? 'Cantidad real contada' : 'Cantidad'}{producto?.unidad ? ` (${producto.unidad})` : ''}</label>
          <input type="number" inputMode="numeric" min={0} value={cantidad} onChange={e => setCantidad(e.target.value)} className={input} />
          {tipo === 'ajuste' && lote && <p className="text-xs text-gray-500 mt-1">En sistema: {lote.cantidad}</p>}
        </div>
        <div>
          <label className={label}>Motivo</label>
          <select value={motivo} onChange={e => setMotivo(e.target.value)} className={input}>
            {MOTIVOS[tipo].map(m => <option key={m}>{m}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className={label}>Observación / documento (opcional)</label>
        <input value={obs} onChange={e => setObs(e.target.value)} className={input} placeholder="Ej: Factura 001-123, HC 4567" />
      </div>

      <datalist id="inv-ubicaciones">
        {ubicaciones.map(u => <option key={u} value={u} />)}
      </datalist>

      {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
    </Modal>
  );
}

// ─── Modal de producto ────────────────────────────────────────────────────────

function ProductoModal({ inicial, onClose, onSaved }: { inicial: Producto | null; onClose: () => void; onSaved: (p: Producto) => void }) {
  const [p, setP] = useState<Producto>(inicial ?? {
    id: `${Date.now()}`, nombre: '', presentacion: '', concentracion: '', unidad: 'unidades',
    stockMinimo: 0, activo: true, creadoEn: new Date().toISOString(),
  });
  const [error, setError] = useState('');
  const set = <K extends keyof Producto>(k: K, v: Producto[K]) => setP(prev => ({ ...prev, [k]: v }));

  const guardar = async () => {
    if (!p.nombre.trim()) return setError('El nombre es obligatorio.');
    const limpio = { ...p, nombre: p.nombre.trim(), presentacion: p.presentacion.trim(), concentracion: p.concentracion.trim(), unidad: p.unidad.trim() || 'unidades', stockMinimo: Math.max(0, Math.floor(Number(p.stockMinimo) || 0)) };
    try { await invSaveProducto(limpio); onSaved(limpio); }
    catch { setError('No se pudo guardar.'); }
  };

  return (
    <Modal titulo={inicial ? 'Editar producto' : 'Nuevo producto'} onClose={onClose}
      footer={<><button onClick={onClose} className={btnGhost}>Cancelar</button><button onClick={guardar} className={btnPrimary}>Guardar</button></>}>
      <div>
        <label className={label}>Nombre genérico</label>
        <input value={p.nombre} onChange={e => set('nombre', e.target.value)} className={input} placeholder="Ej: Epinefrina" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={label}>Concentración</label>
          <input value={p.concentracion} onChange={e => set('concentracion', e.target.value)} className={input} placeholder="Ej: 1 mg/mL" />
        </div>
        <div>
          <label className={label}>Presentación</label>
          <input value={p.presentacion} onChange={e => set('presentacion', e.target.value)} className={input} placeholder="Ej: Ampolla" />
        </div>
        <div>
          <label className={label}>Unidad de conteo</label>
          <input value={p.unidad} onChange={e => set('unidad', e.target.value)} className={input} placeholder="Ej: ampollas" />
        </div>
        <div>
          <label className={label}>Stock mínimo total</label>
          <input type="number" min={0} value={p.stockMinimo} onChange={e => set('stockMinimo', Number(e.target.value))} className={input} />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={p.activo} onChange={e => set('activo', e.target.checked)} className="accent-teal-700" />
        Activo (aparece al registrar movimientos)
      </label>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </Modal>
  );
}

// ─── Modal de coche de paro ───────────────────────────────────────────────────

function CocheModal({ inicial, productos, existentes, onClose, onSaved }: {
  inicial: CocheParo | null; productos: Producto[]; existentes: CocheParo[]; onClose: () => void; onSaved: (c: CocheParo) => void;
}) {
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [area, setArea] = useState(inicial?.area ?? '');
  const [items, setItems] = useState<CocheItem[]>(inicial?.items ?? []);
  const [nuevoProd, setNuevoProd] = useState('');
  const [error, setError] = useState('');

  const agregar = () => {
    if (!nuevoProd || items.some(i => i.productoId === nuevoProd)) return;
    setItems([...items, { productoId: nuevoProd, cantidadRequerida: 1 }]);
    setNuevoProd('');
  };

  const guardar = async () => {
    const n = nombre.trim();
    if (!n) return setError('El nombre es obligatorio.');
    if (existentes.some(c => c.id !== inicial?.id && c.nombre.toLowerCase() === n.toLowerCase())) return setError('Ya existe un coche con ese nombre.');
    const c: CocheParo = {
      id: inicial?.id ?? `${Date.now()}`, nombre: n, area: area.trim(),
      items: items.map(i => ({ ...i, cantidadRequerida: Math.max(0, Math.floor(i.cantidadRequerida || 0)) })),
      ultimaRevision: inicial?.ultimaRevision, creadoEn: inicial?.creadoEn ?? new Date().toISOString(),
    };
    try { await invSaveCoche(c); onSaved(c); }
    catch { setError('No se pudo guardar.'); }
  };

  return (
    <Modal titulo={inicial ? 'Editar coche de paro' : 'Nuevo coche de paro'} onClose={onClose}
      footer={<><button onClick={onClose} className={btnGhost}>Cancelar</button><button onClick={guardar} className={btnPrimary}>Guardar</button></>}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={label}>Nombre (identifica su stock)</label>
          <input value={nombre} onChange={e => setNombre(e.target.value)} disabled={!!inicial} className={input} placeholder="Ej: Coche de paro 1" />
          {inicial && <p className="text-xs text-gray-400 mt-1">El nombre no se puede cambiar.</p>}
        </div>
        <div>
          <label className={label}>Área / servicio</label>
          <input value={area} onChange={e => setArea(e.target.value)} className={input} placeholder="Ej: Hemodiálisis" />
        </div>
      </div>
      <div>
        <label className={label}>Contenido estándar (lo que debe tener)</label>
        <div className="border border-gray-200 rounded-lg divide-y divide-gray-100">
          {items.length === 0 && <p className="text-xs text-gray-400 px-3 py-3 text-center">Aún no hay ítems.</p>}
          {items.map((it, i) => (
            <div key={it.productoId} className="flex items-center gap-2 px-3 py-2">
              <span className="text-sm flex-1 min-w-0 truncate">{nombreProducto(productos.find(p => p.id === it.productoId))}</span>
              <input type="number" min={0} value={it.cantidadRequerida}
                onChange={e => setItems(items.map((x, j) => j === i ? { ...x, cantidadRequerida: Number(e.target.value) } : x))}
                className="w-20 border border-gray-200 rounded px-2 py-1 text-sm" />
              <button onClick={() => setItems(items.filter((_, j) => j !== i))} className="text-red-500 text-sm">✕</button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 mt-2">
          <select value={nuevoProd} onChange={e => setNuevoProd(e.target.value)} className={input}>
            <option value="">— Agregar producto —</option>
            {productos.filter(p => p.activo && !items.some(i => i.productoId === p.id)).map(p => <option key={p.id} value={p.id}>{nombreProducto(p)}</option>)}
          </select>
          <button onClick={agregar} className={btnPrimary}>+</button>
        </div>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </Modal>
  );
}

// ─── Módulo principal ─────────────────────────────────────────────────────────

export default function InventarioModule({ currentUser, ubicaciones, onHome, onLogout, etiquetaInicial, onEtiquetaCerrada }: {
  currentUser: Usuario;
  ubicaciones: string[];
  etiquetaInicial?: string | null;
  onEtiquetaCerrada?: () => void;
  onHome?: () => void;
  onLogout: () => void;
}) {
  const puedeAdministrar = currentUser.rol === 'admin' || currentUser.rol === 'validador';
  const [tab, setTab] = useState<Tab>('alertas');
  const [productos, setProductos] = useState<Producto[]>([]);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [movs, setMovs] = useState<Movimiento[]>([]);
  const [coches, setCoches] = useState<CocheParo[]>([]);
  const [loading, setLoading] = useState(true);
  const [mov, setMov] = useState<{ tipo: TipoMovimiento; inicial?: { productoId?: string; loteId?: string; ubicacion?: string } } | null>(null);
  const [prodModal, setProdModal] = useState<Producto | null | 'nuevo'>(null);
  const [cocheModal, setCocheModal] = useState<CocheParo | null | 'nuevo'>(null);
  const [busca, setBusca] = useState('');
  const [filtroUbic, setFiltroUbic] = useState('');
  const [filtroMovProd, setFiltroMovProd] = useState('');
  const [etiqueta, setEtiqueta] = useState<string | null>(etiquetaInicial ?? null);
  const cerrarEtiqueta = () => { setEtiqueta(null); onEtiquetaCerrada?.(); };

  const recargar = async () => {
    try {
      const [p, l, m, c] = await Promise.all([invLoadProductos(), invLoadLotes(), invLoadMovimientos(), invLoadCoches()]);
      setProductos(p); setLotes(l); setMovs(m); setCoches(c);
    } catch {
      alert('Error al cargar el inventario. Verifica tu conexión.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { recargar(); }, []);

  const prodById = useMemo(() => new Map(productos.map(p => [p.id, p])), [productos]);
  const conStock = useMemo(() => lotes.filter(l => l.cantidad > 0), [lotes]);
  const todasUbic = useMemo(() => [...new Set([
    ...ubicaciones, ...coches.map(c => c.nombre), ...lotes.map(l => l.ubicacion),
  ])].filter(Boolean).sort(), [ubicaciones, coches, lotes]);

  const totalPorProducto = useMemo(() => {
    const m = new Map<string, number>();
    conStock.forEach(l => m.set(l.productoId, (m.get(l.productoId) ?? 0) + l.cantidad));
    return m;
  }, [conStock]);

  const porVencer = useMemo(() => conStock
    .filter(l => diasParaVencer(l.vencimiento) <= 90)
    .sort((a, b) => a.vencimiento.localeCompare(b.vencimiento)), [conStock]);
  const conteo = {
    vencido: porVencer.filter(l => semaforo(l.vencimiento) === 'vencido').length,
    rojo: porVencer.filter(l => semaforo(l.vencimiento) === 'rojo').length,
    ambar: porVencer.filter(l => semaforo(l.vencimiento) === 'ambar').length,
    amarillo: porVencer.filter(l => semaforo(l.vencimiento) === 'amarillo').length,
  };
  const bajoMinimo = productos.filter(p => p.activo && p.stockMinimo > 0 && (totalPorProducto.get(p.id) ?? 0) < p.stockMinimo);

  const estadoCoche = (c: CocheParo) => {
    const lotesCoche = conStock.filter(l => l.ubicacion === c.nombre);
    const items = c.items.map(it => {
      const ls = lotesCoche.filter(l => l.productoId === it.productoId && diasParaVencer(l.vencimiento) >= 0);
      const disponible = ls.reduce((s, l) => s + l.cantidad, 0);
      const proxVenc = ls.map(l => l.vencimiento).sort()[0];
      return { ...it, disponible, proxVenc };
    });
    const vencidos = lotesCoche.filter(l => diasParaVencer(l.vencimiento) < 0);
    const faltantes = items.filter(i => i.disponible < i.cantidadRequerida);
    const proximos = items.filter(i => i.proxVenc && diasParaVencer(i.proxVenc) <= 30);
    return { items, vencidos, faltantes, proximos, ok: faltantes.length === 0 && vencidos.length === 0 };
  };
  const cochesConProblema = coches.filter(c => !estadoCoche(c).ok).length;

  const registrarRevision = async (c: CocheParo) => {
    const est = estadoCoche(c);
    const obs = prompt(
      `Revisión de "${c.nombre}"\n${est.ok ? '✅ Completo y sin vencidos.' : `⚠️ ${est.faltantes.length} faltante(s), ${est.vencidos.length} lote(s) vencido(s).`}\n\nObservación (opcional):`, '');
    if (obs === null) return;
    const actualizado: CocheParo = {
      ...c, ultimaRevision: { fecha: new Date().toISOString(), usuario: currentUser.nombre, observacion: obs.trim(), conforme: est.ok },
    };
    try { await invSaveCoche(actualizado); setCoches(prev => prev.map(x => x.id === c.id ? actualizado : x)); }
    catch { alert('No se pudo guardar la revisión.'); }
  };

  const exportarMovimientos = () => {
    const rows = movsFiltrados.map(m => [
      new Date(m.fecha).toLocaleString('es-EC'), m.tipo, m.productoNombre, m.lote, fmtFecha(m.vencimiento),
      m.ubicacion, m.ubicacionDestino ?? '', m.cantidad, m.saldo, m.motivo, m.usuario,
    ]);
    const head = ['Fecha', 'Tipo', 'Producto', 'Lote', 'Vence', 'Ubicación', 'Destino', 'Cantidad', 'Saldo lote', 'Motivo', 'Usuario'];
    const csv = [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `kardex_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const movsFiltrados = filtroMovProd ? movs.filter(m => m.productoId === filtroMovProd) : movs;

  const q = busca.trim().toLowerCase();
  const productosStock = productos
    .filter(p => !q || nombreProducto(p).toLowerCase().includes(q) || conStock.some(l => l.productoId === p.id && l.lote.toLowerCase().includes(q)))
    .map(p => ({ p, ls: conStock.filter(l => l.productoId === p.id && (!filtroUbic || l.ubicacion === filtroUbic)).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento)) }))
    .filter(x => x.ls.length > 0 || (!filtroUbic && x.p.activo));

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'alertas', label: '🚨 Alertas', badge: conteo.vencido + conteo.rojo + bajoMinimo.length },
    { id: 'stock', label: '📦 Stock' },
    { id: 'coches', label: '🚑 Coches de paro', badge: cochesConProblema },
    { id: 'etiquetas', label: '🏷️ Etiquetas QR' },
    { id: 'movimientos', label: '📋 Kardex' },
    { id: 'productos', label: '🧾 Productos' },
  ];

  const tarjeta = (n: number, t: string, cls: string, icono = '') => (
    <div className={`relative overflow-hidden rounded-2xl p-4 text-white shadow-lg bg-gradient-to-br ${cls} hover:-translate-y-0.5 transition-transform`}>
      <div className="absolute -right-2 -bottom-3 text-6xl opacity-20 select-none">{icono}</div>
      <div className="text-3xl font-black leading-none">{n}</div>
      <div className="text-xs font-semibold mt-1 opacity-95">{t}</div>
    </div>
  );
  const totalUnidades = conStock.reduce((s, l) => s + l.cantidad, 0);

  return (
    <div className="min-h-screen bg-slate-50">
      <ModuleNav titulo="Inventario y Vencimientos" currentUser={currentUser} onHome={onHome} onLogout={onLogout} />

      {/* Hero */}
      <header className="relative overflow-hidden bg-gradient-to-br from-teal-700 via-emerald-600 to-cyan-600 text-white no-print">
        <div className="absolute -top-16 -right-10 w-64 h-64 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-20 left-10 w-72 h-72 rounded-full bg-cyan-300/20 blur-3xl" />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-emerald-100 font-semibold">Farmacia · Bodega · Coches de paro</p>
              <h1 className="text-2xl sm:text-3xl font-black mt-1">📦 Inventario inteligente</h1>
            </div>
            <div className="flex gap-3 text-center">
              {[
                { n: productos.filter(p => p.activo).length, t: 'productos' },
                { n: conStock.length, t: 'lotes' },
                { n: totalUnidades, t: 'unidades' },
              ].map(k => (
                <div key={k.t} className="bg-white/15 backdrop-blur rounded-2xl px-4 py-2 min-w-[78px]">
                  <div className="text-xl font-black leading-none">{k.n}</div>
                  <div className="text-[11px] text-emerald-50">{k.t}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 sm:flex gap-2">
            <button onClick={() => setMov({ tipo: 'entrada' })} className="bg-white text-emerald-700 hover:bg-emerald-50 font-bold px-4 py-2.5 rounded-xl text-sm shadow-md transition-all hover:-translate-y-0.5">➕ Entrada</button>
            <button onClick={() => setMov({ tipo: 'salida' })} className="bg-white text-rose-600 hover:bg-rose-50 font-bold px-4 py-2.5 rounded-xl text-sm shadow-md transition-all hover:-translate-y-0.5">➖ Salida</button>
            <button onClick={() => setMov({ tipo: 'transferencia' })} className="bg-white/15 hover:bg-white/25 border border-white/30 font-bold px-4 py-2.5 rounded-xl text-sm transition-all">↔️ Transferir</button>
            {puedeAdministrar && <button onClick={() => setMov({ tipo: 'ajuste' })} className="bg-white/15 hover:bg-white/25 border border-white/30 font-bold px-4 py-2.5 rounded-xl text-sm transition-all">⚖️ Ajuste</button>}
          </div>
        </div>
      </header>

      {/* Pestañas tipo píldora */}
      <div className="sticky top-0 z-10 bg-slate-50/85 backdrop-blur border-b border-slate-200 no-print">
        <div className="overflow-x-auto scrollbar-none">
          <div className="flex gap-2 max-w-6xl mx-auto px-4 sm:px-6 py-3 min-w-max">
            {tabs.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`px-4 py-2 text-sm font-semibold rounded-full whitespace-nowrap transition-all ${tab === t.id ? 'bg-slate-900 text-white shadow-md' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'}`}>
                {t.label}
                {!!t.badge && <span className="ml-1.5 bg-rose-500 text-white text-xs rounded-full px-1.5 py-0.5">{t.badge}</span>}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main key={tab} className="max-w-6xl mx-auto px-4 sm:px-6 py-6 fade-up">
        {loading ? (
          <div className="text-center py-16 text-gray-400">Cargando inventario…</div>
        ) : (<>

        {/* ─── Alertas ─── */}
        {tab === 'alertas' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {tarjeta(conteo.vencido, 'Lotes vencidos', 'from-slate-700 to-slate-900', '⛔')}
              {tarjeta(conteo.rojo, 'Vencen ≤ 30 días', 'from-rose-500 to-red-600', '🔥')}
              {tarjeta(conteo.ambar, 'Vencen 31–60 días', 'from-orange-400 to-amber-600', '⏳')}
              {tarjeta(conteo.amarillo, 'Vencen 61–90 días', 'from-yellow-400 to-amber-500', '📅')}
              {tarjeta(bajoMinimo.length, 'Bajo stock mínimo', 'from-violet-500 to-fuchsia-600', '📉')}
            </div>

            <section className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-100 overflow-x-auto">
              <h2 className="px-4 pt-4 pb-2 font-bold text-teal-900">Próximos a vencer (90 días)</h2>
              {porVencer.length === 0 ? <p className="px-4 pb-4 text-sm text-gray-400">✅ Nada vence en los próximos 90 días.</p> : (
                <table className="w-full text-sm min-w-[640px]">
                  <thead className="bg-teal-50 text-teal-900 text-xs uppercase"><tr>
                    <th className="px-4 py-2 text-left">Producto</th><th className="px-4 py-2 text-left">Lote</th>
                    <th className="px-4 py-2 text-left">Ubicación</th><th className="px-4 py-2 text-right">Cant.</th>
                    <th className="px-4 py-2 text-left">Vence</th><th className="px-4 py-2"></th>
                  </tr></thead>
                  <tbody className="divide-y divide-gray-100">
                    {porVencer.map(l => (
                      <tr key={l.id}>
                        <td className="px-4 py-2">{nombreProducto(prodById.get(l.productoId))}</td>
                        <td className="px-4 py-2 font-mono">{l.lote}</td>
                        <td className="px-4 py-2 text-gray-600">{l.ubicacion}</td>
                        <td className="px-4 py-2 text-right font-semibold">{l.cantidad}</td>
                        <td className="px-4 py-2 whitespace-nowrap">{fmtFecha(l.vencimiento)} <Badge venc={l.vencimiento} /></td>
                        <td className="px-4 py-2 text-right">
                          {diasParaVencer(l.vencimiento) < 0 && (
                            <button onClick={() => setMov({ tipo: 'salida', inicial: { productoId: l.productoId, loteId: l.id, ubicacion: l.ubicacion } })}
                              className="text-xs text-red-600 font-semibold hover:underline">Dar de baja</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {bajoMinimo.length > 0 && (
              <section className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-100 p-4">
                <h2 className="font-bold text-teal-900 mb-2">Bajo stock mínimo</h2>
                <ul className="text-sm divide-y divide-gray-100">
                  {bajoMinimo.map(p => (
                    <li key={p.id} className="py-2 flex justify-between gap-2">
                      <span>{nombreProducto(p)}</span>
                      <span className="text-purple-700 font-semibold whitespace-nowrap">{totalPorProducto.get(p.id) ?? 0} / mín. {p.stockMinimo}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {/* ─── Stock ─── */}
        {tab === 'stock' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔍 Buscar producto o lote…" className={input} />
              <select value={filtroUbic} onChange={e => setFiltroUbic(e.target.value)} className={`${input} sm:w-64`}>
                <option value="">📍 Todas las ubicaciones</option>
                {todasUbic.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            {productosStock.length === 0 && <p className="text-sm text-gray-400 text-center py-10">Sin resultados.</p>}
            {productosStock.map(({ p, ls }) => {
              const total = ls.reduce((s, l) => s + l.cantidad, 0);
              const bajo = !filtroUbic && p.stockMinimo > 0 && total < p.stockMinimo;
              return (
                <div key={p.id} className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-100 overflow-hidden">
                  <div className="px-4 py-3 flex items-center gap-2 border-b border-gray-100">
                    <div className="flex-1 min-w-0">
                      <button onClick={() => setEtiqueta(p.id)} className="font-bold text-slate-800 hover:text-teal-700 text-left">{nombreProducto(p)} <span className="text-xs text-teal-600">🏷️</span></button>
                      {!p.activo && <span className="text-xs text-gray-400">Inactivo</span>}
                    </div>
                    <div className={`text-right ${bajo ? 'text-purple-700' : 'text-teal-800'}`}>
                      <div className="text-lg font-bold leading-none">{total}</div>
                      <div className="text-xs">{p.unidad}{bajo ? ` · mín. ${p.stockMinimo}` : ''}</div>
                    </div>
                  </div>
                  {p.stockMinimo > 0 && !filtroUbic && (
                    <div className="h-1.5 bg-slate-100"><div className={`h-full ${bajo ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500' : 'bg-gradient-to-r from-emerald-400 to-teal-500'}`} style={{ width: `${Math.min(100, Math.round(total / (p.stockMinimo * 2) * 100))}%` }} /></div>
                  )}
                  {ls.length === 0 ? <p className="px-4 py-2 text-xs text-gray-400">Sin stock.</p> : (
                    <div className="divide-y divide-gray-50">
                      {ls.map(l => (
                        <div key={l.id} className="px-4 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                          <span className="font-mono font-semibold">{l.lote}</span>
                          <span className="text-gray-500 text-xs">📍 {l.ubicacion}</span>
                          <span className="text-xs text-gray-600">vence {fmtFecha(l.vencimiento)}</span>
                          <Badge venc={l.vencimiento} />
                          <span className="ml-auto font-semibold">{l.cantidad}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ─── Coches de paro ─── */}
        {tab === 'coches' && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs text-gray-500 max-w-xl">
                Cada coche funciona como una ubicación. Para reponerlo usa <b>↔️ Transferir</b> desde la bodega hacia el coche; lo que se usa en una emergencia se registra con <b>➖ Salida</b>.
              </p>
              {puedeAdministrar && <button onClick={() => setCocheModal('nuevo')} className={`${btnPrimary} shrink-0`}>➕ Nuevo coche</button>}
            </div>
            {coches.length === 0 && <p className="text-sm text-gray-400 text-center py-10 bg-white rounded-xl">Aún no hay coches de paro registrados.</p>}
            {coches.map(c => {
              const est = estadoCoche(c);
              return (
                <div key={c.id} className={`bg-white rounded-2xl shadow-sm ring-1 ring-slate-100 overflow-hidden border-l-4 ${est.ok ? 'border-green-500' : 'border-red-500'}`}>
                  <div className="px-4 py-3 flex flex-wrap items-center gap-2 border-b border-gray-100">
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-teal-900">🚑 {c.nombre}</div>
                      <div className="text-xs text-gray-500">
                        {c.area && <>{c.area} · </>}
                        {c.ultimaRevision
                          ? <>Última revisión: {new Date(c.ultimaRevision.fecha).toLocaleDateString('es-EC')} por {c.ultimaRevision.usuario} {c.ultimaRevision.conforme ? '✅' : '⚠️'}{c.ultimaRevision.observacion && ` — ${c.ultimaRevision.observacion}`}</>
                          : 'Sin revisiones registradas'}
                      </div>
                    </div>
                    <span className={`text-xs font-semibold px-2 py-1 rounded-full ${est.ok ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                      {est.ok ? 'Completo' : `${est.faltantes.length} faltante(s) · ${est.vencidos.length} vencido(s)`}
                    </span>
                    <button onClick={() => registrarRevision(c)} className="text-xs bg-teal-50 text-teal-700 font-semibold px-3 py-1.5 rounded-lg hover:bg-teal-100">✔️ Registrar revisión</button>
                    {puedeAdministrar && <>
                      <button onClick={() => setCocheModal(c)} className="text-xs text-teal-600 font-semibold">Editar</button>
                      <button onClick={async () => {
                        if (!confirm(`¿Eliminar "${c.nombre}"? Su stock seguirá registrado en esa ubicación.`)) return;
                        try { await invDeleteCoche(c.id); setCoches(prev => prev.filter(x => x.id !== c.id)); } catch { alert('No se pudo eliminar.'); }
                      }} className="text-xs text-red-500 font-semibold">Eliminar</button>
                    </>}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[520px]">
                      <thead className="text-xs text-gray-500 uppercase bg-gray-50"><tr>
                        <th className="px-4 py-2 text-left">Producto</th><th className="px-4 py-2 text-right">Requerido</th>
                        <th className="px-4 py-2 text-right">Vigente</th><th className="px-4 py-2 text-left">Próx. venc.</th>
                      </tr></thead>
                      <tbody className="divide-y divide-gray-50">
                        {est.items.map(it => (
                          <tr key={it.productoId} className={it.disponible < it.cantidadRequerida ? 'bg-red-50' : ''}>
                            <td className="px-4 py-1.5">{nombreProducto(prodById.get(it.productoId))}</td>
                            <td className="px-4 py-1.5 text-right">{it.cantidadRequerida}</td>
                            <td className={`px-4 py-1.5 text-right font-semibold ${it.disponible < it.cantidadRequerida ? 'text-red-700' : 'text-green-700'}`}>{it.disponible}</td>
                            <td className="px-4 py-1.5 whitespace-nowrap">{it.proxVenc ? <>{fmtFecha(it.proxVenc)} <Badge venc={it.proxVenc} /></> : '—'}</td>
                          </tr>
                        ))}
                        {est.vencidos.map(l => (
                          <tr key={l.id} className="bg-gray-100">
                            <td className="px-4 py-1.5 text-gray-700" colSpan={2}>⛔ {nombreProducto(prodById.get(l.productoId))} — lote {l.lote} VENCIDO ({l.cantidad})</td>
                            <td className="px-4 py-1.5 text-right" colSpan={2}>
                              <button onClick={() => setMov({ tipo: 'salida', inicial: { productoId: l.productoId, loteId: l.id, ubicacion: l.ubicacion } })} className="text-xs text-red-600 font-semibold hover:underline">Dar de baja</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {est.items.length === 0 && <p className="px-4 py-3 text-xs text-gray-400">Define el contenido estándar con “Editar”.</p>}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'etiquetas' && <EtiquetasQRTab productos={productos} onVer={setEtiqueta} />}

        {/* ─── Kardex ─── */}
        {tab === 'movimientos' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <select value={filtroMovProd} onChange={e => setFiltroMovProd(e.target.value)} className={input}>
                <option value="">Todos los productos</option>
                {productos.map(p => <option key={p.id} value={p.id}>{nombreProducto(p)}</option>)}
              </select>
              <button onClick={exportarMovimientos} className={`${btnGhost} whitespace-nowrap bg-white`}>⬇️ Exportar CSV</button>
            </div>
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-100 overflow-x-auto">
              <table className="w-full text-sm min-w-[820px]">
                <thead className="bg-teal-50 text-teal-900 text-xs uppercase"><tr>
                  <th className="px-3 py-2 text-left">Fecha</th><th className="px-3 py-2 text-left">Tipo</th>
                  <th className="px-3 py-2 text-left">Producto</th><th className="px-3 py-2 text-left">Lote</th>
                  <th className="px-3 py-2 text-left">Ubicación</th><th className="px-3 py-2 text-right">Cant.</th>
                  <th className="px-3 py-2 text-right">Saldo</th><th className="px-3 py-2 text-left">Motivo</th><th className="px-3 py-2 text-left">Usuario</th>
                </tr></thead>
                <tbody className="divide-y divide-gray-100">
                  {movsFiltrados.map(m => (
                    <tr key={m.id}>
                      <td className="px-3 py-2 whitespace-nowrap text-xs">{new Date(m.fecha).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' })}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{{ entrada: '➕ Entrada', salida: '➖ Salida', transferencia: '↔️ Transf.', ajuste: '⚖️ Ajuste' }[m.tipo]}</td>
                      <td className="px-3 py-2">{m.productoNombre}</td>
                      <td className="px-3 py-2 font-mono text-xs">{m.lote}</td>
                      <td className="px-3 py-2 text-xs">{m.ubicacion}{m.ubicacionDestino && <> → {m.ubicacionDestino}</>}</td>
                      <td className={`px-3 py-2 text-right font-semibold ${m.tipo === 'entrada' || (m.tipo === 'ajuste' && m.cantidad > 0) ? 'text-green-700' : 'text-red-700'}`}>
                        {m.tipo === 'entrada' ? '+' : m.tipo === 'ajuste' ? (m.cantidad > 0 ? '+' : '') : '−'}{m.tipo === 'ajuste' ? m.cantidad : Math.abs(m.cantidad)}
                      </td>
                      <td className="px-3 py-2 text-right">{m.saldo}</td>
                      <td className="px-3 py-2 text-xs text-gray-600">{m.motivo}</td>
                      <td className="px-3 py-2 text-xs text-gray-600">{m.usuario}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {movsFiltrados.length === 0 && <p className="text-sm text-gray-400 text-center py-8">Sin movimientos.</p>}
            </div>
            <p className="text-xs text-gray-400">Se muestran los últimos 500 movimientos.</p>
          </div>
        )}

        {/* ─── Productos ─── */}
        {tab === 'productos' && (
          <div className="space-y-4">
            {puedeAdministrar && <div className="flex justify-end"><button onClick={() => setProdModal('nuevo')} className={btnPrimary}>➕ Nuevo producto</button></div>}
            <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-100 overflow-x-auto">
              <table className="w-full text-sm min-w-[600px]">
                <thead className="bg-teal-50 text-teal-900 text-xs uppercase"><tr>
                  <th className="px-4 py-2 text-left">Producto</th><th className="px-4 py-2 text-left">Unidad</th>
                  <th className="px-4 py-2 text-right">Stock</th><th className="px-4 py-2 text-right">Mínimo</th><th className="px-4 py-2"></th>
                </tr></thead>
                <tbody className="divide-y divide-gray-100">
                  {productos.map(p => (
                    <tr key={p.id} className={p.activo ? '' : 'text-gray-400'}>
                      <td className="px-4 py-2">{nombreProducto(p)}{!p.activo && ' (inactivo)'}</td>
                      <td className="px-4 py-2">{p.unidad}</td>
                      <td className="px-4 py-2 text-right font-semibold">{totalPorProducto.get(p.id) ?? 0}</td>
                      <td className="px-4 py-2 text-right">{p.stockMinimo || '—'}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        {puedeAdministrar && <>
                          <button onClick={() => setProdModal(p)} className="text-xs text-teal-600 font-semibold mr-3">Editar</button>
                          <button onClick={async () => {
                            if (lotes.some(l => l.productoId === p.id) || movs.some(m => m.productoId === p.id)) {
                              alert('Este producto tiene lotes o movimientos. Márcalo como inactivo en lugar de eliminarlo.'); return;
                            }
                            if (!confirm(`¿Eliminar "${p.nombre}"?`)) return;
                            try { await invDeleteProducto(p.id); setProductos(prev => prev.filter(x => x.id !== p.id)); } catch { alert('No se pudo eliminar.'); }
                          }} className="text-xs text-red-500 font-semibold">Eliminar</button>
                        </>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {productos.length === 0 && <p className="text-sm text-gray-400 text-center py-8">Aún no hay productos. {puedeAdministrar ? 'Crea el primero con “Nuevo producto”.' : 'Pide al administrador que los registre.'}</p>}
            </div>
          </div>
        )}
        </>)}
      </main>

      {etiqueta && !mov && (
        <EtiquetaVirtual
          producto={productos.find(p => p.id === etiqueta)}
          lotes={lotes}
          onClose={cerrarEtiqueta}
          onSalida={l => setMov({ tipo: 'salida', inicial: { productoId: l.productoId, loteId: l.id, ubicacion: l.ubicacion } })}
          onEntrada={() => setMov({ tipo: 'entrada', inicial: { productoId: etiqueta } })}
        />
      )}
      {mov && (
        <MovimientoModal
          tipo={mov.tipo} inicial={mov.inicial} productos={productos} lotes={lotes} ubicaciones={todasUbic}
          usuario={currentUser.nombre} onClose={() => setMov(null)}
          onDone={() => { setMov(null); recargar(); }}
        />
      )}
      {prodModal && (
        <ProductoModal inicial={prodModal === 'nuevo' ? null : prodModal} onClose={() => setProdModal(null)}
          onSaved={p => { setProductos(prev => [...prev.filter(x => x.id !== p.id), p].sort((a, b) => a.nombre.localeCompare(b.nombre))); setProdModal(null); }} />
      )}
      {cocheModal && (
        <CocheModal inicial={cocheModal === 'nuevo' ? null : cocheModal} productos={productos} existentes={coches} onClose={() => setCocheModal(null)}
          onSaved={c => { setCoches(prev => [...prev.filter(x => x.id !== c.id), c].sort((a, b) => a.nombre.localeCompare(b.nombre))); setCocheModal(null); }} />
      )}
    </div>
  );
}
