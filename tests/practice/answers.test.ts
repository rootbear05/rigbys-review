import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { fuzzyEquals, looseEquals, normalizeText, sha256Hex } from '@/utils';

describe('comparing typed answers', () => {
  it('forgives small typos, articles, accents and plurals', () => {
    expect(fuzzyEquals('the Mitocondria', 'mitochondria')).toBe(true);
    expect(fuzzyEquals('Jose Rizal', 'José Rizal')).toBe(true);
    expect(fuzzyEquals('cells', 'cell')).toBe(true);
    expect(fuzzyEquals('checks & balances', 'Checks and Balances')).toBe(true);
    expect(fuzzyEquals('HCl + NaOH -> NaCl + H2O', 'HCl + NaOH → NaCl + H₂O')).toBe(true);
  });
  it('does not take a different term for a typo', () => {
    for (const [a, b] of [['alkene', 'alkane'], ['hypotonic', 'hypertonic'], ['photon', 'proton'], ['anion', 'cation'], ['sulfite', 'sulfate'], ['mitosis', 'meiosis'], ['ferrous', 'ferric'], ['intracellular', 'intercellular'], ['but-1-ene', 'but-2-ene'], ['afferent', 'efferent']]) {
      expect(fuzzyEquals(a, b), `${a} / ${b}`).toBe(false);
      expect(fuzzyEquals(b, a), `${b} / ${a}`).toBe(false);
    }
    expect(fuzzyEquals('covalant', 'covalent')).toBe(true);
    expect(fuzzyEquals('covalant', 'covalent', true)).toBe(false);
  });
  it('does not forgive a word that means something else', () => {
    const pairs = `independent dependent, compatible incompatible, conscious unconscious, stable unstable, sexual asexual, aerobic anaerobic, action reaction, change exchange, formation information, motion emotion, efficient coefficient, hydration dehydration, normality abnormality, production reproduction,
      increase decrease, inductive deductive, inflation deflation, ascending descending, internal external, intensive extensive, import export, include exclude, implicit explicit, inversion eversion, ingestion digestion, ingestion egestion, evolution revolution,
      induction reduction, reduction deduction, reduction production, conduction induction, expression repression, depression repression, respiration inspiration, injection rejection, attraction extraction, extraction retraction, association dissociation, perception reception, secretion excretion, prosecution persecution, affect effect, absorption adsorption, encryption decryption,
      methane ethane, methanol ethanol, dimethyl diethyl, heptanoic hexanoic, propanol propenol, chloride chlorine, chloride chlorate, sucrose sucrase, amine amide, amine imine, nucleotide nucleoside, molarity molality, endergonic exergonic, endothermic exothermic,
      hydrophobic hydrophilic, osteoblast osteoclast, metacarpal metatarsal, colostomy colectomy, arthritis arthrosis, ureter urethra, anterior interior, inferior interior, ventral central, lactose galactose, homeostasis hemostasis, insulin inulin, diploid haploid, dipeptide tripeptide, genotype phenotype, prokaryote eukaryote, artery arteriole, catabolism anabolism,
      conduction convection, elastic plastic, reflection refraction, electron electrode, neutron neuron, perimeter parameter, altitude latitude, binomial trinomial, maximum minimum, diffusion effusion, megahertz gigahertz, decimeter decameter,
      patriarchy matriarchy, monopoly monopsony, employer employee, lessor lessee, unicameral bicameral, emigration immigration, causal casual, northeast northwest`.split(',').map((x) => x.trim().split(' '));
    const s = (w: string) => (/s$/.test(w) ? w : `${w}s`);
    for (const [a, b] of pairs) {
      expect(fuzzyEquals(a, b), `${a} / ${b}`).toBe(false);
      expect(fuzzyEquals(b, a), `${b} / ${a}`).toBe(false);
      expect(fuzzyEquals(`the ${s(a)} of a cell`, `the ${s(b)} of a cell`), `${s(a)} / ${s(b)}`).toBe(false);
      expect(fuzzyEquals(a, a) && fuzzyEquals(b, b)).toBe(true);
    }
  });
  it('looks at every word of a longer name', () => {
    for (const [a, b] of [['RNA polymerase', 'DNA polymerase'], ['tRNA molecule', 'mRNA molecule'], ['AC circuit', 'DC circuit'], ['ADP synthase', 'ATP synthase'], ['NADH dehydrogenase', 'NADPH dehydrogenase'], ['north pole', 'south pole'], ['cell ball', 'cell wall'], ['strong acid', 'strong arid'], ['methyl alcohol', 'ethyl alcohol'], ['positive ion', 'positive ton']]) {
      expect(fuzzyEquals(a, b), `${a} / ${b}`).toBe(false);
      expect(fuzzyEquals(b, a), `${b} / ${a}`).toBe(false);
    }
    for (const [a, b] of [['cell wal', 'cell wall'], ['Heisenburg uncertainty principal', 'Heisenberg uncertainty principle'], ['Shrodinger equation', 'Schrödinger equation'], ['Emillio Aginaldo', 'Emilio Aguinaldo'], ['electromagnetic feild', 'electromagnetic field'], ['dna polymerse', 'DNA polymerase'], ['General McArthur', 'General MacArthur'], ['cell membrain', 'Cell Membrane'], ['kinetic enery', 'KINETIC ENERGY'], ['wave length', 'wavelength'], ['non polar', 'nonpolar']])
      expect(fuzzyEquals(a, b), `${a} / ${b}`).toBe(true);
  });
  it('still forgives the usual slips', () => {
    const slips = `definate definite, infinate infinite, flourine fluorine, nuetron neutron, recieve receive, atraction attraction, comutative commutative, oposite opposite, inmediate immediate, discribe describe, desease disease, enviroment environment, inviroment environment, preform perform, conbustion combustion, difusion diffusion, efficent efficient, hydrofobic hydrophobic, hydrophillic hydrophilic, photosinthesis photosynthesis, aceleration acceleration, cceleration acceleration, seperation separation, equilibrum equilibrium, ocurrence occurrence, sucesion succession, metabolizm metabolism, osteoblas osteoblast, reducton reduction, evoluton evolution, meiossis meiosis, mitosys mitosis, chlorid chloride, ethanl ethanol, isotop isotope, haemoglobin hemoglobin, centre center, colour color, caesium cesium, aluminium aluminum`.split(',').map((x) => x.trim().split(' '));
    for (const [a, b] of slips) expect(fuzzyEquals(a, b), `${a} / ${b}`).toBe(true);
  });
  it('takes one for many', () => {
    const many = 'nucleus nuclei, radius radii, bacterium bacteria, quantum quanta, spectrum spectra, phenomenon phenomena, criterion criteria, mitochondrion mitochondria, alga algae, vertebra vertebrae, hypothesis hypotheses, axis axes, vertex vertices, matrix matrices, theory theories, box boxes, class classes, gas gases, woman women'.split(',').map((x) => x.trim().split(' '));
    for (const [a, b] of many) { expect(fuzzyEquals(a, b), `${a} / ${b}`).toBe(true); expect(fuzzyEquals(b, a, true), `${b} / ${a}`).toBe(true); }
    expect(fuzzyEquals('cell nuclei', 'cell nucleus')).toBe(true);
    expect(fuzzyEquals('mass', 'mas')).toBe(false);
  });
  it('knows answers that are a single letter, a formula or another alphabet', () => {
    expect(fuzzyEquals('A', 'a')).toBe(true);
    expect(fuzzyEquals('a', 'b')).toBe(false);
    expect(fuzzyEquals('H2SO4', 'H₂SO₄')).toBe(true);
    expect(fuzzyEquals('細胞', '細胞')).toBe(true);
    expect(fuzzyEquals('細胞', '細菌')).toBe(false);
    expect(fuzzyEquals('клетка', 'Клетка')).toBe(true);
    expect(normalizeText('が')).toBe('が');
  });
  it('accepts a name with or without its short form', () => {
    expect(fuzzyEquals('DNA', 'Deoxyribonucleic acid (DNA)')).toBe(true);
    expect(fuzzyEquals('deoxyribonucleic acid', 'Deoxyribonucleic acid (DNA)')).toBe(true);
  });
  it('looks for the words that matter in longer answers', () => {
    expect(looseEquals('explain purpose', 'Explain the purpose')).toBe(true);
    expect(looseEquals('rice terraces of the cordilleras', 'Rice Terraces of the Philippine Cordilleras')).toBe(true);
    expect(looseEquals('type I', 'Type II')).toBe(false);
    expect(looseEquals('does not conduct electricity', 'Conducts electricity')).toBe(false);
    expect(looseEquals('banana', 'Explain the purpose')).toBe(false);
  });
});

describe('fingerprints of files', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('gives the same result without the browser’s own SHA-256', async () => {
    const samples = [new Uint8Array(0), new TextEncoder().encode('abc'), new Uint8Array(1000).map((_, i) => i * 7), new Uint8Array(64).fill(1), new Uint8Array(55).fill(9), new Uint8Array(56).fill(9)];
    vi.stubGlobal('crypto', {});
    for (const b of samples) expect(await sha256Hex(b)).toBe(createHash('sha256').update(b).digest('hex'));
  });
});
