import {
  doc, getDoc, setDoc, deleteDoc, runTransaction,
  collection, getDocs, query, where, orderBy,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  deleteUser,
  signOut,
  updatePassword,
  sendPasswordResetEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from 'firebase/auth';
import { db, auth } from '../firebase';
import { Termohigrometro, Usuario, Anexo10Data, Anexo11Data, Calibracion, Limpieza } from '../types';

// ─── Auth helpers ─────────────────────────────────────────────────────────────

export function toFallbackEmail(usuario: string): string {
  return `${usuario.trim().toLowerCase()}@vivens.local`;
}

export async function fsAuthLogin(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email, password);
}

export async function fsAuthLogout(): Promise<void> {
  await signOut(auth);
}

export async function fsAuthCreateUser(email: string): Promise<void> {
  try {
    const tempPassword = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 12) + 'A1!';
    await createUserWithEmailAndPassword(auth, email, tempPassword);
    await sendPasswordResetEmail(auth, email);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== 'auth/email-already-in-use') throw err;
  }
}

export async function fsSendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

export async function fsAuthUpdatePassword(email: string, oldPassword: string, newPassword: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const credential = EmailAuthProvider.credential(email, oldPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export async function fsAuthDeleteUser(email: string, password: string): Promise<void> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await deleteUser(cred.user);
  } catch {
    // Silently continue — Firestore data is removed regardless
  }
}

// ─── Usuarios ─────────────────────────────────────────────────────────────────

// ─── Configuración global ─────────────────────────────────────────────────────

export interface AppConfig {
  institucion: string;
  estrategia: string;
  establecimiento: string;
  direccion: string;
}

export async function fsLoadConfig(): Promise<AppConfig> {
  const snap = await getDoc(doc(db, 'config', 'header'));
  if (!snap.exists()) return { institucion: '', estrategia: '', establecimiento: '', direccion: '' };
  return snap.data() as AppConfig;
}

export async function fsSaveConfig(cfg: AppConfig): Promise<void> {
  await setDoc(doc(db, 'config', 'header'), cfg);
}

// ─── Usuarios ─────────────────────────────────────────────────────────────────

export async function fsLoadUsuarios(): Promise<Usuario[]> {
  const snap = await getDocs(collection(db, 'usuarios'));
  return snap.docs.map(d => d.data() as Usuario);
}

export async function fsSaveUsuario(u: Usuario): Promise<void> {
  await setDoc(doc(db, 'usuarios', u.id), u);
}

export async function fsDeleteUsuario(id: string): Promise<void> {
  await deleteDoc(doc(db, 'usuarios', id));
}

export async function fsGetUsuarioByLogin(usuario: string): Promise<Usuario | null> {
  const q = query(collection(db, 'usuarios'), where('usuario', '==', usuario));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return snap.docs[0].data() as Usuario;
}

// ─── Termohigrómetros ─────────────────────────────────────────────────────────

export async function fsLoadTermos(): Promise<Termohigrometro[]> {
  const snap = await getDocs(collection(db, 'termos'));
  return snap.docs.map(d => d.data() as Termohigrometro);
}

export async function fsSaveTermo(t: Termohigrometro): Promise<void> {
  await setDoc(doc(db, 'termos', t.id), t);
}

export async function fsDeleteTermo(id: string): Promise<void> {
  await deleteDoc(doc(db, 'termos', id));
}

// ─── Registros mensuales ──────────────────────────────────────────────────────

function registroId(termoId: string, year: number, month: number): string {
  return `${termoId}_${year}_${String(month).padStart(2, '0')}`;
}

export async function fsLoadRegistro(termoId: string, year: number, month: number): Promise<Anexo10Data | Anexo11Data | null> {
  const id = registroId(termoId, year, month);
  const snap = await getDoc(doc(db, 'registros', id));
  if (!snap.exists()) return null;
  return snap.data() as Anexo10Data | Anexo11Data;
}

