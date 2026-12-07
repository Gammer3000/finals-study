import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import './styles.css';
import { S, loadAll, useStore, saveSettings, subject, subscribe, storageProblem, retryPending } from './store';
import { useRoute, Icon, ToastHost, Empty, SubjectGlyph } from './ui';
import { streakDays } from './lib/stats';
import { Home, Progress, Search, Settings, applyTheme } from './views/home';
import { SubjectDash, GuideIndex, UnitView, Vocab, Everything, WeakAreas, Customize } from './views/subject';
import { Flashcards } from './views/flashcards';
import { QuizSetup, ExamSetup } from './views/quiz';
import { TeacherHome, TeacherMode, TeacherReview } from './views/teacher';
import { Library, DocView } from './views/library';
import { requestPersistence } from './db';

function Page({ route }: { route: string }) {
  const path = route.split('?')[0];
  const seg = path.split('/').filter(Boolean);
  if (seg.length === 0) return <Home />;
  if (seg[0] === 'search') return <Search />;
  if (seg[0] === 'progress') return <Progress />;
  if (seg[0] === 'weak') return <WeakAreas />;
  if (seg[0] === 'settings') return <Settings route={route} />;
  if (seg[0] === 'library') return seg[1] ? <DocView id={decodeURIComponent(seg[1])} /> : <Library route={route} />;
  if (seg[0] === 's' && seg[1]) {
    const sid = seg[1];
    if (!subject(sid)) return <Empty title="Subject not found" />;
    switch (seg[2]) {
      case undefined: return <SubjectDash sid={sid} />;
      case 'guide': return seg[3] ? <UnitView sid={sid} unitId={seg[3]} /> : <GuideIndex sid={sid} />;
      case 'cards': return <Flashcards sid={sid} route={route} />;
      case 'quiz': return <QuizSetup sid={sid} route={route} />;
      case 'exam': return <ExamSetup sid={sid} />;
      case 'vocab': return <Vocab sid={sid} route={route} />;
      case 'everything': return <Everything sid={sid} />;
      case 'weak': return <WeakAreas sid={sid} />;
      case 'customize': return <Customize sid={sid} />;
      case 'teacher':
        if (sid !== 'aphg') break;
        if (!seg[3]) return <TeacherHome />;
        if (seg[3] === 'review') return <TeacherReview route={route} />;
        return <TeacherMode mode={seg[3]} route={route} />;
    }
  }
  return <Empty icon={'\u{1F9ED}'} title="Page not found"><a href="#/">Go home</a></Empty>;
}

const NAV: [string, string, string][] = [['/', 'home', 'Home'], ['/search', 'search', 'Search'], ['/library', 'folder', 'Library'], ['/progress', 'chart', 'Progress'], ['/settings', 'gear', 'Settings']];

function App() {
  useStore();
  const route = useRoute();
  const path = route.split('?')[0];
  useEffect(() => { window.scrollTo(0, 0); if (S.ready && path !== S.settings.lastRoute && path.startsWith('/s/')) saveSettings({ lastRoute: path }); }, [path]);
  if (!S.ready) return <div class="main" aria-busy="true"><div class="skeleton" style={{ height: '52px', width: '60%', marginTop: '1.5rem' }} /><div class="skeleton" style={{ height: '200px', marginTop: '1.4rem' }} /><div class="skeleton" style={{ height: '120px', marginTop: '1rem' }} /><div class="skeleton" style={{ height: '120px', marginTop: '1rem' }} /></div>;
  const active = (p: string) => (p === '/' ? path === '/' || path === '' : path.startsWith(p));
  const subjActive = (sid: string) => path.startsWith(`/s/${sid}`);
  const streak = streakDays();
  const sideSubj = (sid: string, href: string, long: string, short: string, color: string, on: boolean, icon?: string) => (
    <a href={href} class={on ? 'on' : ''} style={{ '--c': color } as any} aria-current={on ? 'page' : undefined}>
      <span style={{ color: on ? undefined : color, display: 'grid', placeItems: 'center', width: '21px', height: '21px', fontSize: '1.1rem' }}><SubjectGlyph sid={sid} icon={icon} /></span>
      <span class="lbl-long">{long}</span><span class="lbl-short">{short}</span>
    </a>
  );
  return (
    <div class="app">
      <nav class="side" aria-label="Main">
        <a class="brand" href="#/" aria-label="Finals Study home"><div class="logo">f</div><div class="brand-name">Finals Study<small>Exam preparation</small></div></a>
        {NAV.map(([p, ic, l]) => <a href={'#' + p} class={active(p) ? 'on' : ''} aria-current={active(p) ? 'page' : undefined}><Icon n={ic} />{l}</a>)}
        <hr />
        <div class="sec">Subjects</div>
        {sideSubj('aphg', '#/s/aphg', 'AP Human Geography', 'APHG', '#10b981', subjActive('aphg') && !path.includes('/teacher'))}
        <a href="#/s/aphg/teacher" class={path.includes('/teacher') ? 'on' : ''}><Icon n="star" /><span class="lbl-long">Teacher’s Guide</span><span class="lbl-short">Teacher</span></a>
        {sideSubj('ush2', '#/s/ush2', 'U.S. History', 'US Hist', '#f59e0b', subjActive('ush2'))}
        {S.customSubjects.map((s) => sideSubj(s.id, `#/s/${s.id}`, s.name, s.short, s.color, subjActive(s.id), s.icon))}
        <div class="side-foot">
          <div class="streak-card"><span class="flame"><Icon n="flame" /></span><div><b>{streak}</b> day{streak === 1 ? '' : 's'}<div class="tiny muted">{streak ? 'Study streak — keep it going' : 'Study today to start a streak'}</div></div></div>
        </div>
      </nav>
      <main class="main" key={path}>
        {storageProblem() && (
          <div class="banner bad" role="alert" data-testid="storage-banner" style={{ marginBottom: '1rem' }}>
            <div class="row" style={{ alignItems: 'flex-start', gap: '.6rem' }}><span style={{ color: 'var(--bad)', display: 'grid' }}><Icon n="alert" /></span><span class="grow small">{storageProblem()}</span></div>
            {(S.needsReload || S.unsaved > 0) && (
              <div class="row wrap" style={{ gap: '.5rem', marginTop: '.7rem', paddingLeft: '1.85rem' }}>
                {S.needsReload ? <button class="btn sm" onClick={() => location.reload()}>Reload</button> : <><button class="btn sm" onClick={() => retryPending()}>Retry saving</button><a class="btn sm ghost" href="#/settings">Export backup</a></>}
              </div>
            )}
          </div>
        )}
        <Page route={route} />
      </main>
      <nav class="bnav" aria-label="Tabs">
        {NAV.map(([p, ic, l]) => <a href={'#' + p} class={active(p) ? 'on' : ''} aria-current={active(p) ? 'page' : undefined}><Icon n={ic} />{l}</a>)}
      </nav>
      <ToastHost />
    </div>
  );
}

applyTheme();
let lastSettings = S.settings;
subscribe(() => { if (S.settings !== lastSettings) { lastSettings = S.settings; applyTheme(); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
render(<App />, document.getElementById('app')!);
loadAll().then(() => { applyTheme(); requestPersistence(); });

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.hostname.match(/^(localhost|127\.)/) ) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW registration failed', e));
} else if ('serviceWorker' in navigator && new URLSearchParams(location.search).has('sw')) {
  navigator.serviceWorker.register('./sw.js');
}
