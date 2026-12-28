// Practice: quizzes with every kind of question, flashcards, and the question bank.
import { useState } from 'react';
import type { AppProps } from '@/app/registry';
import { TopicPicker, usePick } from '@/components/TopicPicker';
import { Tabs } from '@/components/ui';
import { BankTab } from './BankTab';
import { CardsTab } from './CardsTab';
import { QuizTab } from './QuizTab';
import type { Only } from './engine';
import './practice.css';

type Tab = 'quiz' | 'cards' | 'bank';

/** `props`: subjectId, topicId, tab, and only ("due", "missed", "starred"), which starts those questions at once */
export default function PracticeApp({ win }: AppProps) {
  const [tab, setTab] = useState<Tab>((win.props?.tab as Tab) ?? 'quiz');
  const [only, setOnly] = useState(win.props?.only as Only | undefined);
  const [pick, setPick] = usePick(win.props, !win.props?.only);
  // a quiz or a round of cards gets the whole page
  const [playing, setPlaying] = useState(false);
  return (
    <div className={`study-layout ${playing ? 'playing' : ''}`}>
      <TopicPicker value={pick} onChange={setPick} />
      <section className="main">
        {!playing && <Tabs tabs={[{ id: 'quiz', label: 'Quiz' }, { id: 'cards', label: 'Flashcards' }, { id: 'bank', label: 'Question bank' }]} value={tab} onChange={(t) => { setOnly(undefined); setTab(t); }} />}
        {tab === 'quiz' && <QuizTab pick={pick} only={only} onPlaying={setPlaying} />}
        {tab === 'cards' && <CardsTab pick={pick} onPlaying={setPlaying} />}
        {tab === 'bank' && <BankTab pick={pick} />}
      </section>
    </div>
  );
}