export async function fsSaveRegistro(termoId: string, year: number, month: number, data: Anexo10Data | Anexo11Data): Promise<void> {
  const id = registroId(termoId, year, month);
  await setDoc(doc(db, 'registros', id), { ...data, termoId, year, month });
}

// Guarda SIN pisar lo que otro dispositivo registró: une día por día y campo por
// campo con lo que ya está en Firestore (un valor escrito nunca se borra por una
// pestaña vieja). Tampoco quita un cierre (validacion) ya firmado.
// Devuelve el documento unido para que la pantalla muestre los datos de todos.
export async function fsSaveRegistroMerge<T extends Anexo10Data | Anexo11Data>(termoId: string, year: number, month: number, data: T): Promise<T> {
  const ref = doc(db, 'registros', registroId(termoId, year, month));
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    const remoto = snap.exists() ? (snap.data() as T) : null;
    let merged = data;
    if (remoto) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const porDia = new Map<number, any>(((remoto.entries ?? []) as any[]).map(e => [e.dia, e]));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const entries = (data.entries as any[]).map(e => {
        const r = porDia.get(e.dia);
        if (!r) return e;
        const out = { ...e };
        for (const k of Object.keys(r)) {
          const v = out[k];
          const vacio = v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
          if (vacio && r[k] !== undefined && r[k] !== null && !(typeof r[k] === 'string' && r[k].trim() === '')) out[k] = r[k];
        }
        return out;
      });
      merged = { ...data, entries, validacion: data.validacion ?? remoto.validacion } as T;
      if (!merged.validacion) delete (merged as { validacion?: unknown }).validacion;
    }
    tx.set(ref, { ...merged, termoId, year, month });
    return merged;
  });
}

// Counts how many data cells are filled across all daily entries. Used to
// decide whether an incoming version is "more complete" than a stored backup.
function filledCellCount(data: Anexo10Data | Anexo11Data): number {
  const fields = ['tempManana', 'tempTarde', 'humManana', 'humTarde', 'nombre', 'observaciones'];
  let n = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ((data.entries ?? []) as any[]).forEach((e: Record<string, unknown>) => {
    fields.forEach(f => { const v = e[f]; if (typeof v === 'string' && v.trim() !== '') n++; });
  });
  return n;
}

// High-water-mark backup: writes a copy of the registro to the `backups`
// collection, but ONLY if the incoming version has at least as many filled
// cells as the stored backup. This guarantees a backup can never lose data —
// an accidental empty/partial save will never overwrite a fuller copy.
export async function fsBackupRegistro(termoId: string, year: number, month: number, data: Anexo10Data | Anexo11Data): Promise<void> {
  const id = registroId(termoId, year, month);
  const incoming = filledCellCount(data);
  if (incoming === 0) return; // never back up an empty doc
  const ref = doc(db, 'backups', id);
  const existing = await getDoc(ref);
  if (existing.exists() && (existing.data().filledCount as number ?? 0) > incoming) return;
  await setDoc(ref, { ...data, termoId, year, month, filledCount: incoming, backedUpAt: Date.now() });
}

export async function fsLoadBackup(termoId: string, year: number, month: number): Promise<Anexo10Data | Anexo11Data | null> {
  const id = registroId(termoId, year, month);
  const snap = await getDoc(doc(db, 'backups', id));
  if (!snap.exists()) return null;
  return snap.data() as Anexo10Data | Anexo11Data;
}

export async function fsGetMonthsWithData(termoId: string): Promise<{ year: number; month: number }[]> {
  const q = query(collection(db, 'registros'), where('termoId', '==', termoId));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ year: d.data().year as number, month: d.data().month as number }));
}

// ─── Ubicaciones ──────────────────────────────────────────────────────────────

export async function fsLoadUbicaciones(): Promise<string[]> {
  const snap = await getDocs(collection(db, 'ubicaciones'));
  return snap.docs.map(d => d.data().nombre as string).sort();
}

export async function fsSaveUbicacion(nombre: string): Promise<void> {
  const id = nombre.trim().toLowerCase().replace(/\s+/g, '_');
  await setDoc(doc(db, 'ubicaciones', id), { nombre: nombre.trim() });
}

