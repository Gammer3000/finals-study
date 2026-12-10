export type Source = 'builtin' | 'teacher' | 'generated' | 'custom';

export interface Vocab { term: string; def: string; example?: string; starred?: boolean }

export interface Topic {
  id: string;
  title: string;
  explanation: string;
  keyPoints: string[];
  examples?: string[];
  models?: { name: string; desc: string }[];
  takeaways?: string[];
  people?: { name: string; desc: string }[];
  events?: { date: string; desc: string }[];
}

export interface Question {
  id: string;
  subject: string;
  unit: string;
  topic?: string;
  difficulty: 1 | 2 | 3;
  stem: string;
  choices: string[];
  answer: number;
  explanation: string;
  source: Source;
  docId?: string;
  // Study-set extras (AP Human Geography 139-question set)
  num?: number; // original question number in the source set
  stimulus?: string; // description of the map/table/chart/photo the question is based on
  image?: string; // picture of that map/table/chart/photo (path relative to the app)
  clue?: string;
  tip?: string;
  terms?: string[];
  confidence?: 'high' | 'review'; // answers are app-determined; 'review' = more than one choice is defensible
  reviewNote?: string;
}

export interface Unit {
  id: string;
  num: number;
  title: string;
  period?: string;
  summary: string;
  topics: Topic[];
  vocab: Vocab[];
  questions: Omit<Question, 'subject' | 'unit' | 'source' | 'id'>[];
  custom?: boolean;
}

export interface Subject {
  id: string;
  name: string;
  short: string;
  color: string;
  icon: string;
  builtin: boolean;
  description: string;
  units: Unit[];
}

export interface Card {
  id: string;
  subject: string;
  unit: string;
  front: string;
  back: string;
  source: Source;
  docId?: string;
  createdAt?: number;
}

export interface CardState {
  id: string;
  ease: number;
  interval: number; // days
  due: number; // ms
  reps: number;
  lapses: number;
  status: 'new' | 'known' | 'practice';
  last: number;
}

export interface Attempt {
  id: string;
  ts: number;
  subject: string;
  unit: string;
  topic?: string;
  qid: string;
  correct: boolean;
  mode: string;
  source: Source;
}

export interface Session {
  id: string;
  ts: number;
  subject: string;
  mode: 'quiz' | 'exam' | 'flashcards' | 'teacher-study' | 'teacher-quiz' | 'teacher-exam' | 'everything';
  title: string;
  score?: number;
  total?: number;
  durationSec?: number;
  units?: Record<string, { correct: number; total: number }>;
}

export type ExtractStatus = 'ok' | 'partial' | 'failed' | 'unsupported' | 'pending';

export interface Doc {
  id: string;
  name: string;
  type: string;
  ext: string;
  size: number;
  subject: string; // subject id or ''
  unit: string; // unit id or ''
  createdAt: number;
  text: string;
  status: ExtractStatus;
  error?: string;
  pages?: number;
  role?: 'teacher-guide' | 'answer-key' | 'material';
  emph?: number[];
  generated?: { cards: number; questions: number; terms: number; at: number };
}

export interface DocBlob { id: string; blob: Blob }

export interface TQChoice { label: string; text: string }
export type AnswerSource = 'teacher' | 'answer-key' | 'manual' | 'independent' | null;

export interface TeacherQuestion {
  id: string;
  docId: string;
  order: number; // global order within doc
  num: string; // original number as printed
  stem: string;
  choices: TQChoice[];
  answer: string | null; // label
  answerSource: AnswerSource;
  explanation?: string;
  explanationSource?: 'teacher' | 'generated';
  unit: string;
  unitSource: 'auto' | 'manual' | '';
  flags: string[];
  reviewed?: boolean;
  raw: string;
}

export interface SubjectConfig {
  id: string; // subject id
  hiddenUnits: string[];
  examUnits: string[]; // empty => all visible
  customUnits: Unit[];
  examDate?: string;
}

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  accent: string;
  font: 'system' | 'inter' | 'serif' | 'rounded' | 'mono';
  textScale: number;
  animations: 'full' | 'reduced' | 'off';
  sound: boolean;
  haptics: boolean;
  lastRoute?: string;
  dataVersion: number;
}
