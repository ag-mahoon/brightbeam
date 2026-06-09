import { BrowserRouter, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import UploadPage from './pages/UploadPage';
import SummaryPage from './pages/SummaryPage';
import DashboardPage from './pages/DashboardPage';
import './App.css';

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-layout">
        <header className="app-header">
          <div className="header-inner">
            <span className="brand">
              <span className="brand-icon">◎</span> Brightbeam
            </span>
            <nav className="nav">
              <NavLink to="/" end className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
                Summarise
              </NavLink>
              <NavLink to="/dashboard" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
                Dashboard
              </NavLink>
            </nav>
          </div>
        </header>

        <main className="app-main">
          <Routes>
            <Route path="/" element={<UploadPage />} />
            <Route path="/summary/:id" element={<SummaryPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <footer className="app-footer">
          <span>Brightbeam Insurance &copy; {new Date().getFullYear()}</span>
        </footer>
      </div>
    </BrowserRouter>
  );
}
