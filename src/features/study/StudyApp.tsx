// Study: Teach Me (lessons from your files), Answer My Question (with the page it stands on) and Let Me Solve It.
import { useEffect, useState } from 'react';
import type { AppProps } from '@/app/registry';
import { TopicPicker, usePick } from '@/components/TopicPicker';
import { Tabs } from '@/components/ui';
import { ensureStudyTracking } from '@/stores/timerStore';
import { TeachMe } from './TeachMe';
import { SubjectGrid, TopicGrid } from './StudyHome';
import { AskTab } from './AskTab';
import { SolveTab } from './SolveTab';
import './study.css';

type Tab = 'teach' | 'ask' | 'solve';

export default function StudyApp({ win }: AppProps) {
  const [tab, setTab] = useState<Tab>((win.props?.tab as Tab) ?? 'teach');
  const [pick, setPick] = usePick(win.props);
  useEffect(() => { if (pick.subjectId) ensureStudyTracking(pick.subjectId, pick.topicId); }, [pick.subjectId, pick.topicId, tab]);

  return (
    <div className="study-layout">
      <TopicPicker value={pick} onChange={setPick} />
      <section className="main">
        <Tabs tabs={[{ id: 'teach', label: 'Teach Me' }, { id: 'ask', label: 'Answer My Question' }, { id: 'solve', label: 'Let Me Solve It' }]} value={tab} onChange={setTab} />
        {tab === 'teach' && (pick.topicId ? <TeachMe key={pick.topicId} topicId={pick.topicId} onPick={setPick} /> : pick.subjectId ? <TopicGrid subjectId={pick.subjectId} onPick={setPick} /> : <SubjectGrid onPick={setPick} />)}
        {tab === 'ask' && <AskTab pick={pick} start={win.props?.question as string | undefined} onLesson={(v) => { setPick(v); setTab('teach'); }} />}
        {tab === 'solve' && <SolveTab pick={pick} />}
      </section>
    </div>
  );
}
