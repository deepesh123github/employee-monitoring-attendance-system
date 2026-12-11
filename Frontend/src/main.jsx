import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { EmployeeSessionProvider } from './context/EmployeeSessionContext.jsx';
import { NotificationProvider } from './context/NotificationContext.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <EmployeeSessionProvider>
          <NotificationProvider>
            <App />
          </NotificationProvider>
        </EmployeeSessionProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
