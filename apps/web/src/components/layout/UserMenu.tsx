import { Link } from 'react-router-dom';
import { CloudOff, LogOut, Moon, Sun, User } from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useTheme } from '@/components/theme/ThemeProvider';
import { useLogout } from '@/hooks/useLogout';
import { ROLE_LABELS } from '@/lib/roles';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/**
 * Usuario del pie del menú lateral: avatar + nombre + rol en una fila, y el
 * menú de la cuenta (perfil, tema, salir). Plegado, queda solo el avatar.
 */
export function UserMenu({ collapsed }: { collapsed: boolean }) {
  const { user, role } = useAuthStore();
  const { theme, toggle: toggleTheme } = useTheme();
  const logout = useLogout();
  const initials = [user?.firstName?.[0], user?.lastName?.[0]].filter(Boolean).join('').toUpperCase() || '?';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Mi cuenta"
          className={cn(
            'group flex min-w-0 items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-sidebar-accent',
            collapsed ? 'justify-center' : 'flex-1',
          )}
        >
          <span className="relative shrink-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              {initials}
            </span>
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-sidebar bg-emerald-500" />
          </span>
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold leading-tight text-sidebar-foreground">
                  {user?.firstName} {user?.lastName}
                </span>
                <span className="block truncate text-xs text-sidebar-foreground/60">
                  {role ? ROLE_LABELS[role] : user?.email}
                </span>
              </span>
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={collapsed ? 'right' : 'top'} align={collapsed ? 'end' : 'start'} sideOffset={8} className="w-60">
        {/* div y no DropdownMenuLabel: el rótulo del sistema va en mayúsculas,
            y un nombre o un correo así se leen mal. */}
        <div className="px-2 py-1.5">
          <p className="truncate text-sm font-semibold text-foreground">
            {user?.firstName} {user?.lastName}
          </p>
          <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/perfil">
            <User className="h-4 w-4 text-muted-foreground" />
            Perfil
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/pendientes">
            <CloudOff className="h-4 w-4 text-muted-foreground" />
            Trabajo sin señal
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={(e) => { e.preventDefault(); toggleTheme(); }}>
          {theme === 'dark' ? <Sun className="h-4 w-4 text-muted-foreground" /> : <Moon className="h-4 w-4 text-muted-foreground" />}
          {theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={logout} className="text-red-600 hover:!bg-red-50 dark:hover:!bg-red-950/20 dark:hover:!text-red-400">
          <LogOut className="h-4 w-4" />
          Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
