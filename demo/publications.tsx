'use client';
import table2 from '../data/bios14040176-table2.json';

// Peer-reviewed publications behind Bactesign, shown at the foot of every page of the
// public site, with the measurements from the papers kept beside their own citation.

type Row = { antibiotic: string; massUg: number; note?: string } & Record<string, string | number | undefined>;

const PAPERS = [
  {
    title: 'BacteSign: Building a Findable, Accessible, Interoperable, and Reusable (FAIR) Database for Universal Bacterial Identification',
    authors: 'Childs, A.; Chand, D.; Pereira, J.; Santra, S.; Rajaraman, S.',
    where: 'Biosensors 2024, 14(4), 176',
    doi: '10.3390/bios14040176',
    note: 'Electrochemical impedance growth signatures for three bacteria, with a stencil-mask susceptibility test compared against Kirby Bauer disk diffusion.',
    data: true,
  },
  {
    title: 'Plotter Cut Stencil Masks for the Deposition of Organic and Inorganic Materials and a New Rapid, Cost Effective Technique for Antimicrobial Evaluations',
    authors: 'Childs, A.; Pereira, J.; Didier, C.M.; Baksh, A.; Johnson, I.; Manrique Castro, J.; Davidson, E.; Santra, S.; Rajaraman, S.',
    where: 'Micromachines 2023, 14(1), 14',
    doi: '10.3390/mi14010014',
    note: 'The stencil-based disk diffusion test, reported as correlating with Kirby Bauer at R ≈ 0.96 (E. coli K-12) and R ≈ 0.985 (X. alfalfae).',
    data: false,
  },
];

const ORGANISMS: [string, string, string][] = [
  ['AB', 'A. baumannii', 'Acinetobacter baumannii (ATCC 19606)'],
  ['BS', 'B. subtilis', 'Bacillus subtilis (ATCC 11774)'],
  ['PA', 'P. aeruginosa', 'Pseudomonas aeruginosa (ATCC 15692)'],
];

function PublishedTable() {
  const rows = table2.rows as Row[];
  return (
    <div className="pub-data">
      <p className="helper pub-dataintro">
        <strong>{table2.source.table}.</strong> {table2.source.caption} Values in {table2.units}, n&nbsp;=&nbsp;{table2.replicates},
        transcribed from the published paper. The paper measures the radius and stencil area of inhibition, so these are
        <b> not</b> standard zone diameters and are not interchangeable with the measurements this demo produces.
      </p>
      <div className="tablewrap pub-tablewrap">
        <table>
          <thead>
            <tr>
              <th rowSpan={2}>ANTIBIOTIC</th><th rowSpan={2}>MASS (µG)</th>
              {ORGANISMS.map(([k, short, full]) => <th key={k} colSpan={2} title={full}>{short.toUpperCase()}</th>)}
            </tr>
            <tr>{ORGANISMS.map(([k]) => [<th key={k + 'k'}>KIRBY</th>, <th key={k + 's'}>STENCIL</th>])}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><strong>{r.antibiotic}</strong></td>
                <td className="number">{r.massUg}</td>
                {ORGANISMS.map(([k]) => [
                  <td key={k + 'k'} className="number">{String(r[`${k}_kirby`])}{r.note && k === 'BS' ? ' *' : ''}</td>,
                  <td key={k + 's'} className="number">{String(r[`${k}_stencil`])}</td>,
                ])}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small className="pub-footnote">
        {table2.source.footnote} A value of 0 means no inhibition was measured at that dose.
        {rows.some(r => r.note) && ' * Not subtracted, as stated in reference [50] of the paper.'}
      </small>
    </div>
  );
}

export default function Publications() {
  return (
    <section className="publications" aria-labelledby="publications-title">
      <div className="sectionheading">
        <div>
          <span className="eyebrow">PEER-REVIEWED PUBLICATIONS</span>
          <h2 id="publications-title">The research behind Bactesign</h2>
          <p>Both papers are open access under CC BY 4.0.</p>
        </div>
      </div>
      <ol className="pub-list">
        {PAPERS.map(p => (
          <li key={p.doi} className="panel pub-item">
            <h3><a href={`https://doi.org/${p.doi}`} target="_blank" rel="noreferrer">{p.title}</a></h3>
            <small className="pub-meta">{p.authors} · <i>{p.where}</i> · <a href={`https://doi.org/${p.doi}`} target="_blank" rel="noreferrer">doi:{p.doi}</a></small>
            <p className="pub-note">{p.note}</p>
            {p.data && (
              <details className="pub-details">
                <summary>Measurements from this paper · {table2.source.table}, {table2.rows.length} rows</summary>
                <PublishedTable />
              </details>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
