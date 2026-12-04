import { TestnetBlocks } from '../components/TestnetBlocks';
import { useAuth } from '../lib/auth';

export default function Profile() {
  const { user, logout } = useAuth();
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <h1 className="text-xl font-extrabold">Mon profil</h1>
      <div className="card">
        <p className="text-sm text-steel-400">Nom d’utilisateur Pi</p>
        <p className="text-lg font-bold">{user?.pi_username}</p>
        <p className="mt-2 text-xs text-steel-500">Rôle : {user?.role}</p>
      </div>
      <TestnetBlocks />
      <button className="btn-ghost" onClick={logout}>Se déconnecter</button>
    </div>
  );
}
