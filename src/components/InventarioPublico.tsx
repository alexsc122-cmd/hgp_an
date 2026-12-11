import { useEffect, useState } from 'react';
import { Producto, Lote, Percha, invLoadProductos, invLoadLotes, invLoadPerchas } from '../utils/inventario';
import { EtiquetaVirtual } from './InventarioEtiquetas';
import { PerchaVirtual } from './InventarioPerchas';

/** Vista pública de solo lectura al escanear un QR (supervisores sin usuario). */
export default function InventarioPublico({ etiqueta, percha, onLogin }: { etiqueta: string | null; percha: string | null; onLogin: () => void }) {
  const [productos, setProductos] = useState<Producto[] | null>(null);
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [perchas, setPerchas] = useState<Percha[]>([]);
  const [error, setError] = useState(false);
  const [ver, setVer] = useState<string | null>(etiqueta);

  useEffect(() => {
    Promise.all([invLoadProductos(), invLoadLotes(), percha ? invLoadPerchas() : Promise.resolve([])])
      .then(([p, l, pc]) => { setProductos(p); setLotes(l); setPerchas(pc); })
      .catch(() => setError(true));
  }, [percha]);

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="bg-teal-800 text-white px-4 py-3 flex items-center justify-between">
        <div>
          <div className="font-bold text-sm">VIVENS · Clínica Renal El Puyo</div>
          <div className="text-[11px] opacity-80">Consulta de inventario · solo lectura</div>
        </div>
        <button onClick={onLogin} className="text-xs font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg">Iniciar sesión</button>
      </div>
      {error && <p className="text-center text-sm text-red-600 p-8">No se pudo cargar la información. Verifique su conexión.</p>}
      {!error && !productos && <p className="text-center text-sm text-slate-500 p-8">Cargando…</p>}
      {productos && percha && !ver && (
        <PerchaVirtual percha={perchas.find(x => x.codigo === percha)} codigo={percha} productos={productos} lotes={lotes}
          onClose={onLogin} onVerProducto={setVer} />
      )}
      {productos && ver && (
        <EtiquetaVirtual producto={productos.find(p => p.id === ver)} lotes={lotes} puedeMover={false}
          onClose={() => (percha ? setVer(null) : onLogin())} onSalida={() => {}} onEntrada={() => {}} />
      )}
    </div>
  );
}
