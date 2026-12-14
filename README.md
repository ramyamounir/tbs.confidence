# TBP Confidence Simulator

A browser tool for exploring how a learning module could turn hypothesis evidence into a
confidence value. It simulates thousands of hypotheses and shows every stage on one step axis:

1. **Evidence** of each hypothesis.
2. **Full confidence**: weight `2^(E / d)` divided by the total (the best weight of each object plus
   a growing baseline, `2^((E0 + r0·t) / d)`). It stays inside the learning module and
   picks the top set. The temperature is absolute (`d` as it is) or relative to the best evidence
   of the step (`d · max(1, E_max)`), which makes a weight depend on the fraction a hypothesis is
   below the best, not on the step or the scale of the evidence.
3. **Top set and persistence counter**: the counter rises while the top set stays the same and
   resets when it changes. Two top sets are compared by intersection over union, so members that
   leave count as much as members that enter.
4. **Output confidence**: full confidence × a discount that depends on the counter. This is the only
   value other learning modules and the recognition strategy read, through the send and done gates. The done gate can be held until `min_eval_steps` have passed.

Everything runs in the browser. Nothing is uploaded or fetched.

## Usage

- **Experiments** (top bar) load built-in edge cases: a clear winner, a close race, a symmetric object
  that overtakes a wrong object, an unknown object, a single object with and without the baseline,
  and more. Each has a note saying what to expect.
- **Your own experiments** (Experiment ▾ in the top bar): New… starts from scratch, Save as… keeps
  a copy of whatever is open, Rename… and Delete manage them. They are stored in this browser.
  Built-in experiments are never changed; edits to one stay temporary until you use Save as….
  Export… asks for a name and writes a JSON file; Import… adds such a file to your experiments,
  which is how edge cases are shared.
- **Hypothesis groups** (sidebar, under the experiment) describe the population by rule: object, count,
  evidence rate (mean and spread), step noise, start evidence, when the group is born, and an optional
  rate change. Use the checkbox to leave a group out of the episode and the pencil to edit it.
  An experiment stores these rules and a seed, never the generated data.
- **Seed** (under the experiment name) draws the groups again when changed.
- **Configuration tabs** (sidebar): Confidence, Persistence (with the discount settings), Gates,
  Sampling. Every knob is a box that takes any number the engine accepts; one that differs from the
  loaded experiment is marked and has a reset arrow. Sampling holds deletion and the sampling
  bursts: the slope window and minimum age of deletion start at Monty's hardcoded values (10 and 5),
  and the burst settings appear when a group is born "Each burst".
- **Episode length**: the episode ends at the step the done gate opens, as a Monty episode does.
  Raise `min_eval_steps` (Gates tab) to make it run longer. When the gate never opens it stops at
  `max_total_steps`, or one step past `min_eval_steps` if that is later.
- **Show / Color** control what is drawn: the best hypothesis per object, one object, all, or the
  selection, as lines; colored by object, group, or state.
  Color never identifies one hypothesis: amber is selected, blue is hovered.
- **Show rule** (box on the Show line) is the text form of what is drawn. One object, the object
  chips and Show: Selection write terms into it (`object:"mug"`, `-object:"bowl"`, `selected`), and anything
  typed there (`full>0.1 -group:background`) hides the rest.
- **Select** by clicking a line, dragging a box in a chart, clicking a step of the Top set size
  chart, clicking a group or state in the legend, using Quick sets, or typing a rule in the Select
  box (`group:similar state:sent`). The Select box always says what is selected: the rule, or the id
  list of a small hand-picked selection. While it holds a rule, the selection follows the rule as
  the step or the settings change. The selection is highlighted in every chart, the table, and the
  inspector.
- **Layout**: in a window at least 1600 px wide, the table sits under the inspector in the right
  column (drag the handle between them to resize it) and the charts grow to fill the height of the
  window, so nothing needs page scrolling. The inspector is as tall as its content until you drag; double-click the handle to fit it again. The docked table shows evidence, full confidence, output
  and state. In narrower windows the table is below the charts with all its columns.
- **Zoom** with the mouse wheel and **pan** by dragging with the middle button. The step range is
  shared by all charts; press `0` or Reset zoom to go back.
- Press `?` for keyboard shortcuts.

## Development

Requires Node 24 / npm 11.

```sh
npm install
npm run dev       # dev server on 127.0.0.1 (never pass --host)
npm test          # unit tests of the simulation, experiments and rule language
npm run lint
npm run build     # type-check and build to dist/
npm run preview
```

`scripts/story.ts` prints the step-by-step story of an experiment: `npx tsx scripts/story.ts close-race`.

Layout:

- `src/engine/`: the simulation, pure TypeScript with no React. `generate.ts` produces evidence
  (Monty's step-evidence range, slope-based deletion, sampling bursts); `confidence.ts` is the
  confidence pipeline.
- `src/experiments/`: built-in experiments, validation of imported files, browser storage.
- `src/charts/`: the lanes. Thousands of lines are drawn on a canvas; summaries, thresholds,
  highlights and histograms are SVG on top.
- `src/state/`: the zustand store, cached derived results, keyboard shortcuts.
- `src/components/`: top bar, sidebar, table, inspector.

## Deployment

`npm run build` writes a static site to `dist/` with relative asset URLs (`base: './'`), so it works
from any sub-path. `.github/workflows/pages.yml` deploys it to GitHub Pages on a push to `main`
(enable Pages with source "GitHub Actions" in the repository settings). The build adds a
Content-Security-Policy that allows no network access.

## License

[MIT](LICENSE). Not affiliated with or endorsed by the Thousand Brains Project.
