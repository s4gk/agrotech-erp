import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface NotificationSummary {
  id: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
}

/**
 * Campana del pie del menú lateral, junto al usuario. Va en el lateral y no en
 * la barra superior porque esta no se ve en el celular: allí no habría forma
 * de leerlas.
 */
export function NotificationsMenu({
  className,
  tone = 'sidebar',
}: {
  className?: string;
  /** `hero`: botón redondo translúcido del encabezado verde del celular. */
  tone?: 'sidebar' | 'hero';
}) {
  const hero = tone === 'hero';
  const { data } = useQuery({
    queryKey: ['notifications', { limit: 12 }],
    queryFn: () =>
      apiClient
        .get<{ data: { data: NotificationSummary[]; meta: { unreadCount: number } } }>(
          '/notifications',
          { params: { limit: 12 } },
        )
        .then((r) => r.data.data),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const unread = data?.meta.unreadCount ?? 0;
  const items = data?.data ?? [];
  const badge = unread > 9 ? '9+' : String(unread);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={unread > 0 ? `Notificaciones, ${unread} sin leer` : 'Notificaciones'}
          title="Notificaciones"
          className={cn(
            hero
              ? 'relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/[0.12] text-m-hero transition-colors hover:bg-white/20'
              : 'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground',
            className,
          )}
        >
          <Bell className={hero ? 'h-5 w-5' : 'h-[18px] w-[18px]'} />
          {/* Sobre el verde basta un punto lima: el número ya está en la lista. */}
          {hero && unread > 0 && (
            <span className="absolute right-2.5 top-2 h-2.5 w-2.5 rounded-full border-2 border-[#34502b] bg-m-claro" />
          )}
          {!hero && unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-red-500 rounded-full text-[10px] leading-none text-white font-bold flex items-center justify-center ring-2 ring-sidebar">
              {badge}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        side={hero ? 'bottom' : 'right'}
        align="end"
        sideOffset={hero ? 8 : 12}
        className="w-[min(20rem,calc(100vw-1.5rem))] p-0"
      >
        <div className="px-4 py-2.5 border-b border-gray-100 dark:border-border flex items-center justify-between">
          <span className="text-sm font-semibold text-gray-900 dark:text-foreground">Notificaciones</span>
          {unread > 0 && (
            <span className="text-sm text-primary-600 dark:text-primary font-medium">
              {unread} sin leer
            </span>
          )}
        </div>
        <div className="max-h-80 overflow-auto">
          {items.length === 0 ? (
            <p className="text-sm text-gray-400 dark:text-muted-foreground text-center py-6 px-4">
              No tienes notificaciones todavía.
            </p>
          ) : (
            items.map((n) => (
              <DropdownMenuItem
                key={n.id}
                asChild
                className={cn(
                  'block rounded-none px-4 py-2.5 text-sm border-b border-gray-50 dark:border-border last:border-0 hover:bg-gray-50 dark:hover:bg-secondary',
                  !n.isRead && 'bg-primary-50/40',
                )}
              >
                <Link to={n.link ?? '#'}>
                  <div className="flex items-start gap-2">
                    {!n.isRead && <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary-500 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          'font-medium truncate',
                          n.severity === 'WARNING' || n.severity === 'CRITICAL'
                            ? 'text-amber-700'
                            : 'text-gray-900 dark:text-foreground',
                        )}
                      >
                        {n.title}
                      </p>
                      <p className="text-sm md:text-xs text-gray-500 dark:text-muted-foreground truncate">{n.message}</p>
                    </div>
                  </div>
                </Link>
              </DropdownMenuItem>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
