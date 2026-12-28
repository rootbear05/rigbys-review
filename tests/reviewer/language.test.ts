// Rules of language behind the questions: false statements that are really false, sentences that can stand alone, terms that are terms.
import { describe, expect, it } from 'vitest';
import { flip, isInstruction, isName, sentencesOf, weakness, withoutLead } from '@/features/reviewer/language';
import { isTerm } from '@/features/reviewer/facts';
import { notJoined, termRe } from '@/features/reviewer/likeness';
import { allQuestions, allTopics, reviewer } from './helpers';
import { browserParts } from '../importer/helpers';

const turned = (s: string) => flip(s)?.text ?? null;
describe('turning a sentence into its opposite', () => {
  it('"same" and "different" with the right article', () => {
    expect(turned('The mass of the electron is different from the mass of the proton.')).toBe('The mass of the electron is the same as the mass of the proton.');
    expect(turned('Both states have the same energy.')).toBe('Both states have a different energy.');
    expect(turned('The charge of the two particles is different.')).toBe('The charge of the two particles is the same.');
    // "two same states" is no English
    expect(turned('There are two different states.')).toBeNull();
  });
  it('other pairs', () => {
    expect(turned('The pressure increases when the gas is heated.')).toBe('The pressure decreases when the gas is heated.');
    expect(turned('Water boils at a lower temperature on a mountain.')).toBe('Water boils at a higher temperature on a mountain.');
    expect(turned('The cat sat on the mat.')).toBeNull();
    expect(turned('As always, the strategy is to guess a function.')).toBeNull();
  });
});

describe('sentences that need the ones around them', () => {
  it.each([
    ['Water boils at 100 °C at sea level.', false], ['The electron has a negative charge.', false], ['Plants absorb water through their roots.', false], ['Magellan reached the islands and was killed in Mactan.', false],
    ['The general surrendered after the city burned.', false], ['Bees pollinate the flowers of many trees.', false], ['The types of rocks on the surface of the moon.', true],
    ['This is the reason for it.', true], ['It follows that the energy is constant.', true], ['He was born in 1887.', true],
    ['Find the energy of the electron.', true],
  ])('%s', (s, weak) => { expect(!!weakness(s), String(weakness(s))).toBe(weak); });
  it('what only leads to a sentence is left out', () => {
    const rest = 'The energy of the system is constant.', low = 'the energy of the system is constant.';
    for (const lead of ['As we saw in the last chapter, ', 'As you have learned, ', 'As mentioned earlier, ', 'As shown in Figure 2.3, ', 'In the previous lesson, we learned that ', 'We know that ', 'It is important to remember that ', 'It should be noted that ', 'Keep in mind that ',
      'In fact, ', 'However, as we have already seen, ', 'Note that ', 'As always, ', 'By the same token, ', 'On the other hand, ', 'Once again, ', 'Again, ', 'Rather, ']) expect(withoutLead(lead + low), lead).toBe(rest);
    // these belong to the sentence
    for (const s of ['As the gas cools, its volume becomes smaller.', 'As we climb, the air becomes thinner.', 'In the first chapter Rizal comes home.', 'We see things because light enters the eye.', 'It is known as the powerhouse of the cell.']) expect(withoutLead(s)).toBe(s);
  });
  it('what nobody can understand without the sentence before is not asked', () => {
    for (const s of ['If they are identical bosons, the ground state is unchanged.', 'In quantum mechanics the situation is fundamentally different.', 'The idea is to factor the term in square brackets.', 'In practice there will be hundreds of them in one crystal.', 'If these were numbers, it would be easy.', '[The first term is left out of the sum.']) expect(weakness(s), s).toBe('speaks about the sentence before');
    for (const s of ['If the particles are identical bosons, the ground state is unchanged.', 'The situation of the farmers became worse after the war.', 'The function of brackets in a sentence is to add a remark.', 'In the crust of the earth there are three kinds of rocks.']) expect(weakness(s), s).toBeNull();
  });
  it.each([
    'Group velocity is the speed of the whole packet.', 'Complete combustion of a fuel produces carbon dioxide and water.', 'State functions depend only on the present state of the system.', 'Set theory is a branch of mathematics about collections.',
    'Stop codons end the making of a protein.', 'Start codons show where the protein begins.', 'Study design decides what a study can prove.', 'Balance sheets show what a company owns and owes.', 'Open systems exchange matter and energy with their surroundings.',
    'Practice makes the movements faster.', 'Place value is the value of a digit by its position.', 'Factor analysis reduces many variables to a few.', 'Express trains stop only at large stations.', 'Press freedom was restored in 1986.', 'Group 17 elements are called halogens.',
    'State and local governments collect taxes.', 'Trace elements are needed in small amounts.', 'Substitute goods are goods that can replace each other.', 'Circle graphs show the parts of a whole.', 'Check digits are used to find errors in numbers.', 'Order matters when two matrices are multiplied.',
    'Plants usually absorb water through their roots.', 'Forces acting on a body change its motion.', 'Plants such as ferns have no seeds.', 'Press releases inform the public.', 'Set A contains all the even numbers.', 'Plan A needs more money than plan B.', 'Process control keeps the quality of a product constant.',
  ])('says something, although it could begin an order: %s', (s) => { expect([isInstruction(s), weakness(s)]).toEqual([false, null]); });
  it.each([
    'Calculate the energy of the state.', 'Label the parts of the cell.', 'Group the words by their first letter.', 'State the law of conservation of mass.', 'Name 3 elements found in water.', 'Name three planets that have rings.', 'List 5 causes of the war.', 'List common causes of fever.', 'List reasons the war began.',
    'Match cell parts with their functions.', 'Match shapes with names.', 'Use words you know.', 'Use tools with care.', 'Label diagrams that show the heart.', 'Group objects that are alike.', 'Compare and contrast the two cells.', 'Set and maintain goals for the week.',
    'Balance mass number and charge number.', 'Practice daily so your hands learn the moves.', 'Study notes before class starts.', 'State whether each sentence is true.', 'Turn left when the light changes.', 'Open windows when it rains.', 'Plot vertex, intercepts, and additional points for accuracy.',
    'Record results in a table.', 'Label A and B on the diagram of the heart.', 'Measure gas flow in the pipe.', 'Substitute values into the formula.', 'Use data from the table to answer the question.', 'Explain why the sky is blue.', 'Show that the sum of two even numbers is even.',
  ])('is an order: %s', (s) => { expect(isInstruction(s)).toBe(true); });
  it('a sentence that tells the reader what to do is no fact either', () => {
    for (const s of ['Love the life given by God to you.', 'Student A earned a grade of 99 in the first test.', 'If you doubt that this is a solution, by all means check it!', 'Helps younger generations connect with elders and community identity.', 'Changes the color of the leaf when it is cold.']) expect(weakness(s), s).not.toBeNull();
  });
  it('names that begin with a verb are names', () => {
    for (const t of ['group velocity', 'Set theory', 'Complete combustion', 'Stop codon', 'State function', 'Open system', 'Study design', 'Place value', 'Balance sheet', 'Set of integers']) expect(isTerm(t), t).toBe(true);
    for (const t of ['Complete the table', 'Complete sentences', 'Identify the element', 'Balance mass number', 'Set up inequalities', 'Graph function', 'Use caution', 'State facts', 'Practice daily']) expect(isTerm(t), t).toBe(false);
  });
  it('bold words are names, bold advice is not', () => {
    for (const t of ['wave function', 'fine structure', 'phase shift', 'Dirac delta function', 'selection rule', 'Born approximation', 'active transport', 'odd function', 'ground state', 'charge density', 'cross section', 'range', 'love']) expect(isName(t), t).toBe(true);
    for (const t of ['Never touch wires', 'span the space', 'prices rise', 'commute', 'mean', 'Explain', 'they agree', 'Do not run']) expect(isName(t), t).toBe(false);
  });
  it('sentences end at a full stop, not at a shortening or an initial', () => {
    expect(sentencesOf('Dr. Bohr worked in Copenhagen, e.g. on the atom. In 1922 he got the prize. J. J. Thomson found the electron.')).toHaveLength(3);
  });
});

