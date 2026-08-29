import * as React from 'react';
import { Input } from '@/components/ui/input';

/**
 * Campo de dinero con separador de miles en vivo.
 *
 * Por qué existe: un precio de venta en pesos son siete u ocho dígitos, y en
 * un `<input type="number">` se ven pelados —`1250000`— sin forma de contar
 * los ceros de un vistazo. Escribir un cero de más y no notarlo es un error de
 * un millón de pesos. Aquí, mientras se teclea, el campo muestra `1.250.000`.
 *
 * Hacia afuera entrega SIEMPRE el número pelado (`1250000`, punto decimal),
 * en un evento con la misma forma que el de un input normal. Por eso sirve
 * igual con `{...register('amount')}` de react-hook-form que con un
 * `value` + `onChange` de `useState`, y los esquemas de zod que ya había no
 * cambian.
 */

const MILES = new Intl.NumberFormat('es-CO');

/**
 * Separa lo escrito en parte entera y decimal tolerando los puntos de miles.
 *
 * El último `.` o `,` cuenta como coma decimal solo si lo siguen dos dígitos o
 * menos; si lo siguen tres, es un separador de miles. Así `1.250` son mil
 * doscientos cincuenta y `1250,5` son mil doscientos cincuenta y medio.
 */
export function partirMonto(texto: string): { entero: string; decimal: string | null } {
  const limpio = texto.replace(/[^\d.,]/g, '');
  const cola = limpio.match(/[.,](\d{0,2})$/);
  if (cola) {
    return {
      entero: limpio.slice(0, cola.index).replace(/[.,]/g, ''),
      decimal: cola[1] ?? '',
    };
  }
  return { entero: limpio.replace(/[.,]/g, ''), decimal: null };
}

/** Lo que ve el ganadero: `1.250.000,5`. */
export function formatearMonto(texto: string): string {
  const { entero, decimal } = partirMonto(texto);
  if (entero === '' && decimal === null) return '';
  const cabeza = MILES.format(Number(entero === '' ? '0' : entero));
  return decimal === null ? cabeza : `${cabeza},${decimal}`;
}

/** Lo que recibe el formulario: `1250000.5`. */
export function crudoMonto(texto: string): string {
  const { entero, decimal } = partirMonto(texto);
  if (entero === '' && decimal === null) return '';
  const cabeza = entero === '' ? '0' : String(Number(entero));
  return decimal ? `${cabeza}.${decimal}` : cabeza;
}

const contarDigitos = (t: string) => (t.match(/\d/g) ?? []).length;

/**
 * Deja el cursor después del mismo dígito en el que estaba antes de formatear.
 *
 * `traeComa` es el caso de la coma decimal recién tecleada: el cursor queda
 * después de cuatro dígitos tanto en «2.500,» como en «2.500», y si se coloca
 * por el conteo de dígitos cae ANTES de la coma. El siguiente número entra
 * entonces en la parte entera y «2500,5» acaba siendo «25.005,».
 */
function moverCursor(el: HTMLInputElement, digitosAntes: number, traeComa: boolean) {
  let pos = 0;
  if (digitosAntes > 0) {
    let vistos = 0;
    pos = el.value.length;
    for (let i = 0; i < el.value.length; i++) {
      if (/\d/.test(el.value[i] ?? '')) vistos++;
      if (vistos === digitosAntes) {
        pos = i + 1;
        break;
      }
    }
  }
  if (traeComa) {
    const coma = el.value.indexOf(',', pos);
    if (coma !== -1) pos = coma + 1;
  }
  el.setSelectionRange(pos, pos);
}

type MoneyInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value'> & {
  value?: string | number;
};

const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(
  ({ value, onChange, onBlur, defaultValue, ...props }, ref) => {
    const propio = React.useRef<HTMLInputElement | null>(null);

    // La ref que se entrega es SIEMPRE la misma función.
    //
    // `register('amount')` devuelve una `ref` distinta en cada render, y React
    // desmonta y vuelve a montar una ref cuya identidad cambia. Cada montaje es
    // una ocasión para que react-hook-form resincronice su valor leyéndolo del
    // DOM —donde está lo bonito, «1.450.000»— y aquí eso sería un dato
    // corrupto. Con la ref de fuera guardada en una caja, el campo se registra
    // una sola vez y nadie relee el DOM a nuestras espaldas.
    const refExterna = React.useRef(ref);
    refExterna.current = ref;
    const enlazar = React.useCallback((el: HTMLInputElement | null) => {
      propio.current = el;
      const externa = refExterna.current;
      if (typeof externa === 'function') externa(el);
      else if (externa) externa.current = el;
    }, []);

    // Sin `value` el campo es no controlado: quien pone el valor inicial es
    // react-hook-form a través de la ref, después del primer render. Si no se
    // formatea aquí, una ficha que ya traía precio lo enseña sin puntos hasta
    // que alguien la toca.
    const controlado = value !== undefined;
    React.useEffect(() => {
      if (controlado) return;
      const el = propio.current;
      if (el && el !== document.activeElement) el.value = formatearMonto(el.value);
    });

    /**
     * Lo que sale hacia el formulario: el mismo evento, pero con el número
     * pelado en `target.value`.
     *
     * OJO con `target.type`: react-hook-form resuelve el valor haciendo
     * `target.type ? leerDelDOM() : target.value`. Si aquí se anunciara un
     * tipo, se guardaría lo que hay pintado en el input y el `Number()` del
     * esquema daría NaN. Sin `type`, se usa el valor que le pasamos.
     */
    const eventoCrudo = <T,>(e: T, el: HTMLInputElement) =>
      ({
        ...e,
        target: { ...el, name: el.name, value: crudoMonto(el.value) },
      }) as unknown as T;

    const alEscribir = (e: React.ChangeEvent<HTMLInputElement>) => {
      const el = e.currentTarget;
      const antes = el.value.slice(0, el.selectionStart ?? el.value.length);
      const digitosAntes = contarDigitos(antes);
      el.value = formatearMonto(el.value);
      moverCursor(el, digitosAntes, /[.,]$/.test(antes));
      onChange?.(eventoCrudo(e, el));
    };

    // Salir del campo también tiene que entregar el número pelado.
    //
    // Sin esto el campo funcionaba mientras se escribía y se estropeaba justo
    // al guardar: al tocar «Guardar» el input pierde el foco, y en el evento
    // de salida nativo `target` es el input de verdad, con su `type="text"`.
    // Por la regla de arriba, react-hook-form leía el DOM y pisaba el valor
    // bueno con «1.450.000» un instante antes de validar. El formulario se
    // quejaba de «Monto > 0» con el monto escrito delante.
    const alSalir = (e: React.FocusEvent<HTMLInputElement>) => {
      const el = e.currentTarget;
      el.value = formatearMonto(el.value);
      onBlur?.(eventoCrudo(e, el));
    };

    return (
      <Input
        {...props}
        ref={enlazar}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={
          controlado ? undefined : defaultValue === undefined ? undefined : formatearMonto(String(defaultValue))
        }
        value={controlado ? formatearMonto(String(value ?? '')) : undefined}
        onChange={alEscribir}
        onBlur={alSalir}
      />
    );
  },
);
MoneyInput.displayName = 'MoneyInput';

export { MoneyInput };
