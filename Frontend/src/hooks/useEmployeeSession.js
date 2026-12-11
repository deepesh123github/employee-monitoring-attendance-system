import { createContext, useContext } from 'react';

export const EmployeeSessionContext = createContext(null);

export function useEmployeeSession() {
  const ctx = useContext(EmployeeSessionContext);
  if (!ctx) {
    throw new Error('useEmployeeSession must be used within an EmployeeSessionProvider');
  }
  return ctx;
}
