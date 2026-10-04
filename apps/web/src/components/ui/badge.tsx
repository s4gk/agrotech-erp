import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium ring-1 ring-inset whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'bg-primary/10 text-primary ring-primary/20',
        neutral: 'bg-muted text-muted-foreground ring-border',
        success: 'bg-success/12 text-success-foreground ring-success/25',
        warning: 'bg-warning/15 text-warning-foreground ring-warning/30',
        danger: 'bg-danger/12 text-danger-foreground ring-danger/25',
        info: 'bg-info/12 text-info-foreground ring-info/25',
        accent: 'bg-brand-accent/15 text-warning-foreground ring-brand-accent/30',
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
