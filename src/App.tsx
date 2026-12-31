import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { EmptyState, Spinner } from './components/ui';
import { canAccess, type Module } from './config/permissions';
import LoginPage from './pages/Login';
import Dashboard from './pages/Dashboard';
import ClientsPage from './pages/Clients';
import ClientDetailPage from './pages/ClientDetail';
import EquipmentPage from './pages/Equipment';
import EquipmentDetailPage from './pages/EquipmentDetail';
import MaintenancePage from './pages/Maintenance';
import WorkOrdersPage from './pages/WorkOrders';
import WorkOrderFormPage from './pages/WorkOrderForm';
import WorkOrderDetailPage from './pages/WorkOrderDetail';
import QuotesPage from './pages/Quotes';
import QuoteFormPage from './pages/QuoteForm';
import QuoteDetailPage from './pages/QuoteDetail';
import InvoicesPage from './pages/Invoices';
import InvoiceFormPage from './pages/InvoiceForm';
import InvoiceDetailPage from './pages/InvoiceDetail';
import ReceivablesPage from './pages/Receivables';
import NcfPage from './pages/NcfSequences';
import InventoryPage from './pages/Inventory';
import ReportsPage from './pages/Reports';
import SettingsPage from './pages/Settings';

function Guard({ module, children }: { module: Module; children: ReactNode }) {
  const { profile } = useAuth();
  if (!canAccess(profile?.role, module)) {
    return (
      <EmptyState title="Acceso restringido" icon={ShieldAlert}>
        Su rol no tiene permiso para este módulo.
      </EmptyState>
    );
  }
  return <>{children}</>;
}

export default function App() {
  const { profile, loading } = useAuth();
  if (loading) return <div className="flex min-h-screen items-center justify-center bg-navy-900"><Spinner label="Iniciando…" /></div>;
  if (!profile) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Guard module="dashboard"><Dashboard /></Guard>} />
        <Route path="clientes" element={<Guard module="clients"><ClientsPage /></Guard>} />
        <Route path="clientes/:id" element={<Guard module="clients"><ClientDetailPage /></Guard>} />
        <Route path="equipos" element={<Guard module="equipment"><EquipmentPage /></Guard>} />
        <Route path="equipos/:id" element={<Guard module="equipment"><EquipmentDetailPage /></Guard>} />
        <Route path="mantenimiento" element={<Guard module="maintenance"><MaintenancePage /></Guard>} />
        <Route path="ordenes" element={<Guard module="workOrders"><WorkOrdersPage /></Guard>} />
        <Route path="ordenes/nueva" element={<Guard module="workOrders"><WorkOrderFormPage /></Guard>} />
        <Route path="ordenes/:id" element={<Guard module="workOrders"><WorkOrderDetailPage /></Guard>} />
        <Route path="ordenes/:id/editar" element={<Guard module="workOrders"><WorkOrderFormPage /></Guard>} />
        <Route path="cotizaciones" element={<Guard module="quotes"><QuotesPage /></Guard>} />
        <Route path="cotizaciones/nueva" element={<Guard module="quotes"><QuoteFormPage /></Guard>} />
        <Route path="cotizaciones/:id" element={<Guard module="quotes"><QuoteDetailPage /></Guard>} />
        <Route path="cotizaciones/:id/editar" element={<Guard module="quotes"><QuoteFormPage /></Guard>} />
        <Route path="facturas" element={<Guard module="invoices"><InvoicesPage /></Guard>} />
        <Route path="facturas/nueva" element={<Guard module="invoices"><InvoiceFormPage /></Guard>} />
        <Route path="facturas/:id" element={<Guard module="invoices"><InvoiceDetailPage /></Guard>} />
        <Route path="cobros" element={<Guard module="receivables"><ReceivablesPage /></Guard>} />
        <Route path="ncf" element={<Guard module="ncf"><NcfPage /></Guard>} />
        <Route path="inventario" element={<Guard module="inventory"><InventoryPage /></Guard>} />
        <Route path="reportes" element={<Guard module="reports"><ReportsPage /></Guard>} />
        <Route path="configuracion" element={<Guard module="settings"><SettingsPage /></Guard>} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<EmptyState title="Página no encontrada" />} />
      </Route>
    </Routes>
  );
}
