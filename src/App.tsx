import { useState } from 'react';
import { BoardDataProvider } from './lib/data';
import { Header } from './components/Header';
import { JobTiles } from './components/JobTiles';
import { ApplicationsCard } from './components/ApplicationsCard';
import { ItRolesCard } from './components/ItRolesCard';
import { AppliedCard } from './components/AppliedCard';
import { SkillThemesCard } from './components/SkillThemesCard';
import { ResumeMatchCard } from './components/ResumeMatchCard';
import { TrendsCard } from './components/TrendsCard';
import { FederalJobsCard } from './components/FederalJobsCard';
import { GeorgiaJobsCard } from './components/GeorgiaJobsCard';
import { OpeningsCard } from './components/OpeningsCard';
import { PortfolioTiles } from './components/PortfolioTiles';
import { PriceChartCard } from './components/PriceChart';
import { HoldingsCard } from './components/HoldingsCard';
import { SourcesCard } from './components/SourcesCard';
import { AboutBoard } from './components/AboutBoard';
import { TodoCard } from './components/TodoCard';
import { HabitsCard } from './components/HabitsCard';
import { ActivityCard } from './components/ActivityCard';
import { WorkoutsCard } from './components/WorkoutsCard';
import { BodyCard } from './components/BodyCard';

type Tab = 'jobs' | 'portfolio' | 'health';
const TABS: Array<[Tab, string]> = [
  ['jobs', 'Job search'],
  ['portfolio', 'Portfolio & market'],
  ['health', 'Health & to-dos'],
];
const TAB_KEY = 'daily-board:tab';

/** Remembers the open tab in this browser only; the page still works if storage is blocked. */
function savedTab(): Tab {
  try {
    const saved = localStorage.getItem(TAB_KEY);
    return TABS.some(([id]) => id === saved) ? (saved as Tab) : 'jobs';
  } catch {
    return 'jobs';
  }
}

/** The page, top to bottom. To add a section, make a component and place it in its tab here. */
export default function App() {
  const [tab, setTab] = useState<Tab>(savedTab);
  const choose = (t: Tab) => {
    setTab(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* storage blocked: the choice lasts until reload */
    }
  };

  return (
    <BoardDataProvider>
      <main className="db">
        <Header />

        <div className="db-tabs" role="tablist" aria-label="Board sections">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={id}
              className="db-tab"
              onClick={() => choose(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <section className="db-section" id="jobs" role="tabpanel" aria-labelledby="tab-jobs" hidden={tab !== 'jobs'}>
          <JobTiles />
          <ApplicationsCard />
          <AppliedCard />
          <ItRolesCard />
          <GeorgiaJobsCard />
          <FederalJobsCard />
          <ResumeMatchCard />
          <SkillThemesCard />
          <TrendsCard />
          <OpeningsCard />
        </section>

        <section className="db-section" id="portfolio" role="tabpanel" aria-labelledby="tab-portfolio" hidden={tab !== 'portfolio'}>
          <PortfolioTiles ticker="NVDA" />
          <PriceChartCard ticker="NVDA" />
          <HoldingsCard />
        </section>

        <section className="db-section" id="health" role="tabpanel" aria-labelledby="tab-health" hidden={tab !== 'health'}>
          <TodoCard />
          <HabitsCard />
          <ActivityCard />
          <WorkoutsCard />
          <BodyCard />
        </section>

        <SourcesCard />
        <AboutBoard />
      </main>
    </BoardDataProvider>
  );
}
