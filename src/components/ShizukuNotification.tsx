import { ShieldCheck, Terminal, X } from 'lucide-react';

export interface ShizukuBannerState {
  id: number;
  variant: 'stopped' | 'request' | 'connected' | 'denied';
  title: string;
  body: string;
}

interface ShizukuHeadsUpProps {
  notification: ShizukuBannerState | null;
  onDismiss: () => void;
  onStartService: () => void;
  onOpenPermissionDialog: () => void;
  onAllow: () => void;
  onDeny: () => void;
  onRevoke: () => void;
}

export function ShizukuHeadsUpNotification({
  notification,
  onDismiss,
  onStartService,
  onOpenPermissionDialog,
  onAllow,
  onDeny,
  onRevoke,
}: ShizukuHeadsUpProps) {
  if (!notification) return null;

  const badgeColor =
    notification.variant === 'connected'
      ? '#34C759'
      : notification.variant === 'denied'
      ? '#FF3B30'
      : '#5856D6';

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-24px)] max-w-md pointer-events-auto">
      <div
        className="rounded-2xl p-3.5 shadow-2xl border backdrop-blur-md transition-all duration-200"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-divider)',
        }}
        role="alert"
      >
        <div className="flex items-start gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white shadow-sm"
            style={{ backgroundColor: badgeColor }}
          >
            {notification.variant === 'connected' ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Terminal className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                <span style={{ color: badgeColor }}>Shizuku</span>
                <span style={{ color: 'var(--text-subtle)' }}>· ahora</span>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Cerrar notificación"
                className="p-0.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                style={{ color: 'var(--text-subtle)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[14px] font-semibold leading-snug mt-0.5">
              {notification.title}
            </div>
            <p
              className="text-[12.5px] leading-snug mt-0.5"
              style={{ color: 'var(--text-subtle)' }}
            >
              {notification.body}
            </p>

            {notification.variant === 'stopped' && (
              <div className="flex items-center gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={onStartService}
                  className="px-3 py-1 rounded-lg text-[12.5px] font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: '#5856D6' }}
                >
                  Iniciar Shizuku
                </button>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="px-2.5 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer"
                  style={{ color: 'var(--text-subtle)' }}
                >
                  Cerrar
                </button>
              </div>
            )}

            {notification.variant === 'request' && (
              <div className="flex items-center gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={onAllow}
                  className="px-3 py-1 rounded-lg text-[12.5px] font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: '#FF9500' }}
                >
                  Permitir siempre
                </button>
                <button
                  type="button"
                  onClick={onOpenPermissionDialog}
                  className="px-2.5 py-1 rounded-lg text-[12.5px] font-semibold cursor-pointer"
                  style={{ color: 'var(--accent-color)' }}
                >
                  Ver diálogo
                </button>
                <button
                  type="button"
                  onClick={onDeny}
                  className="px-2.5 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer"
                  style={{ color: '#FF3B30' }}
                >
                  Denegar
                </button>
              </div>
            )}

            {notification.variant === 'connected' && (
              <div className="flex items-center gap-2 mt-2">
                <button
                  type="button"
                  onClick={onRevoke}
                  className="px-2.5 py-1 rounded-lg text-[12px] font-medium hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  style={{ color: '#FF3B30' }}
                >
                  Revocar permiso
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ShizukuPermissionDialog({
  open,
  onAllow,
  onDeny,
  onClose,
}: {
  open: boolean;
  onAllow: () => void;
  onDeny: () => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-[22px] p-5 shadow-2xl"
        style={{ backgroundColor: 'var(--bg-surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 mb-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: '#5856D6' }}
          >
            <Terminal className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[12px] font-semibold uppercase tracking-wider" style={{ color: '#5856D6' }}>
              Shizuku
            </div>
            <h2 className="text-[16px] font-semibold leading-tight">
              ¿Permitir que Lua6 acceda a Shizuku?
            </h2>
          </div>
        </div>

        <p className="text-[13px] leading-relaxed mb-4" style={{ color: 'var(--text-subtle)' }}>
          La aplicación <strong style={{ color: 'var(--text-primary)' }}>Lua6</strong>{' '}
          (<code>com.luarunner.app</code>) solicita permiso para usar el servicio Binder de
          Shizuku y consultar procesos de destino sin acceso Root.
        </p>

        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onAllow}
            className="w-full py-2.5 rounded-xl text-[14px] font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
            style={{ backgroundColor: '#5856D6' }}
          >
            Permitir siempre
          </button>
          <button
            type="button"
            onClick={onDeny}
            className="w-full py-2.5 rounded-xl text-[14px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: '#FF3B30' }}
          >
            Denegar
          </button>
        </div>
      </div>
    </div>
  );
}
