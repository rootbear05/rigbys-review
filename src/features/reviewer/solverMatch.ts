// Which of the app's own problem makers fit a subtopic. They were written for calculus, chemistry, statistics and
// quantum physics, so a subtopic only gets one when its headings really name that skill.
import { hasGenerator } from '@/features/solvers/generators';

/** words that only a text about quantum physics has */
const Q = /\b(?:quantum|wave ?functions?|eigenstates?|schr[oö]dinger|hamiltonian|photons?|planck)\b/i;
/** [problem maker, words in the headings, words that must also appear in the text (optional), words that rule it out] */
const RULES: [string, RegExp, RegExp?, RegExp?][] = [
  // calculus
  ['diffcal.composite', /\bcomposit(?:e|ion)s?\b(?: of)?(?: functions?)?|\bfunction composition\b/i, /\bf\s*\(|function/i, /\b(?:rock|soil|atmosphere|music|essay|writing|art|photo)/i],
  ['diffcal.eval', /\b(?:evaluat(?:e|ing|ion)|value)\b.{0,20}\bfunctions?\b|\boperations? (?:on|of) functions\b|\breview (?:on|of) functions\b/i, /\bf\s*\(/i],
  ['diffcal.limitsInf', /\b(?:limits? at infinity|infinite limits?|asymptotes?)\b/i, /\blim/i],
  ['diffcal.limits', /\blimits?\b.{0,24}\b(?:theorems?|laws?|functions?|continuity)\b|\b(?:evaluating|computing|finding) limits?\b|\blimit theorems?\b|^limits?$/i, /\blim|→/i, /\b(?:speed|credit|age|time|legal|budget)\b/i],
  ['diffcal.increment', /\bincrement(?:s| method)?\b|\b(?:three|four|3|4)[- ]step (?:rule|method)\b|\bfirst principles?\b|\bdefinition of (?:the |a )?derivative\b/i, /\bderivative|Δ[xy]|f\s*\(/i],
  ['diffcal.tangent', /\b(?:tangent|normal) lines?\b|\bslope of (?:the |a )?(?:tangent|curve)\b/i, /\bderivative|slope|y\s*=/i],
  ['diffcal.rules', /\bdifferentiation (?:rules|formulas)\b|\b(?:product|quotient|power|constant|sum) rules?\b|\brules (?:of|for) (?:differentiation|derivatives?)\b/i, /\bderivative|d\/dx|dy/i],
  ['diffcal.chain', /\bchain rule\b/i],
  ['diffcal.higher', /\b(?:higher[- ](?:order )?|second |third )derivatives?\b|\bhigher order\b/i, /\bderivative/i],
  ['diffcal.implicit', /\bimplicit (?:differentiation|functions?|derivatives?)\b/i],
  ['diffcal.differential', /\bdifferentials\b|\blinear approximation\b/i, /\bd[xy]\b|derivative/i, /\bdifferential equations?\b/i],
  ['diffcal.rate', /\b(?:related rates?|rates? of change)\b/i, /\bderivative|d\/dt|\bdt\b|slope/i],
  ['diffcal.invtrig', /\binverse trig\w*\b|\barc ?(?:sine?|cos(?:ine)?|tan(?:gent)?)\b/i, /\bderivative|d\/dx|du\b/i],
  ['diffcal.hyperbolic', /\bhyperbolic\b/i, /\b(?:sinh|cosh|derivative)/i],
  ['diffcal.trig', /\b(?:derivatives?|differentiation) of trig\w*\b|\btrig\w* (?:functions?|derivatives?)\b/i, /\bderivative|d\/dx|du\b/i, /\binverse\b/i],
  ['diffcal.explog', /\b(?:derivatives?|differentiation) of (?:exponential|log\w*|transcendental)\b|\b(?:exponential|logarithmic) (?:functions?|differentiation)\b/i, /\bderivative|d\/dx|du\b/i],
  ['diffcal.lhopital', /\bl['’]?\s?h[oô]s?pital\w*\b|\bindeterminate forms?\b/i],
  ['diffcal.power', /^(?:the )?derivatives?$|\bderivatives? (?:of|and) (?:a |algebraic |polynomial )?functions?\b|\bintroduction to derivatives?\b/i],
  // chemistry
  ['chem.ph', /\b(?:pH|pOH)\b|\bautoioni[sz]ation\b|\bion[- ]product\b/, /\bpH\b|H₃O|H\+/],
  ['chem.dilution', /\bdilutions?\b/i, /\b[MV]₁|molar|concentration|solution/i],
  ['chem.weak', /\bweak (?:acids?|bases?)\b|\b(?:acid|base) (?:dissociation|ionization) constant\b|\bK[ab]\b/, /\bK[ₐab_]|equilibrium|pH/],
  ['chem.neutralization', /\b(?:neutrali[sz]ation|titrations?|equivalence point)\b/i, /\b(?:acid|base|NaOH|HCl)\b/i],
  ['chem.unitcell', /\b(?:unit cells?|cubic|crystal (?:lattices?|structures?)|lattice|packing efficiency)\b/i, /\b(?:FCC|BCC|cubic|unit cell|edge)\b/i],
  ['chem.organic', /\b(?:IUPAC|nomenclature|naming (?:of )?(?:organic|alkanes?|alkenes?|hydrocarbons?)|alkanes?|alkenes?|alkynes?|hydrocarbons?|parent chains?)\b/i, /\b(?:carbon|alkane|methyl|IUPAC)/i],
  ['chem.halflife', /\bhalf[- ]?li(?:fe|ves)\b|\bradioactive decay\b|\bdecay (?:rate|law|kinetics|constant)\b/i],
  ['chem.nuclearEq', /\bnuclear (?:equations?|reactions?|notation)\b|\bnuclide notation\b|\b(?:alpha|beta|gamma) decay\b|\b(?:types|modes) of (?:radioactive )?decay\b/i],
  ['chem.binding', /\bbinding energy\b|\bmass defect\b/i],
  ['chem.dose', /\b(?:absorbed|radiation) dose\b|\bdosimetry\b/i, /\b(?:gray|Gy|sievert|Sv|rad)\b/],
  // number and statistics
  ['mmw.modops', /\b(?:operations?|arithmetic) (?:modulo|mod)\b|\bcayley tables?\b|\bmodular (?:operations?|addition|multiplication)\b/i],
  ['mmw.mod', /\bmodular arithmetic\b|\bmodulo\b|\bcongruen(?:t|ce)(?: modulo)?\b|\bcheck digits?\b|\b(?:ISBN|UPC)\b/, /\bmod\b|modulo|remainder/i, /\btriangles?\b/i],
  ['mmw.dispersion', /\b(?:standard deviation|variance|measures? of (?:dispersion|variation|spread|variability))\b/i],
  ['mmw.central', /\b(?:central tendency|arithmetic mean|the median|the mode|weighted mean|mean, median)\b|^(?:mean|median|mode|averages?)$/i, /\b(?:mean|median|mode|average)\b/i],
  ['mmw.data', /\b(?:levels?|scales?) of measurement\b|\b(?:types|kinds) of data\b|\bfrequency distributions?\b/i, /\b(?:nominal|ordinal|data)\b/i],
  // quantum physics
  ['qm.density', /\b(?:statistical interpretation|probability densit(?:y|ies)|born rule|wave ?functions?)\b|^(?:the )?schr[oö]dinger equation$/i, Q, /\b(?:radial|generalized)\b/i],
  ['qm.average', /^probability$|\bexpectation values?\b|\bdiscrete variables?\b/i, Q],
  ['qm.normalize', /\bnormali[sz](?:ation|ing|ed)\b/i, Q],
  ['qm.momentum', /^(?:the )?momentum$|\bexpectation value of (?:the )?momentum\b|\behrenfest\b/i, Q],
  ['qm.uncertainty', /\buncertainty (?:principle|relation)\b|\bminimum[- ]uncertainty\b|\bheisenberg\b/i, Q, /\benergy[-–— ]time\b/i],
  ['qm.deBroglie', /\bde broglie\b|\bmatter waves?\b|\bwave[-–— ]particle duality\b|^(?:the )?uncertainty principle$/i, /\bde broglie\b/i],
  ['qm.energyTime', /\benergy[-–— ]time\b/i, Q],
  ['qm.well', /\binfinite (?:square |potential |spherical )*well\b|\bparticle in an? (?:[\w-]+ )?box\b/i, Q],
  ['qm.where', /\binfinite (?:square |potential )*well\b|\bparticle in an? (?:[\w-]+ )?box\b/i, Q],
  ['qm.superposition', /\bstationary states?\b|\bstatistical interpretation\b|\bsuperposition\b|\binfinite square well\b|\bwhat is a measurement\b/i, Q],
  ['qm.oscillator', /\bharmonic oscillators?\b|\b(?:algebraic|analytic) method\b|\bladder operators?\b/i, /\boscillator\b/i],
  ['qm.free', /\bfree particles?\b|\bwave packets?\b|\bgroup velocity\b/i, Q, /\bminimum[- ]uncertainty\b/i],
  ['qm.delta', /\bdelta[-–— ]function\b/i, Q],
  ['qm.finite', /\bfinite (?:square |potential )*well\b/i, Q],
  ['qm.step', /\b(?:step potential|potential step|scattering matrix|s-matrix|reflection and transmission)\b/i, Q],
  ['qm.barrier', /\btunnel+ing\b|\bpotential barriers?\b|\bfinite (?:square |potential )*well\b/i, Q],
  ['qm.inner', /\binner products?\b|^vectors$|\bfunctions as vectors\b|\bhilbert space\b|\bdirac notation\b/i, /\binner products?\b/i],
  ['qm.angular', /\bangular (?:momentum|equation)\b|^eigen(?:values|functions)$/i, /\bangular momentum\b/i, /\baddition\b/i],
  ['qm.eigen', /\beigen(?:values?|vectors?)\b|\bhermitian\b/i, /\bmatri(?:x|ces)\b/i],
  ['qm.matrix', /\blinear transformations?\b|\bcommutators?\b/i, /\bmatri(?:x|ces)\b/i],
  ['qm.cube', /\bspherical coordinates\b|\bthree[- ]dimension(?:s|al)\b|\bcub(?:e|ical?) (?:well|box)\b/i, Q],
  ['qm.hydrogen', /\b(?:spectrum of|energy levels of) hydrogen\b|\bhydrogen (?:atom|spectrum)\b|\bbohr (?:model|atom|theory)\b|\brydberg\b/i, /\b(?:electron|spectr\w+|photons?)\b/i],
  ['qm.states', /\bhydrogen atom\b|\bquantum numbers?\b|\bperiodic table\b|^atoms$|\bangular equation\b|\belectron configurations?\b|\batomic orbitals?\b/i, /\bquantum numbers?\b|\borbitals?\b|\bshells?\b/i],
  ['qm.radial', /\bradial (?:wave ?function|equation|probability|distribution)\b|\bhydrogen atom\b/i, /\bBohr\b|\bCoulomb\b/],
  ['qm.spin', /\bspin(?: ?1\/2| ?½|[- ]one[- ]half)?\b|\bstern[-–— ]gerlach\b/i, /\bspinors?\b|\bspin[- ]up\b|\bpauli\b/i, /\b(?:orbit|statistics)\b/i],
  ['qm.larmor', /\b(?:electron|spin) in a (?:uniform )?magnetic field\b|\blarmor\b/i, /\bspin\b/i],
  ['qm.addSpin', /\baddition of (?:angular moment(?:a|um)|spins?)\b|\bclebsch\b/i],
  ['qm.count', /\bbosons?\b|\bfermions?\b|\btwo[-–— ]particle\b|\bidentical particles?\b|\bquantum statistical\b|^the general case$/i, /\b(?:bosons?|fermions?)\b/i],
  ['qm.exchange', /\bexchange (?:forces?|interactions?)\b/i, Q],
  ['qm.helium', /\bhelium\b/i, Q],
  ['qm.fermi', /\bfree[- ]electron gas\b|\bfermi (?:energy|gas|level)\b|\bdegeneracy pressure\b/i],
  ['qm.band', /\bband (?:structure|gaps?|theory)\b|\bkronig\b/i, Q],
  ['qm.occupation', /\bmost probable configuration\b|\bfermi[-–— ]dirac\b|\bbose[-–— ]einstein\b|\bphysical significance\b/i, /\b(?:fermions?|bosons?|occupation)\b/i],
  ['qm.blackbody', /\bblack[- ]?body\b|\bwien\b|\bplanck(?:['’]s)? (?:law|formula)\b/i],
  ['qm.perturb', /\bfirst[- ]order\b|\bgeneral formulation\b|\b(?:nondegenerate|time[- ]independent) perturbation\b/i, /\bperturbation\b/i, /\btime[- ]dependent\b/i],
  ['qm.second', /\bsecond[- ]order\b/i, /\bperturbation\b/i],
  ['qm.degenerate', /\bdegenera(?:cy|te)\b/i, /\bperturbation\b/i, /\b(?:pressure|nondegenerate)\b/i],
  ['qm.fine', /\bfine structure\b|\brelativistic correction\b|\bspin[-–— ]orbit\b/i, /\bhydrogen\b/i],
  ['qm.zeeman', /\bzeeman\b|\bland[eé] g\b/i],
  ['qm.photon', /\bhyperfined? splitting\b|\belectromagnetic waves?\b|\bphotoelectric\b|\bphotons?\b|\bspontaneous emission\b/i, /\b(?:photons?|frequency|wavelength)\b/i, /\blifetime\b/i],
  ['qm.variational', /\bvariational (?:principle|method)\b|^theory$/i, /\bvariational\b/i],
  ['qm.h2plus', /\bhydrogen molecule ion\b|\boverlap integral\b/i],
  ['qm.wkb', /\bWKB\b|\bclassical[”"’]? region\b|\bconnection formulas?\b/i, /\bWKB\b/],
  ['qm.twoLevel', /\bsinusoidal perturbations?\b|\btwo[- ]level\b|\bperturbed system\b|\brabi\b|\btime[- ]dependent perturbation\b|\bincoherent perturbations?\b/i, /\btransitions?\b/i],
  ['qm.einstein', /\beinstein(?:['’]?s)? a\b|\ba and b coefficients\b/i],
  ['qm.lifetime', /\blifetimes?\b/i, /\b(?:excited|spontaneous)\b/i],
  ['qm.selection', /\bselection rules?\b/i, Q],
  ['qm.adiabatic', /\badiabatic (?:process(?:es)?|theorem|approximation)\b/i, Q],
  ['qm.foucault', /\bnonholonomic\b|\bfoucault\b/i],
  ['qm.berry', /\bgeometric phase\b|\bberry['’]?s phase\b/i],
  ['qm.fluxPhase', /\baharonov\b/i],
  ['qm.hardSphere', /\bclassical scattering\b|\bhard[- ]sphere\b/i],
  ['qm.rutherford', /\brutherford (?:scattering|formula)\b|\bclassical scattering\b|\bborn (?:approximation|series)\b/i, /\bscattering\b/i],
  ['qm.amplitude', /\bquantum scattering\b|\bscattering amplitudes?\b|\bcross[- ]sections?\b/i, /\bscattering\b/i],
  ['qm.partial', /\bpartial waves?\b|\bphase shifts?\b|^(?:formalism|strategy)$/i, /\bpartial waves?\b/i],
  ['qm.bell', /\bbell(?:['’]s)? (?:theorem|inequalit(?:y|ies))\b/i],
  ['qm.zeno', /\bzeno\b/i, Q],
];

/** headings: the subtopic's name first, then the titles inside it; text: everything the subtopic says */
export function matchSolvers(headings: string[], text: string): string[] {
  const find = (list: string[]) => {
    const out: { id: string; at: number }[] = [];
    for (const [id, title, body, not] of RULES) {
      if (!hasGenerator(id)) continue;
      const at = list.findIndex((h) => title.test(h) && !not?.test(h));
      if (at < 0 || (body && !body.test(text))) continue;
      out.push({ id, at });
    }
    return out.sort((a, b) => a.at - b.at).slice(0, 4).map((x) => x.id);
  };
  // "Free Particle: uncertainty principle" is a name this program gave to a part of a long text, not a heading of the file
  const real = find(headings.filter((h, i) => !i || !(h.startsWith(`${headings[0]}: `) || h.startsWith(`${headings[0]} (`))));
  return real.length ? real : find(headings);
}
