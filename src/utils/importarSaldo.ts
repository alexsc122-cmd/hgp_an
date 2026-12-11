import * as XLSX from 'xlsx';
import {
  Producto, Lote, FORMAS_FARMACEUTICAS, SIN_FECHA, LOTE_POR_ASIGNAR, sinFecha,
  invSaveProducto, invEntrada, invSalida, invAjuste, loteDocId,
} from './inventario';

// ─── Lectura del Excel ────────────────────────────────────────────────────────

export interface FilaSaldo {
  codigo: string;            // ITEM (código del sistema)
  nombreSistema: string;     // NOMBRE ORIGINAL (SALDO)
  nombreHomologado: string;  // NOMBRE HOMOLOGADO (FICHA TÉCNICA MSP)
  tipo: 'medicamento' | 'dispositivo' | 'otro';
  codigoFicha: string;       // CUM / CUDIM
  estado: string;            // HOMOLOGADO / NO APLICA…
  saldo: number;
  lote?: string;
  vencimiento?: string;      // YYYY-MM-DD
}

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

/** Busca la columna cuyo encabezado contiene alguna de las claves. */
function col(headers: string[], ...claves: string[]): number {
  // Las claves van en orden de prioridad (p. ej. "EN KARDEX" antes que "SALDO")
  for (const k of claves) {
    const i = headers.findIndex(h => h.includes(k) && !(k === 'SALDO' && h.includes('NOMBRE')));
    if (i >= 0) return i;
  }
  return -1;
}

function aFecha(v: unknown): string | undefined {
  if (v == null || v === '') return undefined;
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  }
  const t = String(v).trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[/-](\d{4})$/);           // MM/AAAA → último día del mes
  if (m) { const y = +m[2], mo = +m[1]; const last = new Date(y, mo, 0).getDate(); return `${y}-${String(mo).padStart(2, '0')}-${last}`; }
  return undefined;
}

export async function leerExcelSaldo(file: File): Promise<{ filas: FilaSaldo[]; avisos: string[] }> {
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  const avisos: string[] = [];
  // Primera hoja que tenga una fila de encabezado con "ITEM" o "CODIGO"
  for (const nombre of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nombre], { header: 1, defval: '', raw: true });
    const hi = aoa.findIndex(r => r.some(c => ['ITEM', 'CODIGO', 'CODIGO ITEM'].includes(norm(c))));
    if (hi < 0) continue;
    const H = aoa[hi].map(norm);
    const c = {
      codigo: H.findIndex(h => h === 'ITEM' || h === 'CODIGO' || h === 'CODIGO ITEM'),
      original: col(H, 'NOMBRE ORIGINAL', 'NOMBRE SISTEMA', 'DESCRIPCION'),
      homologado: col(H, 'HOMOLOGADO (FICHA', 'NOMBRE HOMOLOGADO'),
      tipo: H.findIndex(h => h === 'TIPO'),
      ficha: col(H, 'CODIGO FICHA', 'CUM', 'CUDIM'),
      estado: H.findIndex(h => h === 'ESTADO'),
      saldo: col(H, 'EN KARDEX', 'SALDO', 'CANTIDAD', 'STOCK'),
      lote: H.findIndex(h => h === 'LOTE' || h.startsWith('LOTE ') || h === 'N LOTE' || h === 'NUMERO DE LOTE'),
      venc: col(H, 'VENCIMIENTO', 'CADUCIDAD', 'F. CAD', 'EXPIRA'),
    };
    if (c.codigo < 0 || c.saldo < 0 || (c.original < 0 && c.homologado < 0)) {
      avisos.push(`Hoja "${nombre}": faltan columnas obligatorias (ITEM, nombre y saldo).`);
      continue;
    }
    if (c.lote < 0) avisos.push('El archivo no trae columna de LOTE: el saldo se cargará en un lote “POR ASIGNAR” hasta que registre el lote real.');
    if (c.venc < 0) avisos.push('El archivo no trae FECHA DE CADUCIDAD: esos lotes quedarán “Sin registrar”.');

    const filas: FilaSaldo[] = [];
    for (const r of aoa.slice(hi + 1)) {
      const codigo = String(r[c.codigo] ?? '').trim();
      if (!codigo) continue;
      const tipoTxt = c.tipo >= 0 ? norm(r[c.tipo]) : '';
      const saldo = Number(String(r[c.saldo] ?? '').toString().replace(',', '.'));
      filas.push({
        codigo,
        nombreSistema: c.original >= 0 ? String(r[c.original] ?? '').trim() : '',
        nombreHomologado: c.homologado >= 0 ? String(r[c.homologado] ?? '').trim() : '',
        tipo: tipoTxt.startsWith('MEDICAMENTO') ? 'medicamento' : tipoTxt.startsWith('DISPOSITIVO') ? 'dispositivo' : 'otro',
        codigoFicha: c.ficha >= 0 ? String(r[c.ficha] ?? '').trim() : '',
        estado: c.estado >= 0 ? norm(r[c.estado]) : '',
        saldo: Number.isFinite(saldo) ? Math.max(0, Math.round(saldo)) : 0,
        lote: c.lote >= 0 ? String(r[c.lote] ?? '').trim() || undefined : undefined,
        vencimiento: c.venc >= 0 ? aFecha(r[c.venc]) : undefined,
      });
    }
    return { filas, avisos };
  }
  throw new Error('No se encontró una hoja con la columna ITEM / CÓDIGO.');
}

