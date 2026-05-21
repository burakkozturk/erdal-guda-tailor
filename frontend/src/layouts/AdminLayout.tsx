import { Outlet } from 'react-router-dom';
import { Sidebar } from '../components/Sidebar';
import { Topbar } from '../components/Topbar';

export function AdminLayout() {
  return (
    <div
      className="admin-shell"
      data-theme="admin"
      style={{ background: 'var(--bg)', minHeight: '100vh', color: 'var(--text-primary)' }}
    >
      <Sidebar />
      <div className="workspace">
        <Topbar />
        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
