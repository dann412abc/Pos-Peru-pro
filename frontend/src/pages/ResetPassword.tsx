import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound, Lock, Store } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabaseAuthUpdatePassword, supabaseAuthVerifyRecovery } from '../api/supabaseAuth';

type RecoveryStatus = 'checking' | 'ready' | 'saving' | 'done' | 'error';

export default function ResetPassword() {
  const navigate = useNavigate();
  const started = useRef(false);
  const [status, setStatus] = useState<RecoveryStatus>('checking');
  const [accessToken, setAccessToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    // Evita consumir dos veces el enlace de un solo uso en React StrictMode.
    if (started.current) return;
    started.current = true;

    async function resolveRecoveryLink() {
      const url = new URL(window.location.href);
      const query = url.searchParams;
      const fragment = new URLSearchParams(url.hash.replace(/^#/, ''));
      const linkError = query.get('error_description') || query.get('error') ||
        fragment.get('error_description') || fragment.get('error');

      const clearSensitiveUrl = () => {
        window.history.replaceState({}, document.title, url.pathname);
      };

      if (linkError) {
        clearSensitiveUrl();
        setErrorMessage('El enlace de recuperación no es válido o ya venció. Solicita uno nuevo.');
        setStatus('error');
        return;
      }

      const type = query.get('type') || fragment.get('type');
      const tokenHash = query.get('token_hash') || fragment.get('token_hash');
      const fragmentAccessToken = fragment.get('access_token');
      const queryAccessToken = query.get('access_token');
      const access = fragmentAccessToken || queryAccessToken;

      if (type !== 'recovery') {
        clearSensitiveUrl();
        setErrorMessage('Este enlace no corresponde a una recuperación de contraseña.');
        setStatus('error');
        return;
      }

      if (tokenHash) {
        clearSensitiveUrl();
        try {
          const session = await supabaseAuthVerifyRecovery(tokenHash);
          setAccessToken(session.access_token);
          setStatus('ready');
        } catch (error) {
          setErrorMessage(error instanceof Error ? error.message : 'No se pudo validar el enlace de recuperación.');
          setStatus('error');
        }
        return;
      }

      if (access) {
        clearSensitiveUrl();
        setAccessToken(access);
        setStatus('ready');
        return;
      }

      clearSensitiveUrl();
      setErrorMessage('El enlace está incompleto. Solicita un nuevo correo de recuperación.');
      setStatus('error');
    }

    void resolveRecoveryLink();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 8) {
      toast.error('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('Las contraseñas no coinciden.');
      return;
    }
    if (!accessToken) {
      setErrorMessage('La sesión de recuperación no está disponible. Solicita un nuevo enlace.');
      setStatus('error');
      return;
    }

    setStatus('saving');
    try {
      await supabaseAuthUpdatePassword(accessToken, password);
      setAccessToken('');
      setPassword('');
      setConfirmPassword('');
      setStatus('done');
      toast.success('Tu contraseña se actualizó correctamente.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo actualizar la contraseña.');
      setStatus('error');
      setAccessToken('');
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primario-700 via-primario-600 to-primario-800 p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-ambar-500 text-white shadow-lg mb-3">
            <Store size={30} />
          </div>
          <h1 className="text-2xl font-bold text-white">Mi Carrito POS</h1>
          <p className="text-primario-100 text-sm mt-1">Recuperación segura de contraseña</p>
        </div>

        <div className="card p-6 space-y-4">
          {status === 'checking' && (
            <div className="text-center py-6">
              <div className="font-semibold text-primario-700">Validando enlace...</div>
              <p className="text-sm text-gray-500 mt-2">Estamos comprobando tu enlace de recuperación con Supabase.</p>
            </div>
          )}

          {status === 'ready' || status === 'saving' ? (
            <>
              <div className="flex items-center gap-2 text-primario-700 font-semibold">
                <KeyRound size={18} />
                <span>Crear nueva contraseña</span>
              </div>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="label" htmlFor="new-password">Nueva contraseña</label>
                  <div className="relative">
                    <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input id="new-password" className="input pl-9" type="password" autoComplete="new-password"
                      minLength={8} maxLength={256} required value={password}
                      onChange={(event) => setPassword(event.target.value)} placeholder="Mínimo 8 caracteres" />
                  </div>
                </div>
                <div>
                  <label className="label" htmlFor="confirm-password">Confirmar contraseña</label>
                  <div className="relative">
                    <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input id="confirm-password" className="input pl-9" type="password" autoComplete="new-password"
                      minLength={8} maxLength={256} required value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Repite la nueva contraseña" />
                  </div>
                </div>
                <button type="submit" disabled={status === 'saving'} className="btn-primario w-full disabled:opacity-60">
                  {status === 'saving' ? 'Actualizando...' : 'Guardar nueva contraseña'}
                </button>
              </form>
            </>
          ) : null}

          {status === 'done' && (
            <div className="text-center space-y-3 py-3">
              <CheckCircle2 size={42} className="mx-auto text-green-600" />
              <h2 className="font-semibold text-primario-700">Contraseña actualizada</h2>
              <p className="text-sm text-gray-600">Ya puedes iniciar sesión con tu nueva contraseña.</p>
              <button type="button" className="btn-primario w-full" onClick={() => navigate('/login', { replace: true })}>
                Ir al inicio de sesión
              </button>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-3">
              <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg p-3">{errorMessage}</p>
              <Link to="/login" className="inline-flex items-center gap-2 text-sm text-primario-700 underline">
                <ArrowLeft size={16} /> Volver al inicio de sesión
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