// ─── Derivar datos de la ficha MSP ────────────────────────────────────────────

/** Del nombre homologado “Ácido fólico Sólido oral 5 mg Caja x …” separa nombre, forma, concentración y presentación. */
export function descomponerHomologado(txt: string, tipo: FilaSaldo['tipo']) {
  if (tipo !== 'medicamento') return { nombre: txt, forma: '', concentracion: '', presentacion: '' };
  const low = txt.toLowerCase();
  const forma = FORMAS_FARMACEUTICAS.find(f => low.includes(f.toLowerCase()));
  if (!forma) return { nombre: txt, forma: '', concentracion: '', presentacion: '' };
  const i = low.indexOf(forma.toLowerCase());
  const nombre = txt.slice(0, i).trim();
  const resto = txt.slice(i + forma.length).trim();
  const j = resto.search(/\b(Caja|Frasco|Envase|Funda|Tubo|Sobre|Bolsa|Blíster|Ampolla|Vial)\b/i);
  return {
    nombre: nombre || txt,
    forma,
    concentracion: (j >= 0 ? resto.slice(0, j) : resto).trim(),
    presentacion: j >= 0 ? resto.slice(j).trim() : '',
  };
}

/** Los primeros 7 caracteres del CUM son el código ATC (B01AC06SOR083X0 → B01AC06). */
export const atcDesdeCUM = (cum: string) => cum.match(/^[A-Z]\d{2}[A-Z]{2}\d{2}/)?.[0] ?? '';

export const idProductoDesdeCodigo = (codigo: string) => `item-${codigo.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`;

// ─── Plan de conciliación ─────────────────────────────────────────────────────

export type AccionLinea =
  | { tipo: 'sumar'; cantidad: number; lote: string; vencimiento: string }
  | { tipo: 'restar'; lotes: { lote: Lote; cantidad: number }[] }
  | { tipo: 'fijar'; lote: Lote; nueva: number }
  | { tipo: 'igual' };

export interface LineaPlan {
  fila: FilaSaldo;
  producto: Producto;
  nuevo: boolean;
  stockActual: number;
  acciones: AccionLinea[];
  omitido?: string;
}

