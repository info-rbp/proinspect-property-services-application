import { createContext } from 'react-router';
/** Marketing request context only. No operational database bindings. */
export const runtimeContext = createContext<{env: unknown;ctx: ExecutionContext;nonce: string}>();
