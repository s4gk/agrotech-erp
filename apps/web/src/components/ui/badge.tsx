import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium md:py-0.5 md:text-xs ring-1 ring-inset whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'bg-primary/10 text-primary ring-primary/20',
        neutral: 'bg-muted text-muted-foreground ring-border',
        success: 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-400',
        warning: 'bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-400',
        danger: 'bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:text-rose-400',
        info: 'bg-blue-500/10 text-blue-700 ring-blue-500/20 dark:text-blue-400',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
