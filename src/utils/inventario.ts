import {
  doc, setDoc, deleteDoc, collection, getDocs, query, orderBy, limit, runTransaction,
} from 'firebase/firestore';
import { db } from '../firebase';

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface Producto {
  id: string;
  nombre: string;
  presentacion: string;   // tableta, ampolla, frasco…
  concentracion: string;  // 500 mg, 1 g/10 mL…
  unidad: string;         // unidad de conteo
  stockMinimo: number;
  activo: boolean;
  creadoEn: string;
  // ── Etiquetado seguro (Acuerdo MSP 00046-2019) ──
  codigoATC?: string;
  formaFarmaceutica?: string;   // Sólido oral, Líquido parenteral…
  envasePrimario?: string;      // Ampolla x 5 mililitros
  altoRiesgo?: boolean;
  lasa?: boolean;
  electrolito?: boolean;
  // ── Identificación institucional (carga de saldos) ──
  codigo?: string;          // código interno del ítem (p. ej. MEBBAT001)
  codigoFicha?: string;     // CUM / CUDIM de la ficha técnica MSP
  tipo?: 'medicamento' | 'dispositivo' | 'otro';
  nombreOriginal?: string;
  /** Lugar físico asignado en cada área (una etiqueta por lugar, según norma). */
  posiciones?: Posicion[];
}

export interface Posicion { area: string; percha: string; nivel: string }

export const perchaKey = (area: string, percha: string) => `${area.trim()}|${percha.trim()}`;
export const textoPosicion = (p: Posicion) => (p.nivel ? `${p.percha}-N${p.nivel}` : p.percha);
/** Los QR impresos siempre apuntan a producción (las vistas previas de Vercel piden login). */
export const ORIGEN_QR = /localhost|127\.0\.0\.1/.test(window.location.hostname)
  ? window.location.origin : 'https://registro-temperatura.vercel.app';

export const urlPercha = (codigo: string) =>
  `${ORIGEN_QR}/?percha=${encodeURIComponent(codigo)}`;

/** Perchas existentes (derivadas de las posiciones de los productos). */
export function listarPerchas(productos: Producto[]): { key: string; area: string; percha: string; productos: Producto[] }[] {
  const m = new Map<string, { key: string; area: string; percha: string; productos: Producto[] }>();
  productos.filter(p => p.activo).forEach(p => (p.posiciones ?? []).forEach(pos => {
    if (!pos.area || !pos.percha) return;
    const key = perchaKey(pos.area, pos.percha);
    if (!m.has(key)) m.set(key, { key, area: pos.area.trim(), percha: pos.percha.trim(), productos: [] });
    if (!m.get(key)!.productos.includes(p)) m.get(key)!.productos.push(p);
  }));
  return [...m.values()].sort((a, b) => a.area.localeCompare(b.area) || a.percha.localeCompare(b.percha, 'es', { numeric: true }));
}

export const FORMAS_FARMACEUTICAS = [
  'Sólido oral', 'Líquido oral', 'Líquido parenteral', 'Sólido parenteral', 'Semisólido cutáneo',
  'Líquido cutáneo', 'Líquido oftálmico', 'Líquido ótico', 'Líquido nasal', 'Inhalador', 'Supositorio', 'Óvulo',
];

export type Distintivo = 'electrolito' | 'altoRiesgo' | 'lasa' | null;

/** Precedencia según el manual: electrolito concentrado > alto riesgo > LASA. */
export function distintivo(p: Producto): Distintivo {
  if (p.electrolito) return 'electrolito';
  if (p.altoRiesgo) return 'altoRiesgo';
  if (p.lasa) return 'lasa';
  return null;
}

/** Colores oficiales (RGB) del manual. */
export const COLOR_NORMA = {
  altoRiesgo: 'rgb(225,112,37)',   // PANTONE 1655 CP
  electrolito: 'rgb(89,176,48)',   // PANTONE 369 CP
  lasa: 'rgb(48,127,226)',         // PANTONE 2727 C
  caducaRojo: 'rgb(229,48,31)',    // PANTONE P 46-8 C — 2 meses
  caducaAmarillo: 'rgb(255,199,44)', // PANTONE P 123 C — 4 meses
};

export interface Lote {
  id: string;
  productoId: string;
  lote: string;
  vencimiento: string;    // YYYY-MM-DD
  ubicacion: string;
  cantidad: number;
  actualizadoEn: string;
  /** false cuando el saldo llega a 0 (lote agotado). Se reactiva con una nueva entrada. */
  activo?: boolean;
}

/** Fecha usada cuando el saldo se cargó sin lote/caducidad. */
export const SIN_FECHA = '9999-12-31';
export const LOTE_POR_ASIGNAR = 'POR ASIGNAR';
export const sinFecha = (v: string) => !v || v.startsWith('9999');

