import { useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import { useAuth } from '../../context/AuthContext';
import { iniciarSyncListener } from '../../api/syncQueue';
import { useEffect } from 'react';
import toast from 'react-hot-toast';

// Layout principal: sidebar + header + contenido.
// Si no hay usuario autenticado, redirige a /login.
export default function Layout() {
  const { usuario, loading } = useAuth();
  const [sidebarAbierto, setSidebarAbierto] = useState(false);

  useEffect(() => {
    iniciarSyncListener((res) => {
      if (res.ventas > 0 || res.docs > 0) {
        toast.success(`Sincronizados: ${res.ventas} ventas, ${res.docs} comprobantes`);
      }
      if (res.requierenRevision > 0) {
        toast.error(`${res.requierenRevision} elemento(s) offline fueron rechazados por el servidor y requieren revisión antes de reenviar.`);
      }
    });
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-primario-600 font-semibold">Cargando Mi Carrito POS...</div>
      </div>
    );
  }

  if (!usuario) return <Navigate to="/login" replace />;

  return (
    <div className="pos-app-shell flex h-screen h-dvh min-h-0 overflow-hidden bg-gray-50">
      <Sidebar abierto={sidebarAbierto} alCerrar={() => setSidebarAbierto(false)} />
      <div className="pos-workspace flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <Header alToggleSidebar={() => setSidebarAbierto((v) => !v)} />
        <main className="pos-content min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
