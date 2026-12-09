import { createContext, useContext } from 'react';

/**
 * Per-request CSP nonce. Set on the server in entry.server.tsx; on the client it is ''
 * (browsers hide nonce attributes from the DOM, and scripts are already running by then).
 */
export const NonceContext = createContext('');
export const useNonce = () => useContext(NonceContext);
