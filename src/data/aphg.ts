import type { Subject, Topic, Unit, Vocab } from '../types';
import type { SetQ } from './aphgSetTypes';
import { SET1 } from './aphgSet1';
import { SET2 } from './aphgSet2';
import { SET3 } from './aphgSet3';
import { aphgImage } from './aphgImages';
import { GLOSSARY } from './aphgGlossary';

// AP Human Geography content = the student's 139-question study set (two uploaded documents).
// Questions 33, 51 and 69 were not in either document, so 136 are included.
// The documents contained no answer key: every answer was determined by the app.
export const APHG_SET: SetQ[] = [...SET1, ...SET2, ...SET3].sort((a, b) => a.n - b.n);
export const APHG_SET_TOTAL = 139;
export const APHG_MISSING = Array.from({ length: APHG_SET_TOTAL }, (_, i) => i + 1).filter((n) => !APHG_SET.some((q) => q.n === n));
export const APHG_REVIEW = APHG_SET.filter((q) => q.c === 'r').map((q) => q.n);

const TOPICS: Record<string, Record<string, { title: string; explanation: string }>> = {
  u1: {
    maps: { title: 'Maps, Projections and Map Types', explanation: 'Every flat map distorts the round Earth. Know Mercator vs. Robinson, map scale, and thematic map types (choropleth, cartogram, topographic), plus GIS and GPS.' },
    data: { title: 'Geographic Data and the Census', explanation: 'Where geographic data comes from (censuses, surveys) and what can be mapped with it. A GIS needs a location field such as a ZIP code.' },
    regions: { title: 'Formal, Functional and Vernacular Regions', explanation: 'Formal = official borders or one shared trait; functional = organized around a node; vernacular = defined by people’s perceptions.' },
    scale: { title: 'Scale of Analysis', explanation: 'The same data looks different at the local, county, state or national scale. Choose the scale that fits the decision.' },
    'human-env': { title: 'Human–Environment Interaction', explanation: 'Possibilism vs. environmental determinism, sustainability, and how nature and society shape each other.' },
    distance: { title: 'Distance and Time–Space Compression', explanation: 'Absolute distance stays fixed, but faster transport and communication shrink relative distance.' },
    location: { title: 'Absolute and Relative Location', explanation: 'Absolute location uses coordinates or an address; relative location describes a place by its relation to landmarks or other places.' },
  },
  u2: {
    distribution: { title: 'Population Distribution and Density', explanation: 'Arithmetic, physiological and agricultural density; carrying capacity; why people cluster near water and fertile land.' },
    growth: { title: 'Population Growth and the DTM', explanation: 'Birth and death rates, RNI, the five stages of the demographic transition model, and the epidemiologic transition.' },
    composition: { title: 'Population Composition and Pyramids', explanation: 'Population pyramids, youth and elderly dependency ratios, and the effects of aging populations.' },
    theories: { title: 'Malthus and Neo-Malthusians', explanation: 'Malthus’s food-vs-population theory, positive and preventive checks, and modern neo-Malthusian concerns.' },
    policies: { title: 'Population Policies', explanation: 'Pronatalist policies raise birth rates; antinatalist policies lower them. Know China’s one-child policy and its unintended effects.' },
    migration: { title: 'Migration', explanation: 'Push and pull factors, voluntary vs. forced migration, refugees, asylum seekers, guest workers, step and chain migration, and remittances.' },
  },
  u3: {
    landscape: { title: 'Cultural Landscapes', explanation: 'The visible imprint of culture on a place: buildings, signs, layered history (sequent occupance).' },
    diffusion: { title: 'Types of Diffusion', explanation: 'Relocation, expansion, hierarchical, contagious and stimulus diffusion, with real examples.' },
    language: { title: 'Language', explanation: 'How languages spread through trade, colonialism and migration; lingua francas; language revival.' },
    religion: { title: 'Religion', explanation: 'How universalizing religions spread, and how religion shapes architecture and sacred spaces.' },
    identity: { title: 'Ethnicity and Cultural Attitudes', explanation: 'Ethnic enclaves and clusters, ethnocentrism vs. cultural relativism.' },
  },
  u5: {
    practices: { title: 'Agricultural Practices', explanation: 'Sustainable farming methods such as terracing, and herding practices such as transhumance.' },
  },
  u6: {
    urbanization: { title: 'Urbanization', explanation: 'Why cities grow, why growth is fastest in less developed countries, and the strains rapid migration puts on cities.' },
  },
  u7: {
    development: { title: 'Measuring Development', explanation: 'Education, literacy and enrollment as social indicators of development.' },
    gender: { title: 'Women and Development', explanation: 'How women’s roles, health care and education change as countries develop, and the link to falling fertility.' },
    economy: { title: 'Labor and Economic Change', explanation: 'Where labor-intensive industry locates and why working-age population growth matters.' },
    sustainability: { title: 'Sustainable Development', explanation: 'Trends that reduce environmental harm while supporting development.' },
  },
};

