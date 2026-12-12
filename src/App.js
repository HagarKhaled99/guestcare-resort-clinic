import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import './App.css';

import { getCurrentUser, hasRole, homePathFor } from './utils/auth';
import { loadClinicSettings } from './utils/clinicSettings';
import Layout from './components/Layout/Layout';

// ---- Hagar ----
import Login from './pages/Login/Login';
import Dashboard from './pages/Dashboard/Dashboard';
import PatientPortal from './pages/PatientPortal/PatientPortal';
import ChangePassword from './pages/Account/ChangePassword';

// ---- Menna ----
import Patients from './pages/Patients/Patients';
import Encounter from './pages/Encounter/Encounter';

// ---- Salma ----
import Medications from './pages/Medications/Medications';
import Emergency from './pages/Emergency/Emergency';

// ---- Marvey ----
import Statistics from './pages/Statistics/Statistics';
import PatientIntakeForm from './pages/PatientIntakeForm/PatientIntakeForm';

// ---- Ahmed ----
import FollowUps from './pages/FollowUps/FollowUps';
import Interpreter from './pages/Interpreter/Interpreter';
import HotelFrontDesk from './pages/Hotel/HotelFrontDesk';

const STAFF = ['doctor', 'nurse'];

// Any page inside this wrapper needs the user to be logged in.
// After a password reset by the clinic the user must first choose a new password.
function ProtectedRoute({ children }) {
  const location = useLocation();
  const user = getCurrentUser();
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return children;
}

// Only users with one of these roles may open the page; others go to their own home page.
// (A patient who types /patients in the address bar lands on the portal.)
function RoleRoute({ roles, children }) {
  return hasRole(...roles) ? children : <Navigate to={homePathFor(getCurrentUser()?.role)} replace />;
}

const only = (roles, page) => <RoleRoute roles={roles}>{page}</RoleRoute>;

function App() {
  // working hours + the doctor's phone (emergency button): needed on every page, also before login
  useEffect(() => {
    loadClinicSettings();
  }, []);
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        {/* The hotel's system (demo): own sign-in, no clinic sidebar */}
        <Route path="/hotel" element={<HotelFrontDesk />} />

        {/* All pages below share the Sidebar + Top bar (Layout) */}
        <Route
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={only(STAFF, <Dashboard />)} />
          <Route path="/portal" element={only(['patient'], <PatientPortal />)} />
          <Route path="/patients" element={only(STAFF, <Patients />)} />
          <Route path="/encounter" element={only(STAFF, <Encounter />)} />
          <Route path="/follow-ups" element={only(STAFF, <FollowUps />)} />
          <Route path="/medications" element={only(STAFF, <Medications />)} />
          <Route path="/emergency" element={<Emergency />} />
          <Route path="/change-password" element={<ChangePassword />} />
          <Route path="/statistics" element={only(['doctor'], <Statistics />)} />
          <Route path="/patient-intake" element={only(STAFF, <PatientIntakeForm />)} />
          <Route path="/sila" element={only(STAFF, <Interpreter />)} />
          <Route path="/interpreter" element={<Navigate to={`/sila${window.location.search}`} replace />} />
        </Route>

        {/* Anything else → the user's home page (or login if not logged in) */}
        <Route path="*" element={<Navigate to={homePathFor(getCurrentUser()?.role)} replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
