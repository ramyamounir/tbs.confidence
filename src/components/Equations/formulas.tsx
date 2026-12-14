import type { ReactNode } from 'react';
import type { Knobs } from '../../engine/types';
import type { KnobTab } from '../../state/store';
import { Eq, Frac, Gap, K, Sub, Sup, V } from './Math';

/**
 * The equations of the confidence pipeline, written for the current options (projection, baseline,
 * top-set rule, discount curve). `link`: knob symbols jump to their box (used in the dialog).
 * Variable names (`n`) are the keys of the values listed next to the equations in the dialog.
 */
interface P {
  k: Knobs;
  link?: boolean;
}
const tab = (link: boolean | undefined, t: KnobTab) => (link ? t : undefined);

/** The evidence that enters the weight: "Ê" with projection on, plain "E" otherwise. */
function Used({ k }: { k: Knobs }) {
  return k.projectLateBorn ? <V n="Ehat">Ê</V> : <V n="E">E</V>;
}

export function ProjectionEq({ k, link }: P) {
  if (!k.projectLateBorn)
    return (
      <Eq>
        <V n="Ehat">Ê</V> = <V n="E">E</V>
      </Eq>
    );
  const t = tab(link, 'confidence');
  return (
    <>
      <Eq>
        <V n="Ehat">Ê</V> = <V n="E">E</V> + <V n="trust">trust</V> · <V n="slope">slope</V> ·{' '}
        <V n="b">b</V>
      </Eq>
      <Eq className="mt-2">
        <span>
          <V n="trust">trust</V> ={' '}
          <Frac
            num={
              <>
                min(<V n="age">age</V>,{' '}
                <K tab={t} n="T">
                  T
                </K>
                )
              </>
            }
            den={
              <K tab={t} n="T">
                T
              </K>
            }
          />
        </span>
        <span>
          <Gap />
          <V n="slope">slope</V> ={' '}
          <Frac
            num={
              <>
                <V n="E">E</V> −{' '}
                <V n="Ebirth">
                  E<Sub>birth</Sub>
                </V>
              </>
            }
            den={<V n="age">age</V>}
          />
        </span>
      </Eq>
    </>
  );
}

export function WeightEq({ k, link }: P) {
  const t = tab(link, 'confidence');
  const d = (
    <K tab={t} n="d">
      d
    </K>
  );
  const rel = k.tempMode === 'relative';
  const div = rel ? (
    <V n="dt">
      d<Sub>t</Sub>
    </V>
  ) : (
    d
  );
  return (
    <>
      {rel && (
        <Eq className="mb-2">
          {div} = {d} · max(1,{' '}
          <V n="Emax">
            E<Sub>max</Sub>
          </V>
          )
        </Eq>
      )}
      <WeightLine k={k} t={t} div={div} />
    </>
  );
}

function WeightLine({ k, t, div }: { k: Knobs; t: KnobTab | undefined; div: ReactNode }) {
  return (
    <Eq>
      <span>
        <V n="w">w</V> = 2
        <Sup>
          <Used k={k} /> / {div}
        </Sup>
      </span>
      {k.baselineEnabled && (
        <span>
          <Gap />
          <V n="wbase">
            w<Sub>base</Sub>
          </V>{' '}
          = 2
          <Sup>
            (
            <K tab={t} n="E0">
              E0
            </K>{' '}
            +{' '}
            <K tab={t} n="r0">
              r0
            </K>{' '}
            · <V n="t">t</V>) / {div}
          </Sup>
        </span>
      )}
    </Eq>
  );
}

export function ConfidenceEq({ k }: P) {
  return (
    <Eq>
      <V n="c">c</V> ={' '}
      <Frac
        num={<V n="w">w</V>}
        den={
          <>
            <V n="bests">
              Σ<Sub>objects</Sub> best w
            </V>
            {k.baselineEnabled && (
              <>
                {' '}
                +{' '}
                <V n="wbase">
                  w<Sub>base</Sub>
                </V>
              </>
            )}
          </>
        }
      />
    </Eq>
  );
}

