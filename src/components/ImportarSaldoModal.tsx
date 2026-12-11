import { useMemo, useState } from 'react';
import { Producto, Lote, fmtFecha } from '../utils/inventario';
import { leerExcelSaldo, planificarCarga, aplicarCarga, FilaSaldo, LineaPlan } from '../utils/importarSaldo';

const input = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400';

function resumenAccion(l: LineaPlan): { txt: string; cls: string } {
  if (l.omitido) return { txt: `Omitido · ${l.omitido}`, cls: 'text-slate-400' };
  const a = l.acciones;
  if (a.length === 1 && a[0].tipo === 'igual') return { txt: 'Sin cambios', cls: 'text-slate-500' };
  const partes = a.map(x =>
    x.tipo === 'sumar' ? `+${x.cantidad} → lote ${x.lote}${x.vencimiento ? ` (${fmtFecha(x.vencimiento)})` : ''}`
    : x.tipo === 'restar' ? `−${x.lotes.reduce((s, r) => s + r.cantidad, 0)} (FEFO: ${x.lotes.map(r => r.lote.lote).join(', ')})`
    : x.tipo === 'fijar' ? `lote ${x.lote.lote}: ${x.lote.cantidad} → ${x.nueva}${x.nueva === 0 ? ' (se inactiva)' : ''}`
    : '');
  return { txt: partes.join(' · '), cls: 'text-slate-700' };
}

