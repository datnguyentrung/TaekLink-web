import { RouterProvider } from 'react-router-dom';
import { appRouter } from '@/routes/router';
import { AppProviders } from './AppProviders';

export function App() {
  return (
    <AppProviders>
      <RouterProvider router={appRouter} />
    </AppProviders>
  );
}

export default App;
