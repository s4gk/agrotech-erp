import * as React from 'react';
import { cn } from '@/lib/utils';

// En el celular, 44 px de alto y 16 px de texto: menos de 16 px hace que iOS
// acerque la pantalla al enfocar el campo y el formulario se descoloque. En
// escritorio baja a 36 px y 14 px, igual que los botones.
const fieldClass =
  'flex h-11 w-full rounded-lg border border-input bg-background px-3 py-1 text-base md:h-9 md:text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

// Un campo numérico abre el teclado del celular en letras si no se le dice
// otra cosa: en el corral eso obliga a cambiar de teclado en cada peso, cada
// litro y cada dosis. `decimal` abre el teclado de números CON separador
// decimal (`numeric` no lo trae, y medio hato pesa 412,5 kg).
const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, inputMode, ...props }, ref) => (
    <input
      type={type}
      inputMode={inputMode ?? (type === 'number' ? 'decimal' : undefined)}
      ref={ref}
      className={cn(fieldClass, className)}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(fieldClass, 'h-auto min-h-[88px] py-2', className)}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select ref={ref} className={cn(fieldClass, 'cursor-pointer pr-8', className)} {...props} />
  ),
);
Select.displayName = 'Select';

const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn('mb-1.5 block text-base font-medium text-foreground md:text-sm', className)}
      {...props}
    />
  ),
);
Label.displayName = 'Label';

/** Mensaje de error de validación bajo un campo. */
function FieldError({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return <p className="mt-1 text-sm text-destructive">{children}</p>;
}

/** Bloque label + control + error, con espaciado consistente. */
function Field({
  label,
  error,
  htmlFor,
  className,
  children,
}: {
  label?: React.ReactNode;
  error?: React.ReactNode;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      {label && <Label htmlFor={htmlFor}>{label}</Label>}
      {children}
      <FieldError>{error}</FieldError>
    </div>
  );
}

export { Input, Textarea, Select, Label, FieldError, Field, fieldClass };
