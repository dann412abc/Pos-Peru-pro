import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/layout/Layout';

const Login = lazy(() => import('./pages/Login'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const VentaRapida = lazy(() => import('./pages/VentaRapida'));
const Productos = lazy(() => import('./pages/Productos'));
const Clientes = lazy(() => import('./pages/Clientes'));
const Ventas = lazy(() => import('./pages/Ventas'));
const FacturacionElectronica = lazy(() => import('./pages/FacturacionElectronica'));
const CierreCaja = lazy(() => import('./pages/CierreCaja'));
const Reportes = lazy(() => import('./pages/Reportes'));
const Configuracion = lazy(() => import('./pages/Configuracion'));
const Compras = lazy(() => import('./pages/Compras'));
const Cobranzas = lazy(() => import('./pages/Cobranzas'));
const Devoluciones = lazy(() => import('./pages/Devoluciones'));
const Gastos = lazy(() => import('./pages/Gastos'));
const InventarioInteligente = lazy(() => import('./pages/InventarioInteligente'));
const Vencimientos = lazy(() => import('./pages/Vencimientos'));
const Mermas = lazy(() => import('./pages/Mermas'));
const ConteoFisico = lazy(() => import('./pages/ConteoFisico'));
const AlertasOperativas = lazy(() => import('./pages/AlertasOperativas'));

// Definición de rutas de Mi Carrito POS.
// Rutas protegidas dentro de <Layout> (verifica autenticación).
export default function App() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-slate-600" role="status">
          Cargando sección…
        </div>
      }
    >
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<Layout />}>
          <Route path="/" element={<Navigate to="/venta-rapida" replace />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/alertas" element={<AlertasOperativas />} />
          <Route path="/venta-rapida" element={<VentaRapida />} />
          <Route path="/productos" element={<Productos />} />
          <Route path="/compras" element={<Compras />} />
          <Route path="/clientes" element={<Clientes />} />
          <Route path="/cobranzas" element={<Cobranzas />} />
          <Route path="/devoluciones" element={<Devoluciones />} />
          <Route path="/ventas" element={<Ventas />} />
          <Route path="/facturacion-electronica" element={<FacturacionElectronica />} />
          <Route path="/cierre-caja" element={<CierreCaja />} />
          <Route path="/reportes" element={<Reportes />} />
          <Route path="/gastos" element={<Gastos />} />
          <Route path="/inventario-inteligente" element={<InventarioInteligente />} />
          <Route path="/inventario/vencimientos" element={<Vencimientos />} />
          <Route path="/inventario/mermas" element={<Mermas />} />
          <Route path="/inventario/conteo-fisico" element={<ConteoFisico />} />
          <Route path="/configuracion" element={<Configuracion />} />
        </Route>
        <Route path="*" element={<Navigate to="/venta-rapida" replace />} />
      </Routes>
    </Suspense>
  );
}
