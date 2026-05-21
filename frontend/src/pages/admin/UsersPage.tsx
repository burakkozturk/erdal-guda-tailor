import { useEffect, useState } from 'react';
import { getUsers, resetUserPassword } from '../../api/userApi';
import type { UserResponse } from '../../types/auth';

export function UsersPage() {
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [resettingUserId, setResettingUserId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadUsers() {
    setIsLoading(true);
    setError(null);

    try {
      setUsers(await getUsers());
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Kullanıcılar yüklenemedi.');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
  }, []);

  async function handleReset(user: UserResponse) {
    const confirmed = window.confirm('Bu kullanıcının şifresi erdalguda123 olarak sıfırlanacak. Emin misiniz?');

    if (!confirmed) {
      return;
    }

    setResettingUserId(user.id);
    setError(null);
    setSuccess(null);

    try {
      await resetUserPassword(user.id);
      setSuccess(`${user.fullName} için şifre sıfırlandı.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Şifre sıfırlanamadı.');
    } finally {
      setResettingUserId(null);
    }
  }

  return (
    <section className="users-page">
      <div className="page-header">
        <div className="section-heading">
          <span className="eyebrow">Yönetici işlemleri</span>
          <h2>Kullanıcılar</h2>
          <p>Aktif panel kullanıcılarını görüntüleyin ve gerekli durumlarda şifrelerini sıfırlayın.</p>
        </div>
      </div>

      <div className="surface-card table-card users-table-card">
        <div className="section-header table-card-header">
          <div>
            <span className="eyebrow">Kullanıcı listesi</span>
            <h2>Aktif Kullanıcılar</h2>
          </div>
          <span className="count-badge">{users.length} kullanıcı</span>
        </div>

        {error && <div className="state-message error">{error}</div>}
        {success && <div className="state-message success">{success}</div>}

        {isLoading ? (
          <div className="state-message loading-state">Kullanıcılar yükleniyor...</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table users-table">
              <thead>
                <tr>
                  <th>Kullanıcı Adı</th>
                  <th>Ad Soyad</th>
                  <th>Rol</th>
                  <th>Çalışan</th>
                  <th>Durum</th>
                  <th>İşlemler</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong>{user.username}</strong>
                    </td>
                    <td>{user.fullName}</td>
                    <td>{user.roleLabel}</td>
                    <td>{user.employeeName ?? '-'}</td>
                    <td>
                      <span className="status-pill">{user.active ? 'Aktif' : 'Pasif'}</span>
                    </td>
                    <td>
                      <button
                        className="secondary-button table-action-button"
                        type="button"
                        disabled={resettingUserId === user.id}
                        onClick={() => void handleReset(user)}
                      >
                        {resettingUserId === user.id ? 'Sıfırlanıyor...' : 'Şifreyi Sıfırla'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