export default function ImportarSaldoModal({ productos, lotes, ubicaciones, usuario, onClose, onDone }: {
  productos: Producto[];
  lotes: Lote[];
  ubicaciones: string[];
  usuario: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [filas, setFilas] = useState<FilaSaldo[] | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [archivo, setArchivo] = useState('');
  const [ubicacion, setUbicacion] = useState(ubicaciones.find(u => /bodega/i.test(u)) ?? 'Bodega');
  const [excluirNoAplica, setExcluirNoAplica] = useState(true);
  const [error, setError] = useState('');
  const [progreso, setProgreso] = useState<{ hecho: number; total: number } | null>(null);
  const [resultado, setResultado] = useState<{ ok: number; errores: string[] } | null>(null);
  const [filtro, setFiltro] = useState<'cambios' | 'todos'>('cambios');

  const plan = useMemo(() => filas ? planificarCarga(filas, productos, lotes, ubicacion.trim(), excluirNoAplica) : [], [filas, productos, lotes, ubicacion, excluirNoAplica]);
  const stats = useMemo(() => ({
    nuevos: plan.filter(l => l.nuevo && !l.omitido).length,
    cambian: plan.filter(l => !l.omitido && !(l.acciones.length === 1 && l.acciones[0].tipo === 'igual')).length,
    omitidos: plan.filter(l => l.omitido).length,
    agotados: plan.filter(l => !l.omitido && l.fila.saldo === 0).length,
  }), [plan]);
  const visibles = filtro === 'todos' ? plan : plan.filter(l => !l.omitido && !(l.acciones.length === 1 && l.acciones[0].tipo === 'igual'));

  const leer = async (f: File) => {
    setError(''); setResultado(null);
    try {
      const r = await leerExcelSaldo(f);
      setFilas(r.filas); setAvisos(r.avisos); setArchivo(f.name);
      if (r.filas.length === 0) setError('El archivo no tiene filas con código.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    }
  };

  const aplicar = async () => {
    if (!ubicacion.trim()) return setError('Indique la ubicación del saldo.');
    if (!confirm(`Se aplicarán ${stats.cambian} cambios de saldo en "${ubicacion}". Cada cambio queda registrado en el Kardex. ¿Continuar?`)) return;
    setProgreso({ hecho: 0, total: plan.filter(l => !l.omitido).length });
    const r = await aplicarCarga(plan, ubicacion.trim(), usuario, (hecho, total) => setProgreso({ hecho, total }));
    setResultado(r); setProgreso(null);
  };

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-bold text-slate-800">Cargar / actualizar saldo desde Excel</h2>
            <p className="text-xs text-slate-500">Se identifica cada ítem por su <b>código del sistema</b>. La carga crea los ítems nuevos y concilia el saldo; todo queda en el Kardex.</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl">✕</button>
        </div>

        <div className="px-6 py-4 space-y-4 overflow-y-auto flex-1">
          {resultado ? (
            <div className="text-center py-8">
              <div className="text-4xl mb-2">{resultado.errores.length ? '⚠️' : '✅'}</div>
              <p className="font-semibold text-slate-800">{resultado.ok} ítems actualizados</p>
              {resultado.errores.length > 0 && (
                <div className="mt-4 text-left text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 max-h-48 overflow-y-auto">
                  <b>{resultado.errores.length} con error:</b>
                  <ul className="list-disc ml-5 mt-1">{resultado.errores.map(e => <li key={e}>{e}</li>)}</ul>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid sm:grid-cols-3 gap-3">
                <label className="sm:col-span-1 flex flex-col justify-center items-center gap-1 border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-xl px-4 py-5 cursor-pointer text-center">
                  <span className="text-sm font-semibold text-teal-700">{archivo || 'Elegir archivo .xlsx'}</span>
                  <span className="text-[11px] text-slate-500">Columnas: ITEM, nombre, saldo · opcional LOTE y CADUCIDAD</span>
                  <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => e.target.files?.[0] && leer(e.target.files[0])} />
                </label>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Ubicación del saldo</label>
                  <input list="imp-ubic" value={ubicacion} onChange={e => setUbicacion(e.target.value)} className={input} />
                  <datalist id="imp-ubic">{ubicaciones.map(u => <option key={u} value={u} />)}</datalist>
                  <p className="text-[11px] text-slate-500 mt-1">Solo se concilian los lotes de esta ubicación.</p>
                </div>
                <label className="flex items-start gap-2 text-sm border border-slate-200 rounded-lg px-3 py-2 h-fit">
                  <input type="checkbox" checked={excluirNoAplica} onChange={e => setExcluirNoAplica(e.target.checked)} className="mt-0.5 accent-teal-700" />
                  <span>Omitir ítems “NO APLICA”<br /><span className="text-xs text-slate-500">(limpieza, oficina, servicios generales)</span></span>
                </label>
              </div>

              {avisos.map(a => <p key={a} className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">ℹ️ {a}</p>)}
              {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

              {filas && filas.length > 0 && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    {[['Ítems nuevos', stats.nuevos], ['Con cambio de saldo', stats.cambian], ['Saldo 0 (lote se inactiva)', stats.agotados], ['Omitidos', stats.omitidos]].map(([t, n]) => (
                      <div key={t as string} className="border border-slate-200 rounded-lg py-2">
                        <div className="text-xl font-bold text-slate-800">{n}</div>
                        <div className="text-[11px] text-slate-500">{t}</div>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2 text-xs">
                    <button onClick={() => setFiltro('cambios')} className={`px-3 py-1 rounded-full border ${filtro === 'cambios' ? 'bg-slate-800 text-white border-slate-800' : 'border-slate-300'}`}>Solo cambios</button>
                    <button onClick={() => setFiltro('todos')} className={`px-3 py-1 rounded-full border ${filtro === 'todos' ? 'bg-slate-800 text-white border-slate-800' : 'border-slate-300'}`}>Todos ({plan.length})</button>
                  </div>
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-xs min-w-[720px]">
                      <thead className="bg-slate-50 text-slate-600 uppercase"><tr>
                        <th className="px-3 py-2 text-left">Código</th>
                        <th className="px-3 py-2 text-left">Nombre homologado / del sistema</th>
                        <th className="px-3 py-2 text-right">Actual</th>
                        <th className="px-3 py-2 text-right">Archivo</th>
                        <th className="px-3 py-2 text-left">Acción</th>
                      </tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibles.map(l => {
                          const r = resumenAccion(l);
                          return (
                            <tr key={l.fila.codigo} className={l.omitido ? 'bg-slate-50' : ''}>
                              <td className="px-3 py-1.5 font-mono whitespace-nowrap">{l.fila.codigo}{l.nuevo && !l.omitido && <span className="ml-1 text-[10px] bg-teal-100 text-teal-800 px-1 rounded">NUEVO</span>}</td>
                              <td className="px-3 py-1.5">
                                <div className="text-slate-800">{l.producto.nombre} {l.producto.concentracion}</div>
                                <div className="text-[11px] text-slate-400">{l.fila.nombreSistema}</div>
                              </td>
                              <td className="px-3 py-1.5 text-right">{l.stockActual}</td>
                              <td className="px-3 py-1.5 text-right font-semibold">{l.fila.saldo}</td>
                              <td className={`px-3 py-1.5 ${r.cls}`}>{r.txt}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {visibles.length === 0 && <p className="text-center text-sm text-slate-400 py-6">El saldo del archivo coincide con el sistema.</p>}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
          {progreso && <span className="text-sm text-slate-500 mr-auto">Aplicando… {progreso.hecho}/{progreso.total}</span>}
          {resultado ? (
            <button onClick={onDone} className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold">Listo</button>
          ) : (
            <>
              <button onClick={onClose} disabled={!!progreso} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">Cancelar</button>
              <button onClick={aplicar} disabled={!filas || !!progreso || stats.cambian === 0}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-40">
                Aplicar {stats.cambian ? `${stats.cambian} cambios` : ''}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
