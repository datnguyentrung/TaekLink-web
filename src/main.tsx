import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '@/app/App';
import { authService } from '@/features/auth';
import '@/styles/global.scss';

async function startApp(): Promise<void> {
  // HTTP interceptors must exist before any component can issue a request.  In
  // particular, the first private route may load data as soon as it mounts.
  // Initialising these from App.useEffect was too late and caused that first
  // request to go out without its Bearer token.
  await authService.initialize();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void startApp();
