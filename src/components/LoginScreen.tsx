import { useState } from 'react';
import { Usuario } from '../types';
import { setSession } from '../utils/storage';
import {
  fsAuthLogin, fsAuthCreateUser,
  fsGetUsuarioByLogin, fsLoadUsuarios, fsSaveUsuario,
  toFallbackEmail,
} from '../utils/firestore';

interface Props {
  onLogin: (user: Usuario) => void;
}

export default function LoginScreen({ onLogin }: Props) {
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [verPass, setVerPass] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      // 1. Find user profile in Firestore
      let found = await fsGetUsuarioByLogin(usuario.trim());

      // Auto-bootstrap admin on first run (only if DB is completely empty)
      if (!found && usuario.trim() === 'admin') {
        const allUsers = await fsLoadUsuarios();
        if (allUsers.length === 0) {
          const adminEmail = 'admin@vivens.local';
          const admin: Usuario = {
            id: '1', nombre: 'Administrador', usuario: 'admin',
            email: adminEmail,
            rol: 'admin', cargo: '', termosAsignados: [],
            creadoEn: new Date().toISOString(),
          };
          await fsSaveUsuario(admin);
          await fsAuthCreateUser(adminEmail);
          found = admin;
        }
      }

      if (!found) {
        setError('Usuario o contraseña incorrectos.');
        setLoading(false);
        return;
      }

      // 2. Firebase Auth validates the password (source of truth)
      const authEmail = found.email?.trim() || toFallbackEmail(found.usuario);
      await fsAuthLogin(authEmail, password);

      setSession(found);
      onLogin(found);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/too-many-requests') {
        setError('Demasiados intentos fallidos. Intenta más tarde.');
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setError('Usuario o contraseña incorrectos.');
      } else if (code === 'auth/user-not-found') {
        // Legacy user without Firebase Auth account — migrate on first login
        try {
          const found2 = await fsGetUsuarioByLogin(usuario.trim());
          if (found2) {
            const authEmail = found2.email?.trim() || toFallbackEmail(found2.usuario);
            await fsAuthCreateUser(authEmail);
            await fsAuthLogin(authEmail, password);
            setSession(found2);
            onLogin(found2);
            return;
          }
        } catch { /* fall through */ }
        setError('Usuario o contraseña incorrectos.');
      } else {
        setError('Error al iniciar sesión. Verifica tu conexión.');
      }
    }
    setLoading(false);
  };

  const logo = (size: number) => (
    <svg width={size} height={size} viewBox="0 0 56 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="22" cy="24" r="10" fill="#f97316" fillOpacity="0.95"/>
      <circle cx="34" cy="24" r="10" fill="#14b8a6" fillOpacity="0.75"/>
      <circle cx="28" cy="33" r="10" fill="#fb923c" fillOpacity="0.6"/>
    </svg>
  );

  const inputCls = 'w-full border border-slate-300 rounded-lg pl-10 pr-3 py-3 text-sm text-slate-800 bg-white placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10 transition disabled:bg-slate-50';

  return (
    <div className="min-h-screen flex bg-white">
      {/* Panel lateral de marca (escritorio) */}
      <aside className="hidden lg:flex lg:w-[46%] xl:w-1/2 relative overflow-hidden flex-col justify-between p-12 text-white"
        style={{ background: 'linear-gradient(160deg, #0b3b3a 0%, #0f5f5b 55%, #0f766e 100%)' }}>
        {/* trama sutil */}
        <svg className="absolute inset-0 w-full h-full opacity-[0.07]" aria-hidden="true">
          <defs>
            <pattern id="cruces" width="44" height="44" patternUnits="userSpaceOnUse">
              <path d="M22 16v12M16 22h12" stroke="white" strokeWidth="2" strokeLinecap="round" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#cruces)" />
        </svg>
        <div className="absolute -right-24 -bottom-24 w-96 h-96 rounded-full border-[40px] border-white/5" />

        <div className="relative flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-white flex items-center justify-center shadow-lg">{logo(40)}</div>
          <div>
            <div className="font-bold text-lg tracking-wide leading-tight">VIVENS</div>
            <div className="text-xs text-teal-100/80">Clínica Renal El Puyo</div>
          </div>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-3xl xl:text-4xl font-bold leading-tight">Sistema de Gestión<br />Farmacéutica</h2>
          <p className="text-teal-100/80 mt-4 text-sm leading-relaxed">
            Control de cadena de frío, inventario de medicamentos y dispositivos, lotes, vencimientos y coches de paro en un solo lugar.
          </p>
          <ul className="mt-8 space-y-3 text-sm">
            {[
              ['Control de temperatura y humedad', 'Registro diario, validación y firma electrónica'],
              ['Inventario por lotes', 'Vencimientos, kardex y despacho FEFO'],
              ['Coches de paro', 'Contenido estándar, faltantes y revisiones'],
            ].map(([t, d]) => (
              <li key={t} className="flex gap-3">
                <span className="mt-0.5 w-5 h-5 rounded-full bg-teal-400/20 border border-teal-300/40 flex items-center justify-center text-[11px] text-teal-200 shrink-0">✓</span>
                <span><span className="font-semibold">{t}</span><br /><span className="text-teal-100/70">{d}</span></span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative text-xs text-teal-100/60">© Clínica Renal El Puyo — VIVENS · Desarrollado por Alex Naranjo</div>
      </aside>

      {/* Formulario */}
      <main className="flex-1 flex flex-col">
        {/* Encabezado móvil */}
        <div className="lg:hidden px-6 pt-10 pb-8 text-white" style={{ background: 'linear-gradient(160deg, #0b3b3a, #0f766e)' }}>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center">{logo(36)}</div>
            <div>
              <div className="font-bold tracking-wide">VIVENS</div>
              <div className="text-xs text-teal-100/80">Clínica Renal El Puyo</div>
            </div>
          </div>
          <p className="mt-5 text-lg font-semibold">Sistema de Gestión Farmacéutica</p>
        </div>

        <div className="flex-1 flex items-center justify-center px-6 py-10">
          <div className="w-full max-w-sm fade-up">
            <h1 className="text-2xl font-bold text-slate-800">Iniciar sesión</h1>
            <p className="text-sm text-slate-500 mt-1 mb-8">Ingrese sus credenciales para continuar.</p>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Usuario</label>
                <div className="relative">
                  <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.5 20.1a7.5 7.5 0 0115 0A17.9 17.9 0 0112 21.75c-2.68 0-5.22-.58-7.5-1.65z" /></svg>
                  <input
                    type="text"
                    value={usuario}
                    onChange={e => { setUsuario(e.target.value); setError(''); }}
                    className={inputCls}
                    placeholder="Usuario o cédula"
                    autoComplete="username"
                    autoFocus
                    disabled={loading}
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Contraseña</label>
                <div className="relative">
                  <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" /></svg>
                  <input
                    type={verPass ? 'text' : 'password'}
                    value={password}
                    onChange={e => { setPassword(e.target.value); setError(''); }}
                    className={`${inputCls} pr-16`}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    disabled={loading}
                  />
                  <button type="button" onClick={() => setVerPass(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500 hover:text-teal-700">
                    {verPass ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
              </div>
              {error && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-teal-700 hover:bg-teal-800 text-white font-semibold py-3 rounded-lg text-sm transition-colors shadow-sm disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {loading && <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />}
                {loading ? 'Verificando…' : 'Ingresar'}
              </button>
            </form>

            <p className="text-xs text-slate-400 mt-8">¿Olvidó su contraseña? Solicite el restablecimiento al administrador del sistema.</p>
          </div>
        </div>
        <p className="lg:hidden text-center text-xs text-slate-400 pb-6">© Clínica Renal El Puyo — VIVENS</p>
      </main>
    </div>
  );
}