it('a term inside a longer word is not that term', () => {
  const at = (s: string, t: string) => { const m = termRe(t).exec(s); return !!m && notJoined(s, m.index, m[0].length); };
  expect(at('The wave function is normalized.', 'wave function')).toBe(true);
  expect(at('A time-independent potential is given.', 'independent')).toBe(false);
});

describe('from text to questions', () => {
  const BOOK = (more = '') => `# Atoms\n\n## Parts\nThe nucleus is the small and heavy center of an atom. A proton is a particle with a positive charge in the nucleus. A neutron is a particle without a charge in the nucleus. An electron is a light particle with a negative charge that moves around the nucleus.\n${more}`;
  it('describing words are mixed with describing words, not with things', async () => {
    browserParts();
    const b = await reviewer('atoms.md', BOOK('\n## Words\nMagnetic means that iron is attracted. Radioactive means that the nucleus decays by itself. Stable means that the nucleus never decays.\n'));
    for (const q of allQuestions(b).filter((x) => x.type === 'multiple_choice')) {
      const d = q.data as { choices: string[]; answer: number };
      expect(new Set(d.choices.map((c) => c.toLowerCase())).size, q.prompt).toBe(d.choices.length);
      expect(d.answer).toBeGreaterThanOrEqual(0);
    }
  });
  it('short lines without any marks are headings when they look like titles', async () => {
    const text = 'Notes on physics\n\nTypes of forces\nA contact force is a force between two things that touch each other. Friction is a force that slows down things that slide.\n\nKinds of chemical changes\nA combustion is a reaction in which a fuel burns with oxygen. A decomposition is a reaction in which one substance breaks into several.\n';
    const b = await reviewer('notes.txt', text);
    expect(JSON.stringify(allTopics(b).map((t) => [t.name, t.sections.map((s) => [s.title, s.items.filter((i) => i.kind === 'heading').map((i) => i.text)])]))).toMatch(/Types of forces.*Kinds of chemical changes/);
  });
  it('every question has an answer, and the quiz show can use it as it is', async () => {
    const b = await reviewer('atoms.md', BOOK());
    const qs = allQuestions(b);
    expect(qs.length).toBeGreaterThan(12);
    for (const q of qs) {
      const d = q.data as Record<string, any>;
      const answer = q.type === 'multiple_choice' ? d.choices[d.answer] : q.type === 'fill_blank' ? d.blanks?.[0]?.[0] : q.type === 'matching' ? d.pairs?.length : q.type === 'short_answer' ? d.model : q.type === 'enumeration' ? d.answers?.length : d.answer;
      expect(answer !== undefined && answer !== '' && answer !== 0, `${q.type}: ${q.prompt}`).toBe(true);
    }
    expect(allTopics(b).every((t) => t.sections.length > 0)).toBe(true);
  });
});
