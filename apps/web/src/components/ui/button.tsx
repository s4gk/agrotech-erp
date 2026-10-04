import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
        destructive: 'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
        outline: 'border border-input bg-card hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/70',
        /** Acento trigo: para la acción estrella de una pantalla (Registrar). */
        accent: 'bg-brand-accent text-brand-accent-foreground shadow-sm hover:bg-brand-accent/90',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      // Alturas mínimas de 44 px (recomendación táctil) y 16 px de texto en las
      // variantes principales: por debajo de eso iOS hace zoom solo y el dedo
      // enguantado del ordeño falla el objetivo.
      size: {
        default: 'h-11 px-4 py-2 text-base',
        sm: 'h-10 rounded-lg px-3 text-sm',
        lg: 'h-12 rounded-xl px-8 text-base',
        icon: 'h-11 w-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = 'Button';

/**
 * Botón de acción de solo ícono fuera del componente Button (borrar de una
 * fila, cerrar un modal, limpiar la búsqueda). Garantiza los 44 px de área
 * táctil aunque el ícono dibuje 20: en el celular, un blanco de 24 px se falla.
 * El ícono que va dentro debe ser `h-5 w-5`.
 */
const iconActionClass =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl p-2.5 transition-colors';

export { Button, buttonVariants, iconActionClass };
