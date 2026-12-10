import { useEffect, useState } from 'react';
import { Usuario, Termohigrometro, MODULOS, modulosDeUsuario } from '../types';
import {
  fsLoadUsuarios, fsSaveUsuario, fsDeleteUsuario, fsAuthCreateUser, fsSendPasswordReset,
} from '../utils/firestore';
import UserModal from './UserModal';
import { ModuleNav } from './ModuleHub';

export default function UsuariosModule({ currentUser, termos, onHome, onLogout }: {
  currentUser: Usuario;
  termos: Termohigrometro[];
  onHome: () => void;
  onLogout: () => void;
}) {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editUser, setEditUser] = useState<Usuario | null>(null);

  useEffect(() => {
    fsLoadUsuarios().then(setUsuarios).catch(() => alert('Error al cargar usuarios.'));
  }, []);

  const handleSave = async (u: Usuario) => {
    try {
      await fsSaveUsuario(u);
      await fsAuthCreateUser(u.email);
      setUsuarios(prev => editUser ? prev.map(x => x.id === u.id ? u : x) : [...prev, u]);
      setModalOpen(false);
      setEditUser(null);
    } catch {
      alert('Error al guardar usuario.');
    }
  };

  const handleReset = async (u: Usuario) => {
    if (!u.email || u.email.endsWith('@vivens.local')) {
      alert(`El usuario "${u.nombre}" no tiene un correo real configurado. Edítalo y agrega un correo válido.`);
      return;
    }
    if (!confirm(`¿Enviar email de recuperación de contraseña a ${u.email}?`)) return;
    try {
      await fsSendPasswordReset(u.email);
      alert(`✅ Email enviado a ${u.email}.`);
    } catch {
      alert('Error al enviar el email. Verifica que el correo sea válido.');
    }
  };

  const handleDelete = async (id: string) => {
    if (id === currentUser.id) { alert('No puedes eliminar tu propio usuario.'); return; }
    if (!confirm('¿Eliminar este usuario?')) return;
    try {
      await fsDeleteUsuario(id);
      setUsuarios(prev => prev.filter(u => u.id !== id));
    } catch {
      alert('Error al eliminar usuario.');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 to-slate-100">
      <ModuleNav titulo="Usuarios" currentUser={currentUser} onHome={onHome} onLogout={onLogout} />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex items-center justify-between mb-6 gap-3">
          <div>
            <h1 className="text-2xl font-bold text-teal-900">Usuarios del sistema</h1>
            <p className="text-sm text-gray-500 mt-0.5">{usuarios.length} usuario{usuarios.length !== 1 ? 's' : ''}</p>
          </div>
          <button
            onClick={() => { setEditUser(null); setModalOpen(true); }}
            className="flex items-center gap-2 bg-teal-700 hover:bg-teal-800 text-white font-semibold px-4 py-2.5 rounded-xl text-sm transition-colors shadow-sm shrink-0"
          >
            ➕ Nuevo usuario
          </button>
        </div>
        <div className="bg-white rounded-xl shadow-sm overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead className="bg-teal-50 text-teal-900 text-xs font-semibold uppercase tracking-wide">
              <tr>
                <th className="px-4 py-3 text-left">Nombre</th>
                <th className="px-4 py-3 text-left">Usuario</th>
                <th className="px-4 py-3 text-left">Rol</th>
                <th className="px-4 py-3 text-left">Módulos</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {usuarios.map(u => (
                <tr key={u.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">{u.nombre}</td>
                  <td className="px-4 py-3 font-mono text-gray-600">{u.usuario}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${u.rol === 'admin' ? 'bg-amber-100 text-amber-800' : u.rol === 'validador' ? 'bg-purple-100 text-purple-800' : 'bg-teal-100 text-teal-800'}`}>
                      {u.rol === 'admin' ? '👑 Admin' : u.rol === 'validador' ? '🔏 Validador' : '👤 Operador'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-base" title={modulosDeUsuario(u).map(id => MODULOS.find(m => m.id === id)?.nombre).join(', ')}>
                    {modulosDeUsuario(u).map(id => MODULOS.find(m => m.id === id)?.icono).join(' ')}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button onClick={() => { setEditUser(u); setModalOpen(true); }} className="text-teal-600 hover:text-teal-800 text-xs font-semibold mr-3">Editar</button>
                    <button onClick={() => handleReset(u)} className="text-orange-500 hover:text-orange-700 text-xs font-semibold mr-3" title="Enviar email de recuperación">🔑 Reset</button>
                    <button onClick={() => handleDelete(u.id)} className="text-red-500 hover:text-red-700 text-xs font-semibold">Eliminar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
      {modalOpen && (
        <UserModal initial={editUser} termos={termos} onSave={handleSave} onCancel={() => { setModalOpen(false); setEditUser(null); }} />
      )}
    </div>
  );
}
