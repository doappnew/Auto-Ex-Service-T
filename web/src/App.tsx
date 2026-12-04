import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { useAuth } from './lib/auth';
import Admin from './pages/Admin';
import AdminRequest from './pages/AdminRequest';
import AdminAccounting from './pages/AdminAccounting';
import AdminCompany from './pages/AdminCompany';
import AdminServiceEdit from './pages/AdminServiceEdit';
import AdminServices from './pages/AdminServices';
import AdminTests from './pages/AdminTests';
import Home from './pages/Home';
import { Conditions, Confidentialite } from './pages/Legal';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';
import RequestDetail from './pages/RequestDetail';
import RequestForm from './pages/RequestForm';
import Requests from './pages/Requests';
import Services from './pages/Services';
import Welcome from './pages/Welcome';

export default function App() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  // Pages publiques : visibles sans connexion, avant tout test « !user ».
  if (pathname === '/conditions') return <Conditions />;
  if (pathname === '/confidentialite') return <Confidentialite />;
  if (loading) return <div className="p-8 text-center text-steel-400">Chargement…</div>;
  if (!user) return <Welcome />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/services" element={<Services />} />
        <Route path="/demandes" element={<Requests />} />
        <Route path="/profil" element={<Profile />} />
        <Route path="/demande/nouvelle" element={<RequestForm />} />
        <Route path="/demandes/:id" element={<RequestDetail />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/admin" element={user.role === 'admin' ? <Admin /> : <Navigate to="/" />} />
        <Route path="/admin/tests" element={user.role === 'admin' ? <AdminTests /> : <Navigate to="/" />} />
        <Route path="/admin/comptabilite" element={user.role === 'admin' ? <AdminAccounting /> : <Navigate to="/" />} />
        <Route path="/admin/services" element={user.role === 'admin' ? <AdminServices /> : <Navigate to="/" />} />
        <Route path="/admin/services/:id" element={user.role === 'admin' ? <AdminServiceEdit /> : <Navigate to="/" />} />
        <Route path="/admin/profil-entreprise" element={user.role === 'admin' ? <AdminCompany /> : <Navigate to="/" />} />
        <Route path="/admin/demandes/:id" element={user.role === 'admin' ? <AdminRequest /> : <Navigate to="/" />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  );
}
