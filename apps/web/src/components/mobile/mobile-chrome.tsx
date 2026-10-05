import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react';

/**
 * Quién pinta el encabezado verde en el celular.
 *
 * Las pantallas del diseño móvil (Panel, Animales, Tareas…) traen su propio
 * encabezado con su cifra grande y sus botones. Las demás —las de escritorio,
 * que en el celular solo se consultan— no lo tienen, y sin nada arriba
 * quedarían sin título ni forma de cambiar de finca. El armazón pone uno
 * genérico en esas, y lo quita en cuanto una pantalla monta el suyo.
 *
 * Se registra con un contador y no con un booleano porque, al navegar, la
 * pantalla nueva monta antes de que la vieja desmonte: con un booleano la que
 * sale apagaría el encabezado de la que entra.
 */
interface MobileChromeValue {
  ownHeroes: number;
  register: () => () => void;
}

const MobileChromeContext = createContext<MobileChromeValue | null>(null);

export function MobileChromeProvider({ children }: { children: React.ReactNode }) {
  const [ownHeroes, setOwnHeroes] = useState(0);
  const register = useCallback(() => {
    setOwnHeroes((n) => n + 1);
    return () => setOwnHeroes((n) => n - 1);
  }, []);
  const value = useMemo(() => ({ ownHeroes, register }), [ownHeroes, register]);
  return <MobileChromeContext.Provider value={value}>{children}</MobileChromeContext.Provider>;
}

/** El armazón pregunta si la pantalla actual trae encabezado propio. */
export function usePageHasHero(): boolean {
  return (useContext(MobileChromeContext)?.ownHeroes ?? 0) > 0;
}

/**
 * La pantalla avisa que trae encabezado propio. useLayoutEffect y no useEffect:
 * así el genérico se retira antes de pintar y no parpadea un cuadro doble.
 */
export function useRegisterHero() {
  const register = useContext(MobileChromeContext)?.register;
  useLayoutEffect(() => register?.(), [register]);
}