export function planificarCarga(filas: FilaSaldo[], productos: Producto[], lotes: Lote[], ubicacion: string, excluirNoAplica: boolean): LineaPlan[] {
  const porCodigo = new Map(productos.filter(p => p.codigo).map(p => [p.codigo!.toUpperCase(), p]));
  // Agrupar filas por código (un ítem puede venir en varias filas si trae varios lotes)
  const grupos = new Map<string, FilaSaldo[]>();
  filas.forEach(f => grupos.set(f.codigo.toUpperCase(), [...(grupos.get(f.codigo.toUpperCase()) ?? []), f]));

  const plan: LineaPlan[] = [];
  grupos.forEach((fs, cod) => {
    const f0 = fs[0];
    const existente = porCodigo.get(cod);
    const d = descomponerHomologado(f0.nombreHomologado || f0.nombreSistema, f0.tipo);
    const producto: Producto = existente
      ? { ...existente, nombreOriginal: f0.nombreSistema || existente.nombreOriginal, codigoFicha: f0.codigoFicha || existente.codigoFicha, tipo: f0.tipo }
      : {
          id: idProductoDesdeCodigo(cod), codigo: f0.codigo, nombre: d.nombre, nombreOriginal: f0.nombreSistema,
          codigoFicha: f0.codigoFicha, tipo: f0.tipo, concentracion: d.concentracion, formaFarmaceutica: d.forma,
          presentacion: d.presentacion, envasePrimario: '', codigoATC: f0.tipo === 'medicamento' ? atcDesdeCUM(f0.codigoFicha) : '',
          unidad: 'unidades', stockMinimo: 0, activo: true, creadoEn: new Date().toISOString(),
          altoRiesgo: false, lasa: false, electrolito: false,
        };

    if (excluirNoAplica && fs.every(f => f.estado === 'NO APLICA')) {
      plan.push({ fila: f0, producto, nuevo: !existente, stockActual: 0, acciones: [], omitido: 'NO APLICA (suministro general)' });
      return;
    }

    const lotesProd = lotes.filter(l => l.productoId === producto.id && l.ubicacion === ubicacion);
    const stockActual = lotesProd.reduce((s, l) => s + l.cantidad, 0);
    const acciones: AccionLinea[] = [];
    const conLote = fs.some(f => f.lote);

    if (conLote) {
      // Saldo por lote: cada fila fija la cantidad de su lote; lotes no listados → 0
      const listados = new Set<string>();
      fs.forEach(f => {
        const loteNum = f.lote || LOTE_POR_ASIGNAR;
        const id = loteDocId(producto.id, loteNum, ubicacion);
        listados.add(id);
        const actual = lotesProd.find(l => l.id === id);
        if (!actual) { if (f.saldo > 0) acciones.push({ tipo: 'sumar', cantidad: f.saldo, lote: loteNum, vencimiento: f.vencimiento || SIN_FECHA }); }
        else if (actual.cantidad !== f.saldo) acciones.push({ tipo: 'fijar', lote: actual, nueva: f.saldo });
      });
      lotesProd.filter(l => !listados.has(l.id) && l.cantidad > 0).forEach(l => acciones.push({ tipo: 'fijar', lote: l, nueva: 0 }));
    } else {
      // Saldo total: la diferencia se suma al lote POR ASIGNAR o se descuenta FEFO
      const objetivo = fs.reduce((s, f) => s + f.saldo, 0);
      const diff = objetivo - stockActual;
      if (diff > 0) acciones.push({ tipo: 'sumar', cantidad: diff, lote: LOTE_POR_ASIGNAR, vencimiento: SIN_FECHA });
      if (diff < 0) {
        let falta = -diff;
        const orden = lotesProd.filter(l => l.cantidad > 0).sort((a, b) =>
          (sinFecha(a.vencimiento) ? 1 : 0) - (sinFecha(b.vencimiento) ? 1 : 0) || a.vencimiento.localeCompare(b.vencimiento));
        const quitar: { lote: Lote; cantidad: number }[] = [];
        for (const l of orden) { if (falta <= 0) break; const q = Math.min(falta, l.cantidad); quitar.push({ lote: l, cantidad: q }); falta -= q; }
        acciones.push({ tipo: 'restar', lotes: quitar });
      }
    }
    if (acciones.length === 0) acciones.push({ tipo: 'igual' });
    plan.push({ fila: f0, producto, nuevo: !existente, stockActual, acciones });
  });
  return plan.sort((a, b) => a.producto.nombre.localeCompare(b.producto.nombre));
}

export async function aplicarCarga(plan: LineaPlan[], ubicacion: string, usuario: string, onProgreso: (hecho: number, total: number) => void): Promise<{ ok: number; errores: string[] }> {
  const validas = plan.filter(l => !l.omitido);
  const errores: string[] = [];
  let ok = 0;
  const motivo = 'Carga de saldo (archivo)';
  for (let i = 0; i < validas.length; i++) {
    const { producto, acciones, nuevo, fila } = validas[i];
    try {
      if (nuevo || acciones.some(a => a.tipo !== 'igual')) await invSaveProducto(JSON.parse(JSON.stringify(producto)));
      for (const a of acciones) {
        if (a.tipo === 'sumar') await invEntrada({ producto, lote: a.lote, vencimiento: a.vencimiento, ubicacion, cantidad: a.cantidad, motivo, usuario });
        if (a.tipo === 'restar') for (const r of a.lotes) await invSalida(r.lote, producto, r.cantidad, motivo, usuario);
        if (a.tipo === 'fijar') await invAjuste(a.lote, producto, a.nueva, motivo, usuario);
      }
      ok++;
    } catch (e) {
      errores.push(`${fila.codigo}: ${e instanceof Error ? e.message : 'error'}`);
    }
    onProgreso(i + 1, validas.length);
  }
  return { ok, errores };
}
