import { lazy, Suspense } from 'react';
import { usePrint } from './print';

const PrintWindow = lazy(() => import('./PrintWindow'));

export function PrintHost() {
  const job = usePrint((s) => s.job);
  return job ? <Suspense fallback={null}><PrintWindow key={job.topicIds.join(',')} job={job} /></Suspense> : null;
}
