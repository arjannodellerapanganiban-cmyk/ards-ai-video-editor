import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import './index.css';
import { AppProvider, useApp } from './lib/store.jsx';
import { ROUTES } from './lib/routes.js';
import Layout from './components/Layout.jsx';
import { Toasts } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import Overview from './pages/Overview.jsx';
import ModulePage from './pages/ModulePage.jsx';
import ActivityLog from './pages/ActivityLog.jsx';
import Users from './pages/Users.jsx';
import Playbook from './pages/Playbook.jsx';
import { SizeChartsOverview, SizeChartsProducts, SupplierCharts, SizeChartRules } from './pages/SizeCharts.jsx';

function App() {
  const { auth, loaded, toasts, can } = useApp();
  if (auth.loading) return null;
  return (
    <>
      {!auth.user ? <Login /> : !loaded ? <div className="h-full grid place-items-center text-sm text-ink-3">Loading…</div> : (
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Overview />} />
            {Object.entries(ROUTES).map(([e, path]) => <Route key={e} path={path} element={<ModulePage entity={e} />} />)}
            <Route path="/size-charts" element={<SizeChartsOverview />} />
            <Route path="/size-charts/products" element={<SizeChartsProducts />} />
            <Route path="/size-charts/supplier" element={<SupplierCharts />} />
            <Route path="/size-charts/rules" element={<SizeChartRules />} />
            <Route path="/activity" element={<ActivityLog />} />
            <Route path="/playbook" element={<Playbook />} />
            {can('manage_users') && <Route path="/users" element={<Users />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      )}
      <Toasts toasts={toasts} />
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProvider><App /></AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