export async function fsDeleteUbicacion(nombre: string): Promise<void> {
  const id = nombre.trim().toLowerCase().replace(/\s+/g, '_');
  await deleteDoc(doc(db, 'ubicaciones', id));
}

export async function fsRenameUbicacion(oldNombre: string, newNombre: string): Promise<void> {
  const oldId = oldNombre.trim().toLowerCase().replace(/\s+/g, '_');
  const newId = newNombre.trim().toLowerCase().replace(/\s+/g, '_');
  await Promise.all([
    setDoc(doc(db, 'ubicaciones', newId), { nombre: newNombre.trim() }),
    deleteDoc(doc(db, 'ubicaciones', oldId)),
  ]);
  // Update all termos that had the old ubicacion
  const q = query(collection(db, 'termos'), where('ubicacion', '==', oldNombre.trim()));
  const snap = await getDocs(q);
  await Promise.all(snap.docs.map(d => setDoc(d.ref, { ...d.data(), ubicacion: newNombre.trim() })));
}

// ─── Días excepcionales no laborables ────────────────────────────────────────

export interface ExceptionalDay { fecha: string; descripcion: string; }

export async function fsLoadExceptionalDays(): Promise<ExceptionalDay[]> {
  const snap = await getDocs(collection(db, 'diasNoLaborables'));
  return snap.docs
    .map(d => ({ fecha: d.data().fecha as string, descripcion: (d.data().descripcion ?? '') as string }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export async function fsSaveExceptionalDay(fecha: string, descripcion = ''): Promise<void> {
  const id = fecha.replace(/-/g, '');
  await setDoc(doc(db, 'diasNoLaborables', id), { fecha, descripcion });
}

export async function fsDeleteExceptionalDay(fecha: string): Promise<void> {
  const id = fecha.replace(/-/g, '');
  await deleteDoc(doc(db, 'diasNoLaborables', id));
}

// ─── Calibraciones ────────────────────────────────────────────────────────────

export async function fsLoadCalibraciones(termoId: string): Promise<Calibracion[]> {
  const q = query(collection(db, 'calibraciones'), where('termoId', '==', termoId), orderBy('fecha', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Calibracion);
}

export async function fsSavecalibracion(c: Calibracion): Promise<void> {
  await setDoc(doc(db, 'calibraciones', c.id), c);
}

export async function fsDeleteCalibracion(id: string): Promise<void> {
  await deleteDoc(doc(db, 'calibraciones', id));
}

// ─── Limpiezas ────────────────────────────────────────────────────────────────

export async function fsLoadLimpiezas(termoId: string): Promise<Limpieza[]> {
  const q = query(collection(db, 'limpiezas'), where('termoId', '==', termoId), orderBy('fecha', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Limpieza);
}

export async function fsSaveLimpieza(l: Limpieza): Promise<void> {
  await setDoc(doc(db, 'limpiezas', l.id), l);
}

export async function fsDeleteLimpieza(id: string): Promise<void> {
  await deleteDoc(doc(db, 'limpiezas', id));
}

// ─── Public verification helpers (Firestore rules must allow public read) ─────

export const fsLoadRegistroPublic = fsLoadRegistro;

export async function fsLoadTermoPublic(termoId: string): Promise<Termohigrometro | null> {
  const snap = await getDoc(doc(db, 'termos', termoId));
  if (!snap.exists()) return null;
  return snap.data() as Termohigrometro;
}

// ─── Días bloqueados ──────────────────────────────────────────────────────────

export interface LockedDaysData {
  days: Set<number>;
  lockedAt: Record<number, number>; // dia -> Unix ms when locked
}

export async function fsLoadLockedDays(termoId: string, year: number, month: number): Promise<LockedDaysData> {
  const id = `locked_${registroId(termoId, year, month)}`;
  const snap = await getDoc(doc(db, 'lockedDays', id));
  if (!snap.exists()) return { days: new Set(), lockedAt: {} };
  const data = snap.data();
  return {
    days: new Set((data.days as number[]) ?? []),
    lockedAt: (data.lockedAt as Record<number, number>) ?? {},
  };
}

export async function fsSaveLockedDays(
  termoId: string, year: number, month: number,
  days: Set<number>, lockedAt: Record<number, number> = {}
): Promise<void> {
  const id = `locked_${registroId(termoId, year, month)}`;
  await setDoc(doc(db, 'lockedDays', id), { termoId, year, month, days: Array.from(days), lockedAt });
}

// ─── Compliance report helpers ────────────────────────────────────────────────

export async function fsLoadAllRegistros(
  termos: Termohigrometro[], year: number, month: number
): Promise<Map<string, Anexo10Data | Anexo11Data | null>> {
  const results = await Promise.all(
    termos.map(t => fsLoadRegistro(t.id, year, month).then(r => [t.id, r] as const))
  );
  return new Map(results);
}

export async function fsLoadAllLockedDays(
  termos: Termohigrometro[], year: number, month: number
): Promise<Map<string, LockedDaysData>> {
  const results = await Promise.all(
    termos.map(t => fsLoadLockedDays(t.id, year, month).then(r => [t.id, r] as const))
  );
  return new Map(results);
}

// ─── Export / Import / Reset helpers ─────────────────────────────────────────

export interface ExportRow {
  termoId: string;
  termoNombre: string;
  tipo: string;
  year: number;
  month: number;
  dia: number;
  tempManana: string;
  tempTarde: string;
  humManana: string;
  humTarde: string;
  nombre: string;
  observaciones: string;
  tsManana: number | '';
  tsTarde: number | '';
  locked: boolean;
  lockedAt: number | '';
}

export async function fsExportAllData(termos: Termohigrometro[]): Promise<ExportRow[]> {
  const rows: ExportRow[] = [];
  // Load all registros across all termos
  const chunks: Termohigrometro[][] = [];
  for (let i = 0; i < termos.length; i += 10) chunks.push(termos.slice(i, i + 10));

  for (const chunk of chunks) {
    const ids = chunk.map(t => t.id);
    const [regSnap, lockSnap] = await Promise.all([
      getDocs(query(collection(db, 'registros'), where('termoId', 'in', ids))),
      getDocs(query(collection(db, 'lockedDays'), where('termoId', 'in', ids))),
    ]);

    // Build lockedDays lookup: `${termoId}_${year}_${month}` -> LockedDaysData
    const lockMap = new Map<string, LockedDaysData>();
    lockSnap.docs.forEach(d => {
      const data = d.data();
      const key = `${data.termoId}_${data.year}_${String(data.month).padStart(2, '0')}`;
      lockMap.set(key, {
        days: new Set((data.days as number[]) ?? []),
        lockedAt: (data.lockedAt as Record<number, number>) ?? {},
      });
    });

    regSnap.docs.forEach(d => {
      const data = d.data() as Anexo10Data & Anexo11Data & { termoId: string; year: number; month: number };
      const termo = chunk.find(t => t.id === data.termoId);
      if (!termo) return;
      const lockKey = `${data.termoId}_${data.year}_${String(data.month).padStart(2, '0')}`;
      const locked = lockMap.get(lockKey) ?? { days: new Set<number>(), lockedAt: {} };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ((data.entries ?? []) as any[]).forEach((e: Record<string, unknown>) => {
        const dia = e.dia as number;
        rows.push({
          termoId: data.termoId,
          termoNombre: termo.nombre,
          tipo: termo.tipo,
          year: data.year,
          month: data.month,
          dia,
          tempManana: (e.tempManana as string) ?? '',
          tempTarde: (e.tempTarde as string) ?? '',
          humManana: (e.humManana as string) ?? '',
          humTarde: (e.humTarde as string) ?? '',
          nombre: (e.nombre as string) ?? '',
          observaciones: (e.observaciones as string) ?? '',
          tsManana: (e.tsManana as number) || '',
          tsTarde: (e.tsTarde as number) || '',
          locked: locked.days.has(dia),
          lockedAt: locked.lockedAt[dia] || '',
        });
      });
    });
  }
  return rows.sort((a, b) => a.termoId.localeCompare(b.termoId) || a.year - b.year || a.month - b.month || a.dia - b.dia);
}

export async function fsDeleteAllData(termos: Termohigrometro[]): Promise<void> {
  const chunks: Termohigrometro[][] = [];
  for (let i = 0; i < termos.length; i += 10) chunks.push(termos.slice(i, i + 10));

  for (const chunk of chunks) {
    const ids = chunk.map(t => t.id);
    const [regSnap, lockSnap] = await Promise.all([
      getDocs(query(collection(db, 'registros'), where('termoId', 'in', ids))),
      getDocs(query(collection(db, 'lockedDays'), where('termoId', 'in', ids))),
    ]);
    await Promise.all([
      ...regSnap.docs.map(d => deleteDoc(d.ref)),
      ...lockSnap.docs.map(d => deleteDoc(d.ref)),
    ]);
  }
}

export async function fsImportData(rows: ExportRow[]): Promise<void> {
  // Group rows by termoId + year + month
  const groups = new Map<string, ExportRow[]>();
  rows.forEach(r => {
    const key = `${r.termoId}_${r.year}_${String(r.month).padStart(2, '0')}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  });

  for (const [, groupRows] of groups) {
    const { termoId, year, month, tipo } = groupRows[0];
    const entries = groupRows.map(r => {
      const base = { dia: r.dia, tempManana: r.tempManana, tempTarde: r.tempTarde, nombre: r.nombre, observaciones: r.observaciones };
      if (r.tsManana) Object.assign(base, { tsManana: r.tsManana });
      if (r.tsTarde) Object.assign(base, { tsTarde: r.tsTarde });
      if (tipo === 'ambiental') return { ...base, humManana: r.humManana, humTarde: r.humTarde };
      return base;
    });
    const id = `${termoId}_${year}_${String(month).padStart(2, '0')}`;
    await setDoc(doc(db, 'registros', id), { termoId, year, month, entries, header: {}, footer: {} }, { merge: true });

    // Restore lockedDays
    const lockedDias = groupRows.filter(r => r.locked).map(r => r.dia);
    const lockedAt: Record<number, number> = {};
    groupRows.forEach(r => { if (r.locked && r.lockedAt) lockedAt[r.dia] = r.lockedAt as number; });
    if (lockedDias.length > 0) {
      const lockId = `locked_${id}`;
      await setDoc(doc(db, 'lockedDays', lockId), { termoId, year, month, days: lockedDias, lockedAt });
    }
  }
}

// ─── Meses pendientes de cierre (para el responsable técnico) ─────────────────

export interface MesPendiente { termoId: string; year: number; month: number; diasConDatos: number }

/** Meses anteriores al actual con registros y sin validación (cierre) firmado. */
export async function fsLoadMesesPendientes(termoIds: string[]): Promise<MesPendiente[]> {
  const ids = new Set(termoIds);
  const now = new Date();
  const actual = now.getFullYear() * 100 + now.getMonth() + 1;
  const snap = await getDocs(collection(db, 'registros'));
  const out: MesPendiente[] = [];
  snap.forEach(d => {
    const r = d.data() as (Anexo10Data | Anexo11Data) & { termoId?: string; year?: number; month?: number };
    if (!r.termoId || !ids.has(r.termoId) || !r.year || !r.month) return;
    if (r.year * 100 + r.month >= actual || r.validacion) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dias = ((r.entries ?? []) as any[]).filter(e => typeof e.tempManana === 'string' && e.tempManana.trim() !== '' || typeof e.tempTarde === 'string' && e.tempTarde.trim() !== '').length;
    if (dias === 0) return;
    out.push({ termoId: r.termoId, year: r.year, month: r.month, diasConDatos: dias });
  });
  return out.sort((a, b) => (a.year * 100 + a.month) - (b.year * 100 + b.month));
}
