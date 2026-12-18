import React, { useEffect, useRef, useState } from 'react';
import { invoke, rovo } from '@forge/bridge';
import {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Checkbox,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Em,
  Text,
  Textfield,
  List,
  ListItem,
  xcss,
} from '@forge/react';

export const REHEARSAL = 'Rehearsal, not a substitute for asking the real people.';
export const AGENT = { key: 'brainprint-panel', name: 'BrainPrint Panel' };

/** Call a resolver; throws Error(message) on failure, Error with .settingUp while the DB is created. */
export async function call(name, payload = {}) {
  const res = await invoke(name, payload);
  if (res?.ok) return res.data;
  const err = new Error(res?.error ?? 'Unknown error');
  err.settingUp = !!res?.settingUp;
  throw err;
}

export const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`);

export function AccuracyBadge({ stats }) {
  if (!stats || !stats.checks) return <Lozenge appearance="moved">unproven · 0 checks</Lozenge>;
  return (
    <Inline space="space.050" alignBlock="center">
      <Lozenge appearance={stats.weak ? 'moved' : 'success'}>
        {`${pct(stats.accuracy)} vs ${pct(stats.baseline)} baseline`}
      </Lozenge>
      <Text>{`${stats.correct ?? Math.round(stats.accuracy * stats.checks)}/${stats.checks} correct`}</Text>
      {stats.weak ? <Lozenge appearance="removed">{`weak · ${stats.reason}`}</Lozenge> : null}
    </Inline>
  );
}

export function KindLozenge({ kind }) {
  if (kind === 'SELF') return <Lozenge appearance="new">self brain</Lozenge>;
  if (kind === 'EXAMPLE') return <Lozenge appearance="default">example · scripted</Lozenge>;
  return <Lozenge appearance="inprogress">role persona</Lozenge>;
}

const REACTION_APPEARANCE = { enthusiastic: 'success', positive: 'success', neutral: 'default', skeptical: 'moved', opposed: 'removed' };
export function ReactionLozenge({ reaction }) {
  return <Lozenge appearance={REACTION_APPEARANCE[reaction] ?? 'default'} isBold>{reaction ?? 'no answer'}</Lozenge>;
}

export function Rehearsal() {
  return (
    <SectionMessage appearance="information">
      <Text>
        <Strong>{REHEARSAL}</Strong> Brains are role personas built from what people typed, with measured accuracy.
      </Text>
    </SectionMessage>
  );
}

export function ErrorMsg({ error }) {
  if (!error) return null;
  return (
    <SectionMessage appearance={error.settingUp ? 'information' : 'error'}>
      <Text>{String(error.message ?? error)}</Text>
    </SectionMessage>
  );
}

const card = xcss({ padding: 'space.200', borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: 'border.radius' });

/** Brain picker for panels: checkboxes, capped at `max`. */
export function BrainPicker({ brains, selected, onChange, max, onReload }) {
  const [seeding, setSeeding] = useState(false);
  const [seedError, setSeedError] = useState(null);
  const seed = async () => {
    setSeeding(true);
    setSeedError(null);
    try {
      await call('loadExamples');
      // Poll the seed job, then reload the brain list.
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const job = await call('getJob', { key: 'seed' });
        if (job?.status === 'error') throw new Error(job.message);
        if (job?.status === 'done') break;
      }
      await onReload?.();
    } catch (e) {
      setSeedError(e);
    } finally {
      setSeeding(false);
    }
  };
  if (!brains.length)
    return (
      <Stack space="space.100">
        <SectionMessage appearance="warning">
          <Text>
            No brains here yet. Confluence and Jira keep separate brain libraries. Load the 4 example role brains (built from scripted
            answers), or build your own in the BrainPrint Brain Library (Apps menu).
          </Text>
        </SectionMessage>
        <ButtonGroup>
          <Button onClick={seed} isDisabled={seeding}>
            {seeding ? 'Loading example brains…' : 'Load example brains'}
          </Button>
        </ButtonGroup>
        {seeding ? (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" />
            <Text>Creating brains, then measuring their accuracy. About a minute.</Text>
          </Inline>
        ) : null}
        <ErrorMsg error={seedError} />
      </Stack>
    );
  return (
    <Stack space="space.075">
      <Text>{`Choose 2–${max} brains (${selected.length} selected)`}</Text>
      {brains.map((b) => (
        <Inline key={b.id} space="space.100" alignBlock="center">
          <Checkbox
            label={b.name}
            isChecked={selected.includes(b.id)}
            isDisabled={!selected.includes(b.id) && selected.length >= max}
            onChange={(e) => onChange(e.target.checked ? [...selected, b.id] : selected.filter((x) => x !== b.id))}
          />
          <KindLozenge kind={b.kind} />
          <AccuracyBadge stats={b.stats} />
        </Inline>
      ))}
    </Stack>
  );
}

/** Polls a panel until done; renders progress then the result. */
export function usePanel(panelId) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const started = useRef(Date.now());
  useEffect(() => {
    if (!panelId) return undefined;
    let stop = false;
    started.current = Date.now();
    setResult(null);
    setError(null);
    const tick = async () => {
      try {
        const r = await call('getPanel', { panelId });
        if (stop) return;
        setResult(r);
        if (['done', 'error'].includes(r.panel.status)) return;
        if (Date.now() - started.current > 180_000) {
          setError(new Error('Still running after 3 minutes. Re-open this panel later to see the result.'));
          return;
        }
      } catch (e) {
        if (stop) return;
        setError(e);
        return;
      }
      setTimeout(tick, 2000);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [panelId]);
  return { result, error };
}

export function PanelProgress({ result }) {
  const p = result?.progress;
  const frac = p?.total ? Math.min(1, (p.done ?? 0) / p.total) : 0;
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" />
        <Text>{p?.step ?? 'Queued…'}</Text>
      </Inline>
      <ProgressBar value={frac} ariaLabel="Panel progress" />
      <Text>
        <Em>Each brain answers in turn from its own stored beliefs; the synthesis comes last. Usually 30–90 seconds.</Em>
      </Text>
    </Stack>
  );
}

function BrainCard({ r }) {
  const [open, setOpen] = useState(false);
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading size="small">{r.brain_name}</Heading>
          <ReactionLozenge reaction={r.reaction} />
          <AccuracyBadge stats={r.accuracy} />
        </Inline>
        {r.error ? (
          <Text>
            <Em>{`This brain could not answer: ${r.error}`}</Em>
          </Text>
        ) : (
          <>
            <Text>{`“${r.says}”`}</Text>
            {r.concerns?.length ? (
              <List type="unordered">
                {r.concerns.map((c, i) => (
                  <ListItem key={i}>{c}</ListItem>
                ))}
              </List>
            ) : null}
            {r.would_do ? (
              <Text>
                <Strong>Would do: </Strong>
                {r.would_do}
              </Text>
            ) : null}
            <Inline space="space.100" alignBlock="center">
              <Button appearance="subtle" onClick={() => setOpen(!open)}>
                {open ? 'Hide cited beliefs' : `Show ${r.citations.length} cited belief${r.citations.length === 1 ? '' : 's'}`}
              </Button>
            </Inline>
            {open ? (
              r.citations.length ? (
                <Stack space="space.050">
                  {r.citations.map((c) => (
                    <Inline key={c.id} space="space.050" alignBlock="center">
                      <Lozenge>{c.stance}</Lozenge>
                      <Text>
                        <Em>{`“${c.quote}”`}</Em>
                      </Text>
                    </Inline>
                  ))}
                </Stack>
              ) : (
                <Text>
                  <Em>No stored belief was cited — treat this answer as ungrounded.</Em>
                </Text>
              )
            ) : null}
          </>
        )}
      </Stack>
    </Box>
  );
}

export function Synthesis({ s, mode }) {
  if (!s) return null;
  return (
    <Stack space="space.150">
      <Heading size="medium">{mode === 'epic' ? 'Pre-mortem synthesis' : 'Synthesis'}</Heading>
      {s.error ? <SectionMessage appearance="warning"><Text>{s.error}</Text></SectionMessage> : null}
      {s.agreements?.length ? (
        <Stack space="space.050">
          <Heading size="xsmall">Where they agree</Heading>
          <List type="unordered">{s.agreements.map((a, i) => <ListItem key={i}>{a}</ListItem>)}</List>
        </Stack>
      ) : null}
      {s.conflicts?.length ? (
        <Stack space="space.050">
          <Heading size="xsmall">Where they clash</Heading>
          <List type="unordered">
            {s.conflicts.map((c, i) => (
              <ListItem key={i}>
                <Text>
                  <Strong>{`${c.between.join(' vs ')} — ${c.about}: `}</Strong>
                  {c.positions}
                </Text>
              </ListItem>
            ))}
          </List>
        </Stack>
      ) : null}
      {s.joint_solution ? (
        <Stack space="space.050">
          <Heading size="xsmall">Joint solution</Heading>
          <Text>{s.joint_solution}</Text>
        </Stack>
      ) : null}
      {s.questions_for_real_stakeholders?.length ? (
        <Stack space="space.050">
          <Heading size="xsmall">Ask the real stakeholders</Heading>
          <List type="unordered">{s.questions_for_real_stakeholders.map((q, i) => <ListItem key={i}>{q}</ListItem>)}</List>
        </Stack>
      ) : null}
    </Stack>
  );
}

export function PanelResult({ result, mode }) {
  return (
    <Stack space="space.200">
      <Rehearsal />
      <Text>
        <Strong>Question: </Strong>
        {result.panel.question}
      </Text>
      {result.responses.map((r) => (
        <BrainCard key={r.id} r={r} />
      ))}
      <Synthesis s={result.panel.synthesis} mode={mode} />
      <Text>
        <Em>{REHEARSAL}</Em>
      </Text>
    </Stack>
  );
}

export function OpenInRovo({ panelId, where }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    rovo
      .isEnabled()
      .then(setEnabled)
      .catch(() => setEnabled(false));
  }, []);
  if (!enabled) return null;
  return (
    <Button
      onClick={() =>
        rovo.open({ type: 'forge', agentKey: AGENT.key, agentName: AGENT.name, prompt: `Discuss the panel result ${panelId} on this ${where}` })
      }
    >
      Open in Rovo
    </Button>
  );
}

/** Shared "Ask the panel" flow for pages (mode=page) and epics (mode=epic). */
export function PanelFlow({ mode, defaultQuestion, startResolver, latestPanelId, actions }) {
  const [brains, setBrains] = useState(null);
  const [max, setMax] = useState(5);
  const [selected, setSelected] = useState([]);
  const [question, setQuestion] = useState(defaultQuestion);
  const [panelId, setPanelId] = useState(latestPanelId ?? null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const { result, error: pollError } = usePanel(panelId);

  const loadBrains = async () => {
      try {
        const [list, boot] = await Promise.all([call('listBrains'), call('bootstrap')]);
        const usable = list.filter((b) => b.beliefs > 0);
        setBrains(usable);
        setMax(boot.settings.maxBrains);
        const best = [...usable]
          .sort((a, b) => Number(a.stats.weak) - Number(b.stats.weak) || (b.stats.accuracy ?? 0) - (a.stats.accuracy ?? 0))
          .slice(0, Math.min(4, boot.settings.maxBrains));
        setSelected(best.map((b) => b.id));
      } catch (e) {
        setError(e);
      }
  };
  useEffect(() => {
    loadBrains();
  }, []);

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      const r = await call(startResolver, { question, brainIds: selected });
      setPanelId(r.panelId);
    } catch (e) {
      setError(e);
    } finally {
      setRunning(false);
    }
  };

  const status = result?.panel?.status;
  const busy = panelId && result && !['done', 'error'].includes(status);
  return (
    <Stack space="space.200">
      <ErrorMsg error={error} />
      {brains === null ? (
        <Spinner />
      ) : (
        <>
          <Textfield
            name="question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={defaultQuestion}
          />
          <BrainPicker brains={brains} selected={selected} onChange={setSelected} max={max} onReload={loadBrains} />
          <ButtonGroup>
            <Button appearance="primary" onClick={run} isDisabled={running || busy || selected.length < 1}>
              {panelId ? 'Run again' : mode === 'epic' ? 'Run pre-mortem' : 'Ask the panel'}
            </Button>
          </ButtonGroup>
        </>
      )}
      <ErrorMsg error={pollError} />
      {busy ? <PanelProgress result={result} /> : null}
      {status === 'error' ? <ErrorMsg error={new Error(result.panel.error ?? 'The panel failed.')} /> : null}
      {status === 'done' ? (
        <Stack space="space.200">
          {actions ? actions(result) : null}
          <PanelResult result={result} mode={mode} />
        </Stack>
      ) : null}
    </Stack>
  );
}

export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const reload = async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      setState({ loading: false, data: await fn(), error: null });
    } catch (e) {
      setState({ loading: false, data: null, error: e });
    }
  };
  useEffect(() => {
    reload();
  }, deps);
  return { ...state, reload };
}
