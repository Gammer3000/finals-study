import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import './styles.css';
import { S, loadAll, useStore, saveSettings, subject, subscribe } from './store';
import { useRoute, Icon, ToastHost, Empty } from './ui';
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
  if (!S.ready) return <div class="main"><div class="skeleton" style={{ height: '160px', marginTop: '2rem' }} /><div class="skeleton" style={{ height: '90px', marginTop: '1rem' }} /><div class="skeleton" style={{ height: '90px', marginTop: '1rem' }} /></div>;
  const active = (p: string) => (p === '/' ? path === '/' || path === '' : path.startsWith(p));
  const subjActive = (sid: string) => path.startsWith(`/s/${sid}`);
  return (
    <div class="app">
      <nav class="side" aria-label="Main">
        <div class="brand"><div class="logo">F</div>Finals Study</div>
        {NAV.map(([p, ic, l]) => <a href={'#' + p} class={active(p) ? 'on' : ''}><Icon n={ic} />{l}</a>)}
        <div class="sec">Subjects</div>
        <a href="#/s/aphg" class={subjActive('aphg') && !path.includes('/teacher') ? 'on' : ''}><span>{'\u{1F30D}'}</span>AP Human Geography</a>
        <a href="#/s/aphg/teacher" class={path.includes('/teacher') ? 'on' : ''}><Icon n="star" />Teacher’s Guide</a>
        <a href="#/s/ush2" class={subjActive('ush2') ? 'on' : ''}><span>{'\u{1F985}'}</span>U.S. History II</a>
        {S.customSubjects.map((s) => <a href={`#/s/${s.id}`} class={subjActive(s.id) ? 'on' : ''}><span>{s.icon}</span>{s.name}</a>)}
      </nav>
      <main class="main" key={path}><Page route={route} /></main>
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