// Spread the correct answer across positions A–D in a fixed, repeatable way.
function toQuestion(s: SetQ): Unit['questions'][number] {
  const pos = (s.n * 7) % 4;
  const choices = [...s.d];
  choices.splice(pos, 0, s.a);
  return {
    difficulty: s.c === 'r' ? 3 : s.s ? 2 : 1,
    stem: s.q, choices, answer: pos, explanation: s.e, topic: s.t,
    num: s.n, clue: s.k, terms: s.v, confidence: s.c === 'r' ? 'review' : 'high',
    ...(s.s ? { stimulus: s.s } : {}), ...(aphgImage(s.n) ? { image: aphgImage(s.n) } : {}), ...(s.m ? { tip: s.m } : {}), ...(s.r ? { reviewNote: s.r } : {}),
  };
}

// Each glossary term belongs to the unit where the set uses it most (ties → lower unit).
const termUnit = new Map<string, string>();
{
  const counts = new Map<string, Map<string, number>>();
  for (const s of APHG_SET) for (const t of s.v) {
    const m = counts.get(t) ?? new Map<string, number>(); m.set(s.u, (m.get(s.u) ?? 0) + 1); counts.set(t, m);
  }
  for (const [t, m] of counts) termUnit.set(t, [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]);
}

function build(id: string, num: number, title: string, summary: string): Unit {
  const qs = APHG_SET.filter((s) => s.u === id);
  const topicDefs = TOPICS[id] ?? {};
  const topics: Topic[] = Object.entries(topicDefs).map(([tid, def]) => {
    const tq = qs.filter((s) => s.t === tid);
    const terms = [...new Set(tq.flatMap((s) => s.v))];
    return {
      id: tid, title: def.title, explanation: def.explanation,
      keyPoints: tq.map((s) => `#${s.n}: ${s.e}`),
      examples: terms.map((t) => `${t}: ${GLOSSARY[t] ?? ''}`),
      takeaways: tq.filter((s) => s.m).map((s) => `#${s.n}: ${s.m}`),
    };
  }).filter((t) => t.keyPoints.length);
  const vocab: Vocab[] = [...termUnit].filter(([, u]) => u === id).map(([t]) => ({ term: t, def: GLOSSARY[t] ?? '' })).sort((a, b) => a.term.localeCompare(b.term));
  const sum = qs.length
    ? `${summary} Study set: ${qs.length} question${qs.length === 1 ? '' : 's'} (${qs.map((s) => '#' + s.n).join(', ')}).`
    : `${summary} None of the questions in your 139-question study set are from this unit.`;
  return { id, num, title, summary: sum, topics, vocab, questions: qs.map(toQuestion) };
}

const u1 = build('u1', 1, 'Thinking Geographically', 'Maps, geographic data, regions and scales of analysis.');
const u2 = build('u2', 2, 'Population and Migration Patterns and Processes', 'Where people live, how populations grow and change, and why people move.');
const u3 = build('u3', 3, 'Cultural Patterns and Processes', 'How culture spreads, and how language, religion and ethnicity shape landscapes.');
const u4 = build('u4', 4, 'Political Patterns and Processes', 'States, nations, boundaries and governance.');
const u5 = build('u5', 5, 'Agriculture and Rural Land-Use Patterns and Processes', 'Agricultural practices and rural land use.');
const u6 = build('u6', 6, 'Cities and Urban Land-Use Patterns and Processes', 'How and why cities grow.');
const u7 = build('u7', 7, 'Industrial and Economic Development Patterns and Processes', 'Development, labor and sustainability.');

export const APHG: Subject = {
  id: 'aphg', name: 'AP Human Geography', short: 'APHG', color: '#10b981', icon: '\u{1F30D}', builtin: true,
  description: `Your ${APHG_SET_TOTAL}-question study set (${APHG_SET.length} included; #${APHG_MISSING.join(', #')} were not in your files). Answers were determined by the app — your source had no answer key.`,
  units: [u1, u2, u3, u4, u5, u6, u7],
};
