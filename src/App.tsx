import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { AppLayout } from '@/components/AppLayout';
import { BookerPage } from '@/pages/BookerPage';
import { BroadcastingPage } from '@/pages/BroadcastingPage';
import { ContractsPage } from '@/pages/ContractsPage';
import { FeudsPage } from '@/pages/FeudsPage';
import { FinancesPage } from '@/pages/FinancesPage';
import { RosterPage } from '@/pages/RosterPage';
import { SavePage } from '@/pages/SavePage';
import { EditorPage } from '@/pages/EditorPage';
import { DevelopmentalPage } from '@/pages/DevelopmentalPage';
import { StaffPage } from '@/pages/StaffPage';
import { SchoolsPage } from '@/pages/SchoolsPage';
import { HallOfFamePage } from '@/pages/HallOfFamePage';
import { ScoutingPage } from '@/pages/ScoutingPage';
import { OfficePage } from '@/pages/OfficePage';
import { ShowHistoryPage } from '@/pages/ShowHistoryPage';
import { ShowResultsPage } from '@/pages/ShowResultsPage';
import { TitlesPage } from '@/pages/TitlesPage';
import { WorldPage } from '@/pages/WorldPage';
import { WrestlerProfilePage } from '@/pages/WrestlerProfilePage';

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/office" replace />} />
          <Route path="office" element={<OfficePage />} />
          <Route path="roster" element={<RosterPage />} />
          <Route path="roster/:wrestlerId" element={<WrestlerProfilePage />} />
          <Route path="booker" element={<BookerPage />} />
          <Route path="results" element={<ShowResultsPage />} />
          <Route path="history" element={<ShowHistoryPage />} />
          <Route path="hall-of-fame" element={<HallOfFamePage />} />
          <Route path="scouting" element={<ScoutingPage />} />
          <Route path="titles" element={<TitlesPage />} />
          <Route path="feuds" element={<FeudsPage />} />
          <Route path="contracts" element={<ContractsPage />} />
          <Route path="finances" element={<FinancesPage />} />
          <Route path="broadcasting" element={<BroadcastingPage />} />
          <Route path="world" element={<WorldPage />} />
          <Route path="save" element={<SavePage />} />
          <Route path="editor" element={<EditorPage />} />
          <Route path="developmental" element={<DevelopmentalPage />} />
          <Route path="staff" element={<StaffPage />} />
          <Route path="schools" element={<SchoolsPage />} />
          <Route path="*" element={<Navigate to="/office" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
