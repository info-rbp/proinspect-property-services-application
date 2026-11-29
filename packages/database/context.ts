import { createContext } from 'react-router';
/** Portable request-local marketing context. No database, Worker or mutable global state. */
export const runtimeContext = createContext<{env: Readonly<Record<string,string>>; clientIp: string|null; nonce: string}>();
