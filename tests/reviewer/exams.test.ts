// Quizzes and exams the way teachers really type them: the questions, choices and answers must come out right.
import { beforeAll, describe, expect, it } from 'vitest';
import { browserParts } from '../importer/helpers';
import { asked, reviewer } from './helpers';

beforeAll(browserParts);
const quiz = async (name: string, text?: string) => asked(await reviewer(name, text));

describe('exams with their answers in the same file', () => {
  it('parts that start again at 1, with the answers in one line per part', async () => {
    const q = await quiz('Chem long test.txt');
    expect(q).toHaveLength(7);
    expect(q).toContain('multiple_choice | Which particle has no charge? | neutron');
    expect(q).toContain('multiple_choice | What is the atomic number of carbon? | 6');
    expect(q).toContain('multiple_choice | Which bond shares electrons? | covalent');
    expect(q).toContain('identification | A substance made of only one kind of atom. | Element');
    expect(q).toContain('identification | The number of protons in an atom. | Atomic number');
    expect(q).toContain('problem_solving | How many moles are in 36 g of water (18 g/mol)? | 2 mol');
    expect(q).toContain('problem_solving | What is the mass of 0.5 mol of NaCl (58.44 g/mol)? | 29.22 g');
  });

  it('answers under each question and the right choice in bold', async () => {
    const q = await quiz('Economics quiz answered.md');
    expect(q).toHaveLength(6);
    expect(q).toContain('multiple_choice | What happens to quantity demanded when price rises? | It falls');
    expect(q).toContain('multiple_choice | Which good has the most elastic demand? | A brand of soda');
    expect(q).toContain('identification | Goods that are used together, such as printers and ink. | Complementary goods');
    expect(q).toContain('fill_blank | When income rises, demand for ___ goods rises and demand for ___ goods falls. | normal, inferior');
    expect(q.find((x) => x.includes('total revenue'))).toMatch(/^problem_solving .*\| 2000 ₱$/);
  });

  it('a whole midterm: choices in one line, blanks in front of the number, matching, enumeration with ranges', async () => {
    const b = await reviewer('General Biology Midterm.txt');
    const q = asked(b);
    expect(q).toHaveLength(14);
    expect(q).toContain('multiple_choice | Which organelle makes most of the ATP of the cell? | Mitochondrion');
    expect(q).toContain('identification | The jelly-like fluid that fills the cell. | Cytoplasm');
    expect(q).toContain('true_false | All cells have a nucleus. | false');
    expect(q).toContain('multiple_choice | What goes with “Storage of water”? | Vacuole');
    expect(q.find((x) => x.startsWith('matching'))).toContain('Breaks down waste=Lysosome');
    expect(q).toContain('enumeration | Give the three stages of interphase. | G1 phase, S phase, G2 phase');
    expect(q).toContain('enumeration | Name the two types of cell division. | Mitosis, Meiosis');
    // the essay has no answer in the file: it is kept, not guessed
    expect(b.open.flatMap((o) => o.items.map((x) => x.text)).join()).toContain('Explain why cells must stay small');
  });

  it('Filipino exams', async () => {
    const q = await quiz('Pagsusulit sa Filipino.txt');
    expect(q).toEqual(expect.arrayContaining([
      'true_false | Si Francisco Balagtas ang sumulat ng Noli Me Tangere. | false',
      'multiple_choice | Sino ang tinaguriang Ama ng Wikang Pambansa? | Manuel L. Quezon',
      'enumeration | Ibigay ang tatlong bahagi ng maikling kuwento. | Simula, Gitna, Wakas',
    ]));
    expect(q).toHaveLength(6);
  });

  it('numbers that go on through the parts and one line with all answers', async () => {
    const q = await quiz('Quiz with loose key.txt');
    expect(q).toHaveLength(5);
    expect(q).toContain('multiple_choice | Which storage is the fastest? | RAM');
    expect(q).toContain('true_false | A byte has four bits. | false');
  });

  it('matching type and underlined words in a web page, with the key in a table', async () => {
    const q = await quiz('geography matching.html');
    expect(q).toHaveLength(8);
    expect(q).toContain('multiple_choice | Match the country with its capital. / What goes with “Indonesia”? | Jakarta');
    expect(q).toContain('modified_true_false | The capital of the Philippines is Cebu. | false: Manila');
    expect(q).toContain('modified_true_false | The longest river in the world is the Nile. | true');
  });

  it('identification, true or false and enumeration with the answers at the end', async () => {
    const q = await quiz('World History Quiz.txt');
    expect(q).toHaveLength(8);
    expect(q).toContain('multiple_choice | The Magna Carta was signed in what year? | 1215');
    expect(q).toContain('identification | The trade route that connected China to the Mediterranean. | Silk Road');
    expect(q).toContain('enumeration | Give the three estates of French society. | Clergy, Nobility, Commoners');
  });

  it('other ways to mark the right choice', async () => {
    const star = await quiz('star.txt', '1. Which gas do plants take in?\na. Oxygen\n*b. Carbon dioxide\nc. Nitrogen\n2. Which planet is the largest?\n*a. Jupiter\nb. Mars\nc. Venus\n');
    expect(star).toEqual(['multiple_choice | Which gas do plants take in? | Carbon dioxide', 'multiple_choice | Which planet is the largest? | Jupiter']);
    const aiken = await quiz('aiken.txt', 'What is the powerhouse of the cell?\nA. Nucleus\nB. Mitochondrion\nC. Ribosome\nANSWER: B\n\nWhich blood cells carry oxygen?\nA. Red blood cells\nB. White blood cells\nC. Platelets\nANSWER: A\n');
    expect(aiken).toEqual(['multiple_choice | What is the powerhouse of the cell? | Mitochondrion', 'multiple_choice | Which blood cells carry oxygen? | Red blood cells']);
    const below = await quiz('below.txt', 'Quiz\n1. The force that pulls objects toward the Earth.\nAnswer: Gravity\n2. The unit of force in the SI system.\nAnswer: Newton\n3. The product of mass and velocity.\nAnswer: Momentum\n');
    expect(below).toHaveLength(3);
    expect(below).toContain('identification | The unit of force in the SI system. | Newton');
  });
});

describe('what must not be taken for a quiz', () => {
  it('numbered steps and numbered facts', async () => {
    const b = await reviewer('Steps.txt', 'The Scientific Method\n\nThe scientific method is a way to answer questions about nature.\n\nSteps\n1. Make an observation.\n2. Form a hypothesis.\n3. Test the hypothesis with an experiment.\n4. Draw a conclusion.\n');
    expect(asked(b)).toEqual([]);
    expect(b.open).toEqual([]);
  });

  it('a table of numbers', async () => {
    const b = await reviewer('Scores.md', '# Scores\n\n| Student | Score |\n|---|---|\n| 1. | 3.00 |\n| 2. | 2.75 |\n| 3. | 1.50 |\n| 4. | 2.25 |\n');
    expect(asked(b)).toEqual([]);
  });

  it('questions without answers wait for an answer key', async () => {
    const b = await reviewer('Quiz 7.txt', 'Quiz 7\nIdentification\n1. The largest organ of the human body.\n2. The pigment that gives skin its color.\n3. The outer layer of the skin.\n');
    expect(asked(b)).toEqual([]);
    expect(b.open.flatMap((o) => o.items)).toHaveLength(3);
  });
});
