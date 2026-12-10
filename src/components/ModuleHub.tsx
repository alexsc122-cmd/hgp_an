import { ReactNode } from 'react';
import { Usuario, MODULOS, ModuloId, modulosDeUsuario } from '../types';

export type Pantalla = ModuloId | 'usuarios';

const rolLabel = (u: Usuario) =>
  u.rol === 'admin' ? '👑 Administrador' : u.rol === 'validador' ? '🔏 Validador' : '👤 Operador';

/** Barra superior común a los módulos nuevos. */
export function ModuleNav({ titulo, currentUser, onHome, onLogout, children }: {
  titulo: string;
  currentUser: Usuario;
  onHome?: () => void;
  onLogout: () => void;
  children?: ReactNode;
}) {
  return (
    <nav className="text-white px-4 sm:px-6 py-3 flex items-center gap-3 shadow-lg no-print" style={{ background: 'linear-gradient(135deg, #0f766e, #0d9488)' }}>
      {onHome && (
        <button onClick={onHome} className="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition-colors shrink-0" title="Volver a módulos">
          ⌂ Módulos
        </button>
      )}
      <div className="flex-1 min-w-0">
        <div className="font-bold text-base leading-tight truncate">VIVENS — {titulo}</div>
        <div className="text-xs text-teal-100 truncate">Clínica Renal El Puyo — Ecuador</div>
      </div>
      <div className="text-right hidden sm:block">
        <div className="text-xs font-semibold">{currentUser.nombre}</div>
        <div className="text-xs text-teal-200">{rolLabel(currentUser)}</div>
      </div>
      {children}
      <button onClick={onLogout} className="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg transition-colors shrink-0">
        Cerrar sesión
      </button>
    </nav>
  );
}

export default function ModuleHub({ currentUser, onSelect, onLogout }: {
  currentUser: Usuario;
  onSelect: (p: Pantalla) => void;
  onLogout: () => void;
}) {
  const permitidos = modulosDeUsuario(currentUser);
  const cards: { id: Pantalla; icono: string; nombre: string; descripcion: string }[] = [
    ...MODULOS.filter(m => permitidos.includes(m.id)),
    ...(currentUser.rol === 'admin'
      ? [{ id: 'usuarios' as const, icono: '👥', nombre: 'Usuarios', descripcion: 'Cuentas, roles y acceso a cada módulo' }]
      : []),
  ];

  const hora = new Date().getHours();
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';

  return (
    <div className="min-h-screen bg-slate-50">
      <ModuleNav titulo="Sistema de Gestión" currentUser={currentUser} onLogout={onLogout} />
      <main className="max-w-5xl mx-auto px-4 py-10 sm:py-14">
        <p className="text-sm font-medium text-teal-700 fade-up">{saludo}</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-800 mt-1 fade-up">{currentUser.nombre}</h1>
        <p className="text-slate-500 mt-1 mb-8 text-sm fade-up">Seleccione el módulo con el que desea trabajar.</p>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c, i) => (
            <button
              key={c.id}
              onClick={() => onSelect(c.id)}
              style={{ animationDelay: `${i * 60}ms` }}
              className="fade-up group text-left bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:shadow-md hover:border-teal-400 transition-all"
            >
              <div className="w-12 h-12 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-2xl group-hover:bg-teal-100 transition-colors">
                {c.icono}
              </div>
              <div className="font-semibold text-slate-800 mt-4">{c.nombre}</div>
              <div className="text-sm text-slate-500 mt-1">{c.descripcion}</div>
              <div className="mt-4 text-sm font-medium text-teal-700 flex items-center gap-1">
                Ingresar <span className="group-hover:translate-x-1 transition-transform">→</span>
              </div>
            </button>
          ))}
        </div>
        {cards.length === 0 && (
          <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-2xl p-6 text-center">No tiene módulos asignados. Solicite acceso al administrador.</p>
        )}
      </main>
    </div>
  );
}
