import { useEffect } from 'react';
import { ChartStack } from './charts/ChartStack';
import { Dialogs, ToastHost } from './components/Dialogs';
import { DisclaimerBanner } from './components/DisclaimerBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Inspector } from './components/Inspector/Inspector';
import { RightColumn } from './components/RightColumn';
import { Sidebar } from './components/Sidebar/Sidebar';
import { TablePanel } from './components/Table/TablePanel';
import { TopBar } from './components/TopBar';
import { ViewToolbar } from './components/ViewToolbar';
import { installKeyboard } from './state/keyboard';
import { useAppStore } from './state/store';
import { useMediaQuery } from './util/useMediaQuery';

export default function App() {
  useEffect(() => installKeyboard(), []);
  // Wide windows dock the table under the inspector; the charts then fill the height of the window.
  const wide = useMediaQuery('(min-width: 1600px)');
  // A new experiment or a re-generated population resets the region error boundaries.
  const resetKey = useAppStore(
    (s) => `${s.base.id}:${s.experiment.seed}:${s.experiment.groups.length}`,
  );
  return (
    <div className="flex h-full min-h-0 flex-col bg-bg text-text">
      <TopBar />
      <DisclaimerBanner />
      <div className="relative flex min-h-0 flex-1">
        <ErrorBoundary name="Sidebar" resetKey={resetKey}>
          <Sidebar />
        </ErrorBoundary>
        <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-3 *:shrink-0">
          <ErrorBoundary name="Charts" resetKey={resetKey}>
            <ViewToolbar />
            <ChartStack fill={wide} />
            {!wide && <TablePanel />}
          </ErrorBoundary>
        </main>
        <ErrorBoundary name="Inspector" resetKey={resetKey}>
          {wide ? <RightColumn /> : <Inspector />}
        </ErrorBoundary>
      </div>
      <Dialogs />
      <ToastHost />
    </div>
  );
}
