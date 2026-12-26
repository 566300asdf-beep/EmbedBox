import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Cpu } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { RegisterEditor } from './pages/RegisterEditor';
import { CrcCalculator } from './pages/CrcCalculator';
import { HardwareCalc } from './pages/HardwareCalc';
import { AssetConverter } from './pages/AssetConverter';
import { WaveDromEditor } from './pages/WaveDromEditor';
import { CanCodec } from './pages/CanCodec';
import { PrivateVault } from './pages/PrivateVault';

const DocConverter = React.lazy(() => import('./pages/DocConverter'));

const AppShell: React.FC = () => {
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-950 text-slate-300 bg-lab-grid">
        <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 animate-pulse">
          <Cpu className="w-6 h-6" />
        </div>
        <div className="text-xs font-mono text-slate-400">Initializing EmbedBox workspace...</div>
      </div>
    );
  }

  return (
    <WorkspaceProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/tools/register" element={<RegisterEditor />} />
          <Route path="/tools/crc" element={<CrcCalculator />} />
          <Route path="/tools/can" element={<CanCodec />} />
          <Route path="/tools/hardware" element={<HardwareCalc />} />
          <Route path="/tools/assets" element={<AssetConverter />} />
          <Route path="/tools/wavedrom" element={<WaveDromEditor />} />
          <Route
            path="/tools/doc-convert"
            element={
              <React.Suspense
                fallback={
                  <div className="p-10 text-center text-xs font-mono text-slate-400">
                    Loading local PDF / Word conversion engine...
                  </div>
                }
              >
                <DocConverter />
              </React.Suspense>
            }
          />
          <Route path="/vault" element={<PrivateVault />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </WorkspaceProvider>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
