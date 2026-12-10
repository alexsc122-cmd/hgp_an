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

  const estilos: Record<string, { grad: string; glow: string }> = {
    temperaturas: { grad: 'from-sky-500 via-cyan-500 to-teal-500', glow: 'shadow-cyan-500/30' },
    inventario: { grad: 'from-emerald-500 via-teal-500 to-green-600', glow: 'shadow-emerald-500/30' },
    usuarios: { grad: 'from-violet-500 via-purple-500 to-fuchsia-500', glow: 'shadow-fuchsia-500/30' },
  };
  const hora = new Date().getHours();
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';

  return (
    <div className="min-h-screen bg-slate-950 text-white relative overflow-hidden">
      {/* Fondo con brillos */}
      <div className="absolute -top-40 -left-32 w-[28rem] h-[28rem] rounded-full bg-teal-500/30 blur-3xl" />
      <div className="absolute top-1/3 -right-40 w-[30rem] h-[30rem] rounded-full bg-fuchsia-600/20 blur-3xl" />
      <div className="absolute -bottom-40 left-1/4 w-[26rem] h-[26rem] rounded-full bg-cyan-500/20 blur-3xl" />

      <div className="relative">
        <div className="max-w-5xl mx-auto px-4 pt-5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-orange-400 to-rose-500 flex items-center justify-center font-black shadow-lg">V</div>
          <div className="flex-1 min-w-0">
            <div className="font-bold leading-tight">VIVENS</div>
            <div className="text-xs text-slate-400 truncate">Clínica Renal El Puyo — Ecuador</div>
          </div>
          <div className="text-right hidden sm:block">
            <div className="text-xs font-semibold">{currentUser.nombre}</div>
            <div className="text-xs text-slate-400">{rolLabel(currentUser)}</div>
          </div>
          <button onClick={onLogout} className="text-xs bg-white/10 hover:bg-white/20 border border-white/10 px-3 py-1.5 rounded-xl transition-colors">Cerrar sesión</button>
        </div>

        <main className="max-w-5xl mx-auto px-4 py-12 sm:py-16">
          <p className="text-sm font-semibold text-teal-300 fade-up">{saludo} 👋</p>
          <h1 className="text-3xl sm:text-5xl font-black mt-2 fade-up">
            Hola, <span className="bg-gradient-to-r from-teal-300 via-cyan-300 to-fuchsia-300 bg-clip-text text-transparent">{currentUser.nombre.split(' ')[0]}</span>
          </h1>
          <p className="text-slate-400 mt-3 mb-10 fade-up">¿Con qué módulo vas a trabajar hoy?</p>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((c, i) => (
              <button
                key={c.id}
                onClick={() => onSelect(c.id)}
                style={{ animationDelay: `${i * 80}ms` }}
                className={`fade-up group relative text-left rounded-3xl p-[1.5px] bg-gradient-to-br ${estilos[c.id]?.grad} shadow-2xl ${estilos[c.id]?.glow} hover:-translate-y-1.5 transition-all duration-300`}
              >
                <div className="h-full rounded-[22px] bg-slate-900/90 backdrop-blur p-6 group-hover:bg-slate-900/70 transition-colors">
                  <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${estilos[c.id]?.grad} flex items-center justify-center text-3xl shadow-lg group-hover:scale-110 group-hover:rotate-3 transition-transform`}>
                    {c.icono}
                  </div>
                  <div className="font-extrabold text-lg mt-5">{c.nombre}</div>
                  <div className="text-sm text-slate-400 mt-1">{c.descripcion}</div>
                  <div className="mt-5 text-sm font-semibold text-slate-300 group-hover:text-white flex items-center gap-1">
                    Entrar <span className="group-hover:translate-x-1 transition-transform">→</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
          {cards.length === 0 && (
            <p className="text-sm text-slate-300 bg-white/5 border border-white/10 rounded-2xl p-6 text-center">No tienes módulos asignados. Pide acceso al administrador.</p>
          )}
        </main>
      </div>
    </div>
  );
}
