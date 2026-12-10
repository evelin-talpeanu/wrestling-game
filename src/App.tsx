import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppLayout } from '@/components/AppLayout';
import { RosterPage } from '@/pages/RosterPage';
import { WrestlerProfilePage } from '@/pages/WrestlerProfilePage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/roster" replace />} />
          <Route path="roster" element={<RosterPage />} />
          <Route path="roster/:wrestlerId" element={<WrestlerProfilePage />} />
          <Route path="*" element={<Navigate to="/roster" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