export function TopSetEq({ k, link }: P) {
  const t = tab(link, 'persistence');
  const e = k.projectLateBorn ? 'Ê' : 'E';
  if (k.topRule === 'tau')
    return (
      <Eq>
        <V n="S">S</V> = {'{'} h of the <V n="top">top object</V> : <V n="c">c</V> ≥{' '}
        <K tab={t} n="tauTop">
          τ_top
        </K>{' '}
        {'}'}
      </Eq>
    );
  if (k.topRule === 'xconf')
    return (
      <Eq>
        <V n="S">S</V> = {'{'} h of the <V n="top">top object</V> : <V n="c">c</V> ≥ (1 −{' '}
        <K tab={t} n="xPercent">
          x%
        </K>
        ) ·{' '}
        <V n="cmax">
          c<Sub>max</Sub>
        </V>{' '}
        {'}'}
      </Eq>
    );
  const max = (
    <V n="Emax">
      {e}
      <Sub>max</Sub>
    </V>
  );
  return (
    <>
      <Eq>
        <V n="S">S</V> = {'{'} h of the <V n="top">top object</V> : <Used k={k} /> ≥ {max} −{' '}
        <K tab={t} n="xPercent">
          x%
        </K>{' '}
        · |{max}| {'}'}
      </Eq>
      <Eq className="mt-1">
        S is empty unless {max} &gt;{' '}
        <K tab={t} n="oet">
          object_evidence_threshold
        </K>
      </Eq>
    </>
  );
}

export function PersistenceEq({ k, link }: P) {
  const t = tab(link, 'persistence');
  return (
    <Eq>
      <span>
        <V n="overlap">overlap</V> ={' '}
        <Frac
          num={
            <>
              |S<Sub>prev</Sub> ∩ S|
            </>
          }
          den={
            <>
              |S<Sub>prev</Sub> ∪ S|
            </>
          }
        />
      </span>
      <span>
        <Gap />
        <V n="s">s</V> ← s + 1 if <V n="overlap">overlap</V> &gt;{' '}
        <K tab={t} n="ovt">
          {k.overlapThreshold.toFixed(2)}
        </K>
        , else 0
      </span>
    </Eq>
  );
}

export function DiscountEq({ k, link }: P) {
  const t = tab(link, 'persistence');
  const D = <V n="D">D</V>;
  if (!k.discountEnabled) return <Eq>{D} = 1</Eq>;
  const N = (
    <K tab={t} n="N">
      N
    </K>
  );
  const floor = (
    <K tab={t} n="floor">
      floor
    </K>
  );
  const gamma = (
    <K tab={t} n="gamma">
      γ
    </K>
  );
  const x = (
    <Frac
      num={
        <>
          min(<V n="s">s</V>, {N})
        </>
      }
      den={N}
    />
  );
  const head = (
    <>
      {D} = {floor} + (1 − {floor}) ·
    </>
  );
  if (k.curve === 'step')
    return (
      <Eq>
        {D} = 1 if <V n="s">s</V> ≥ {N}, else {floor}
      </Eq>
    );
  if (k.curve === 'linear')
    return (
      <Eq>
        {head} {x}
      </Eq>
    );
  if (k.curve === 'power')
    return (
      <Eq>
        {head} ( {x} )
        <Sup>
          <K tab={t} n="p">
            p
          </K>
        </Sup>
      </Eq>
    );
  return (
    <>
      <Eq>
        {head} g( {x} )
      </Eq>
      <Eq className="mt-1.5">
        g(x) ={' '}
        <Frac
          num={
            <>
              {gamma}
              <Sup>{N} · (1 − x)</Sup> − {gamma}
              <Sup>{N}</Sup>
            </>
          }
          den={
            <>
              1 − {gamma}
              <Sup>{N}</Sup>
            </>
          }
        />
      </Eq>
    </>
  );
}

export function OutputEq() {
  return (
    <Eq>
      <V n="out">out</V> = <V n="c">c</V> · <V n="D">D</V>
    </Eq>
  );
}

export function GatesEq({ k, link }: P) {
  const t = tab(link, 'gates');
  return (
    <Eq>
      <span>
        <V n="sent">sent</V> if <V n="out">out</V> ≥{' '}
        <K tab={t} n="tauSend">
          τ_send
        </K>
      </span>
      <span>
        <Gap />
        <V n="done">done</V> if <V n="bestOut">best out</V> ≥{' '}
        <K tab={t} n="tauDone">
          τ_done
        </K>
        {k.minSteps > 0 && (
          <>
            {' '}
            and step &gt;{' '}
            <K tab={t} n="minSteps">
              {k.minSteps}
            </K>
          </>
        )}
      </span>
    </Eq>
  );
}
