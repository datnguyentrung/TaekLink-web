import { javaAxiosInstance } from '@/lib/axios';
import { attachJavaInterceptors } from './http.interceptors';
import type { AuthInterceptorHooks } from './http.types';

export const javaHttpClient = javaAxiosInstance;

export function configureHttpClients(hooks: AuthInterceptorHooks): () => void {
  const detachJava = attachJavaInterceptors(javaHttpClient, hooks);
  return () => {
    detachJava();
  };
}