export type TipoMovimiento = 'entrada' | 'salida' | 'transferencia' | 'ajuste';

export interface Movimiento {
  id: string;
  fecha: string;          // ISO
  tipo: TipoMovimiento;
  productoId: string;
  productoNombre: string;
  lote: string;
  vencimiento: string;
  ubicacion: string;
  ubicacionDestino?: string;
  cantidad: number;       // positiva; en ajustes = diferencia (con signo)
  saldo: number;          // saldo del lote (origen) tras el movimiento
  motivo: string;
  usuario: string;
}

export interface CocheItem { productoId: string; cantidadRequerida: number }

export interface RevisionCoche { fecha: string; usuario: string; observacion: string; conforme: boolean }

export interface CocheParo {
  id: string;
  nombre: string;         // también es la "ubicación" de su stock
  area: string;
  items: CocheItem[];
  ultimaRevision?: RevisionCoche;
  creadoEn: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const slug = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

export const loteDocId = (productoId: string, lote: string, ubicacion: string) =>
  `${productoId}__${slug(lote)}__${slug(ubicacion)}`;

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** Días hasta el vencimiento (negativo = vencido). */
export function diasParaVencer(vencimiento: string, hoy = new Date()): number {
  const [y, m, d] = vencimiento.split('-').map(Number);
  const v = new Date(y, (m || 1) - 1, d || 1);
  const h = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((v.getTime() - h.getTime()) / 86400000);
}

/** Semáforo alineado al manual (7.3.10): rojo ≤ 2 meses, amarillo ≤ 4 meses. */
export type Semaforo = 'vencido' | 'rojo' | 'amarillo' | 'ok';

export function semaforo(vencimiento: string): Semaforo {
  const d = diasParaVencer(vencimiento);
  if (d < 0) return 'vencido';
  if (d <= 60) return 'rojo';
  if (d <= 120) return 'amarillo';
  return 'ok';
}

export const SEMAFORO_INFO: Record<Semaforo, { label: string; cls: string }> = {
  vencido:  { label: 'Vencido',    cls: 'bg-slate-800 text-white' },
  rojo:     { label: '≤ 2 meses',  cls: 'bg-red-100 text-red-800 border border-red-200' },
  amarillo: { label: '≤ 4 meses',  cls: 'bg-yellow-100 text-yellow-800 border border-yellow-200' },
  ok:       { label: '> 4 meses',  cls: 'bg-green-100 text-green-800 border border-green-200' },
};

const MESES_TXT = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
/** "30 OCTUBRE 2019" (formato de la etiqueta CADUCA). */
export function fechaCaduca(v: string): string {
  if (sinFecha(v)) return 'SIN REGISTRAR';
  const [y, m, d] = v.split('-').map(Number);
  return `${d} ${MESES_TXT[(m || 1) - 1]} ${y}`;
}

export function fmtFecha(v: string): string {
  if (sinFecha(v)) return 'Sin registrar';
  const [y, m, d] = v.split('-');
  return `${d}/${m}/${y}`;
}

// ─── Lecturas ─────────────────────────────────────────────────────────────────

export async function invLoadProductos(): Promise<Producto[]> {
  const snap = await getDocs(collection(db, 'productos'));
  return snap.docs.map(d => d.data() as Producto).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export async function invLoadLotes(): Promise<Lote[]> {
  const snap = await getDocs(collection(db, 'lotes'));
  return snap.docs.map(d => d.data() as Lote);
}

export async function invLoadMovimientos(max = 500): Promise<Movimiento[]> {
  const snap = await getDocs(query(collection(db, 'movimientos'), orderBy('fecha', 'desc'), limit(max)));
  return snap.docs.map(d => d.data() as Movimiento);
}

export async function invLoadCoches(): Promise<CocheParo[]> {
  const snap = await getDocs(collection(db, 'cochesParo'));
  return snap.docs.map(d => d.data() as CocheParo).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

// ─── Catálogo / coches ────────────────────────────────────────────────────────

export async function invSaveProducto(p: Producto): Promise<void> {
  await setDoc(doc(db, 'productos', p.id), p);
}

export async function invDeleteProducto(id: string): Promise<void> {
  await deleteDoc(doc(db, 'productos', id));
}

export async function invSaveCoche(c: CocheParo): Promise<void> {
  // Firestore no acepta undefined
  await setDoc(doc(db, 'cochesParo', c.id), JSON.parse(JSON.stringify(c)));
}

export async function invDeleteCoche(id: string): Promise<void> {
  await deleteDoc(doc(db, 'cochesParo', id));
}

// ─── Movimientos (transaccionales: stock y kardex siempre cuadran) ────────────

interface BaseMov {
  producto: Producto;
  lote: string;
  vencimiento: string;
  ubicacion: string;
  cantidad: number;
  motivo: string;
  usuario: string;
}

export class StockError extends Error {}

/** Registra una entrada: suma al lote (lo crea si no existe). */
export async function invEntrada(m: BaseMov): Promise<void> {
  const loteId = loteDocId(m.producto.id, m.lote, m.ubicacion);
  await runTransaction(db, async tx => {
    const ref = doc(db, 'lotes', loteId);
    const snap = await tx.get(ref);
    const prev = snap.exists() ? (snap.data() as Lote) : null;
    if (prev && prev.vencimiento !== m.vencimiento && !sinFecha(prev.vencimiento)) {
      throw new StockError(`El lote ${m.lote} ya existe en ${m.ubicacion} con vencimiento ${fmtFecha(prev.vencimiento)}. Verifica la fecha.`);
    }
    const saldo = (prev?.cantidad ?? 0) + m.cantidad;
    const now = new Date().toISOString();
    tx.set(ref, {
      id: loteId, productoId: m.producto.id, lote: m.lote.trim(), vencimiento: m.vencimiento,
      ubicacion: m.ubicacion.trim(), cantidad: saldo, actualizadoEn: now, activo: saldo > 0,
    } satisfies Lote);
    const movId = newId();
    tx.set(doc(db, 'movimientos', movId), {
      id: movId, fecha: now, tipo: 'entrada', productoId: m.producto.id, productoNombre: m.producto.nombre,
      lote: m.lote.trim(), vencimiento: m.vencimiento, ubicacion: m.ubicacion.trim(),
      cantidad: m.cantidad, saldo, motivo: m.motivo, usuario: m.usuario,
    } satisfies Movimiento);
  });
}

/** Salida desde un lote existente. Falla si no hay stock suficiente. */
export async function invSalida(lote: Lote, producto: Producto, cantidad: number, motivo: string, usuario: string): Promise<void> {
  await runTransaction(db, async tx => {
    const ref = doc(db, 'lotes', lote.id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new StockError('El lote ya no existe.');
    const cur = snap.data() as Lote;
    if (cur.cantidad < cantidad) throw new StockError(`Stock insuficiente: el lote ${cur.lote} tiene ${cur.cantidad}.`);
    const saldo = cur.cantidad - cantidad;
    const now = new Date().toISOString();
    tx.update(ref, { cantidad: saldo, actualizadoEn: now, activo: saldo > 0 });
    const movId = newId();
    tx.set(doc(db, 'movimientos', movId), {
      id: movId, fecha: now, tipo: 'salida', productoId: producto.id, productoNombre: producto.nombre,
      lote: cur.lote, vencimiento: cur.vencimiento, ubicacion: cur.ubicacion,
      cantidad, saldo, motivo, usuario,
    } satisfies Movimiento);
  });
}

/** Mueve unidades de un lote a otra ubicación (p. ej. Bodega → Coche de paro). */
export async function invTransferencia(lote: Lote, producto: Producto, cantidad: number, destino: string, motivo: string, usuario: string): Promise<void> {
  const destId = loteDocId(producto.id, lote.lote, destino);
  if (destId === lote.id) throw new StockError('El destino es la misma ubicación.');
  await runTransaction(db, async tx => {
    const ref = doc(db, 'lotes', lote.id);
    const dref = doc(db, 'lotes', destId);
    const [snap, dsnap] = await Promise.all([tx.get(ref), tx.get(dref)]);
    if (!snap.exists()) throw new StockError('El lote ya no existe.');
    const cur = snap.data() as Lote;
    if (cur.cantidad < cantidad) throw new StockError(`Stock insuficiente: el lote ${cur.lote} tiene ${cur.cantidad}.`);
    const now = new Date().toISOString();
    const saldo = cur.cantidad - cantidad;
    tx.update(ref, { cantidad: saldo, actualizadoEn: now, activo: saldo > 0 });
    const destPrev = dsnap.exists() ? (dsnap.data() as Lote).cantidad : 0;
    tx.set(dref, {
      id: destId, productoId: producto.id, lote: cur.lote, vencimiento: cur.vencimiento,
      ubicacion: destino.trim(), cantidad: destPrev + cantidad, actualizadoEn: now, activo: true,
    } satisfies Lote);
    const movId = newId();
    tx.set(doc(db, 'movimientos', movId), {
      id: movId, fecha: now, tipo: 'transferencia', productoId: producto.id, productoNombre: producto.nombre,
      lote: cur.lote, vencimiento: cur.vencimiento, ubicacion: cur.ubicacion, ubicacionDestino: destino.trim(),
      cantidad, saldo, motivo, usuario,
    } satisfies Movimiento);
  });
}

/** Ajuste por conteo físico: fija la cantidad real y registra la diferencia. */
export async function invAjuste(lote: Lote, producto: Producto, nuevaCantidad: number, motivo: string, usuario: string): Promise<void> {
  await runTransaction(db, async tx => {
    const ref = doc(db, 'lotes', lote.id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new StockError('El lote ya no existe.');
    const cur = snap.data() as Lote;
    const diff = nuevaCantidad - cur.cantidad;
    if (diff === 0) throw new StockError('La cantidad es igual a la actual.');
    const now = new Date().toISOString();
    tx.update(ref, { cantidad: nuevaCantidad, actualizadoEn: now, activo: nuevaCantidad > 0 });
    const movId = newId();
    tx.set(doc(db, 'movimientos', movId), {
      id: movId, fecha: now, tipo: 'ajuste', productoId: producto.id, productoNombre: producto.nombre,
      lote: cur.lote, vencimiento: cur.vencimiento, ubicacion: cur.ubicacion,
      cantidad: diff, saldo: nuevaCantidad, motivo, usuario,
    } satisfies Movimiento);
  });
}

/** Pasa unidades del lote “POR ASIGNAR” (saldo cargado sin lote) a un lote real con su caducidad. */
export async function invAsignarLote(origen: Lote, producto: Producto, cantidad: number, lote: string, vencimiento: string, usuario: string): Promise<void> {
  const destId = loteDocId(producto.id, lote, origen.ubicacion);
  if (destId === origen.id) throw new StockError('Ingrese el número de lote real.');
  await runTransaction(db, async tx => {
    const ref = doc(db, 'lotes', origen.id);
    const dref = doc(db, 'lotes', destId);
    const [snap, dsnap] = await Promise.all([tx.get(ref), tx.get(dref)]);
    if (!snap.exists()) throw new StockError('El lote ya no existe.');
    const cur = snap.data() as Lote;
    if (cur.cantidad < cantidad) throw new StockError(`Solo hay ${cur.cantidad} por asignar.`);
    const prev = dsnap.exists() ? (dsnap.data() as Lote) : null;
    if (prev && !sinFecha(prev.vencimiento) && prev.vencimiento !== vencimiento) {
      throw new StockError(`El lote ${lote} ya existe con caducidad ${fmtFecha(prev.vencimiento)}.`);
    }
    const now = new Date().toISOString();
    const saldo = cur.cantidad - cantidad;
    tx.update(ref, { cantidad: saldo, actualizadoEn: now, activo: saldo > 0 });
    tx.set(dref, {
      id: destId, productoId: producto.id, lote: lote.trim(), vencimiento, ubicacion: origen.ubicacion,
      cantidad: (prev?.cantidad ?? 0) + cantidad, actualizadoEn: now, activo: true,
    } satisfies Lote);
    const movId = newId();
    tx.set(doc(db, 'movimientos', movId), {
      id: movId, fecha: now, tipo: 'transferencia', productoId: producto.id, productoNombre: producto.nombre,
      lote: cur.lote, vencimiento: vencimiento, ubicacion: origen.ubicacion, ubicacionDestino: `${origen.ubicacion} · lote ${lote.trim()}`,
      cantidad, saldo, motivo: 'Asignación de lote y caducidad', usuario,
    } satisfies Movimiento);
  });
}

// ─── Perchas (registro de ubicaciones físicas con código) ─────────────────────

export interface Percha {
  id: string;          // = codigo
  codigo: string;      // B-P01
  area: string;        // Bodega
  numero: number;      // 1
  niveles: number;     // 4
  descripcion: string; // "Sueros y soluciones"
  creadoEn: string;
}

/** Prefijo del área: Bodega → B, Farmacia → F, Coche de paro 1 → CP1. */
export function prefijoArea(area: string): string {
  const w = area.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().split(/\s+/).filter(x => !['DE', 'DEL', 'LA', 'EL', 'Y'].includes(x));
  if (w.length === 0) return 'X';
  return w.map(x => /^\d+$/.test(x) ? x : x[0]).join('');
}

export const codigoPercha = (prefijo: string, numero: number) => `${prefijo}-P${String(numero).padStart(2, '0')}`;
export const codigoPosicion = (pos: Posicion) => pos.nivel ? `${pos.percha}-N${pos.nivel}` : pos.percha;

export async function invLoadPerchas(): Promise<Percha[]> {
  const snap = await getDocs(collection(db, 'perchas'));
  return snap.docs.map(d => d.data() as Percha).sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
}

export async function invSavePercha(p: Percha): Promise<void> {
  await setDoc(doc(db, 'perchas', p.id), p);
}

export async function invDeletePercha(id: string): Promise<void> {
  await deleteDoc(doc(db, 'perchas', id));
}
