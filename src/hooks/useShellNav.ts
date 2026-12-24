import { createContext, useContext } from 'react';

/** Set by the app shell on phones, where the sidebar becomes a drawer. */
export const ShellNavContext = createContext<{ openMenu: () => void } | null>(null);

export const useShellNav = () => useContext(ShellNavContext);
