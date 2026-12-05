import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Package, RefreshCw, ShoppingBag, TrendingUp } from 'lucide-react';
import { api, ES_MODO_DEMO, ES_SUPABASE_AUTH } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatearMoneda } from '../utils/igv';
import { fetchSupabaseDashboard, type SupabaseDashboard } from '../api/supabaseDashboard';

const fecha = (v: string) => new Date(v + 'T12:00:00').toLocaleDateString('es-PE', { timeZone: 'America/Lima' });

function Indicador({ titulo, valor, detalle, icono: Icono, color = 'blue' }: { titulo: string; valor: string; detalle: string; icono: any; color?: string }) {
  const colores: Record<string,string> = { blue:'bg-blue-50 text-blue-700', green:'bg-green-50 text-green-700', amber:'bg-amber-50 text-amber-700', purple:'bg-purple-50 text-purple-700' };
  return <div className="card p-4 sm:p-5 flex items-start gap-3"><div className={'rounded-xl p-3 ' + colores[color]}><Icono size={22}/></div><div className="min-w-0"><div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{titulo}</div><div className="mt-1 text-xl sm:text-2xl font-bold text-gray-900">{valor}</div><div className="mt-1 text-xs text-gray-500">{detalle}</div></div></div>;
}

export default function Dashboard() {
  const { usuario } = useAuth();
  const [data,setData] = useState<SupabaseDashboard|null>(null);
  const [cargando,setCargando] = useState(false);
  const [error,setError] = useState('');
  const cargar = useCallback(async () => {
    if (ES_MODO_DEMO || usuario?.rol !== 'ADMIN' || !usuario?.sucursalId) return;
    setCargando(true); setError('');
    try {
      const result = ES_SUPABASE_AUTH
        ? await fetchSupabaseDashboard()
        : (await api.get('/gastos/reportes/dashboard-gerencial')).data as SupabaseDashboard;
      setData(result);
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'No se pudo cargar el dashboard. Verifica tu conexión y los permisos de Staging.');
    } finally { setCargando(false); }
  },[usuario?.rol,usuario?.sucursalId]);
  useEffect(()=>{ void cargar(); },[cargar]);

  if (ES_MODO_DEMO) return <div className="space-y-3"><h2 className="text-xl font-bold text-primario-700">Dashboard gerencial</h2><div className="card p-5 text-sm text-gray-600">El modo demostración no representa información contable ni inventario real.</div></div>;
  if (usuario?.rol !== 'ADMIN') return <div className="card p-5"><h2 className="text-xl font-bold text-primario-700">Dashboard</h2><p className="mt-2 text-sm text-gray-600">Los indicadores gerenciales están disponibles para el administrador.</p></div>;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold text-primario-700">Dashboard gerencial</h2><p className="text-sm text-gray-500">Resumen de tus sucursales autorizadas · {data?.periodo.fecha ? fecha(data.periodo.fecha) : ''}</p></div><button onClick={()=>void cargar()} disabled={cargando} className="btn-secundario inline-flex items-center gap-2"><RefreshCw size={15} className={cargando?'animate-spin':''}/> Actualizar</button></div>
    {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</div>}
    {cargando && !data ? <div className="card p-8 text-center text-sm text-gray-500">Cargando indicadores gerenciales…</div> : data && <>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        <Indicador titulo="Ventas de hoy" valor={formatearMoneda(data.ventas.ventasHoy)} detalle={data.ventas.operacionesHoy + ' operaciones'} icono={ShoppingBag} color="blue"/>
        <Indicador titulo="Ventas del mes" valor={formatearMoneda(data.ventas.ventasMes)} detalle={data.ventas.operacionesMes + ' operaciones'} icono={TrendingUp} color="green"/>
        <Indicador titulo="Productos activos" valor={String(data.productos.registrados)} detalle="Registrados en tu empresa" icono={Package} color="purple"/>
        <Indicador titulo="Existencias" valor={Number(data.inventario.existencias).toLocaleString('es-PE')} detalle="Unidades en sucursales autorizadas" icono={Package} color="blue"/>
        <Indicador titulo="Alertas de stock" valor={String(data.inventario.alertas)} detalle="Productos o variantes bajo mínimo" icono={AlertTriangle} color={data.inventario.alertas ? 'amber' : 'green'}/>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="card p-4"><h3 className="font-semibold text-primario-700 mb-3">Ingresos · últimos 7 días</h3>{!data.tendencias.ventasDiarias.length?<p className="text-sm text-gray-400">Sin ingresos en el periodo.</p>:<div className="space-y-2">{data.tendencias.ventasDiarias.map(d=>{const max=Math.max(1,...data.tendencias.ventasDiarias.map(x=>Number(x.ventas)));return <div key={d.fecha}><div className="flex justify-between text-xs mb-1"><span>{fecha(d.fecha)}</span><strong>{formatearMoneda(d.ventas)}</strong></div><div className="h-2 rounded-full bg-gray-100 overflow-hidden"><div className="h-full bg-primario-500 rounded-full" style={{width:(Number(d.ventas)/max*100)+'%'}}/></div></div>})}</div>}</section>
        <section className="card p-4"><h3 className="font-semibold text-primario-700 mb-3">Ingresos · últimos 6 meses</h3>{!data.tendencias.ventasMensuales.length?<p className="text-sm text-gray-400">Sin ingresos en el periodo.</p>:<div className="space-y-2">{data.tendencias.ventasMensuales.map(d=>{const max=Math.max(1,...data.tendencias.ventasMensuales.map(x=>Number(x.ventas)));return <div key={d.periodo}><div className="flex justify-between text-xs mb-1"><span>{d.periodo}</span><strong>{formatearMoneda(d.ventas)}</strong></div><div className="h-2 rounded-full bg-gray-100 overflow-hidden"><div className="h-full bg-green-500 rounded-full" style={{width:(Number(d.ventas)/max*100)+'%'}}/></div></div>})}</div>}</section>
      </div>
      <section className="card p-4"><h3 className="font-semibold text-primario-700 mb-3">Inventario bajo mínimo</h3>{!data.inventario.stockBajo.length?<p className="text-sm text-green-700">No hay alertas de inventario en tus sucursales autorizadas.</p>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-gray-500 border-b"><th className="py-2 text-left">Producto</th><th className="py-2 text-left">Sucursal</th><th className="py-2 text-right">Stock</th><th className="py-2 text-right">Mínimo</th></tr></thead><tbody className="divide-y">{data.inventario.stockBajo.map((p,i)=><tr key={p.tipo + '-' + p.sucursalId + '-' + p.productoId + '-' + i}><td className="py-2 pr-2"><div className="font-medium">{p.nombre}</div><div className="text-xs text-gray-400">{p.codigo}</div></td><td className="py-2">{p.sucursalNombre}</td><td className="py-2 text-right text-red-700">{Number(p.stock).toLocaleString('es-PE')}</td><td className="py-2 text-right">{Number(p.stockMinimo).toLocaleString('es-PE')}</td></tr>)}</tbody></table></div>}</section>
      <section className="card p-4"><h3 className="font-semibold text-primario-700 mb-3">Sucursales autorizadas · mes actual</h3>{!data.sucursales.length?<p className="text-sm text-gray-400">No hay sucursales autorizadas para mostrar.</p>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-gray-500 border-b"><th className="py-2 text-left">Sucursal</th><th className="py-2 text-right">Ventas</th><th className="py-2 text-right">Operaciones</th><th className="py-2 text-right">Existencias</th><th className="py-2 text-right">Alertas</th></tr></thead><tbody className="divide-y">{data.sucursales.map(s=><tr key={s.id}><td className="py-2 font-medium">{s.nombre}</td><td className="py-2 text-right">{formatearMoneda(s.ventasMes)}</td><td className="py-2 text-right">{s.operacionesMes}</td><td className="py-2 text-right">{Number(s.existencias).toLocaleString('es-PE')}</td><td className="py-2 text-right">{s.alertas}</td></tr>)}</tbody></table></div>}</section>
    </>}
  </div>;
}
