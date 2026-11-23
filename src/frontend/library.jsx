import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Em,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  Toggle,
  RadioGroup,
  User,
  xcss,
} from '@forge/react';
import { call, pct, AccuracyBadge, KindLozenge, ErrorMsg, Rehearsal, REHEARSAL } from './common.jsx';

const card = xcss({ padding: 'space.200', borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: 'border.radius' });
const STANCE_OPTIONS = [
  { label: 'Agree', value: 'agree' },
  { label: 'Neutral', value: 'neutral' },
  { label: 'Disagree', value: 'disagree' },
];

function ReviewLozenge({ review, reviewBy }) {
  if (review === 'lapsed') return <Lozenge appearance="removed">{`review lapsed ${reviewBy}`}</Lozenge>;
  if (review === 'due soon') return <Lozenge appearance="moved">{`review due ${reviewBy}`}</Lozenge>;
  return reviewBy ? <Lozenge>{`review by ${reviewBy}`}</Lozenge> : null;
}

function useJob(key, active, onDone) {
  const [job, setJob] = useState(null);
  useEffect(() => {
    if (!active) return undefined;
    let stop = false;
    const tick = async () => {
      try {
        const j = await call('getJob', { key });
        if (stop) return;
        setJob(j);
        if (j && ['done', 'error'].includes(j.status)) {
          onDone?.(j);
          return;
        }
      } catch {
        /* keep polling */
      }
      if (!stop) setTimeout(tick, 2500);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [key, active]);
  return job;
}

// ---------------- Library list ----------------
function NewBrain({ allowSelf, onCreated }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState('ROLE');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await call('createBrain', { name, description, kind });
      onCreated(id);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Heading size="small">New brain</Heading>
        <Label labelFor="bp-name">Name (a role, e.g. "Legal counsel")</Label>
        <Textfield id="bp-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <Label labelFor="bp-desc">One-line description</Label>
        <Textfield id="bp-desc" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
        <RadioGroup
          name="kind"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          options={[
            { label: 'Role persona (team-editable)', value: 'ROLE' },
            ...(allowSelf ? [{ label: 'Self brain (represents me; only I can edit or delete it)', value: 'SELF' }] : []),
          ]}
        />
        {kind === 'SELF' ? (
          <SectionMessage appearance="discovery">
            <Text>This brain is built only from what you type. You can edit or delete it at any time.</Text>
          </SectionMessage>
        ) : (
          <Text>
            <Em>Brains represent roles, not named colleagues. To represent yourself, choose "Self brain".</Em>
          </Text>
        )}
        <ErrorMsg error={error} />
        <ButtonGroup>
          <Button appearance="primary" onClick={create} isDisabled={busy || !name.trim()}>
            Create brain
          </Button>
        </ButtonGroup>
      </Stack>
    </Box>
  );
}

function LibraryList({ boot, onOpen, onSettings }) {
  const [brains, setBrains] = useState(null);
  const [error, setError] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const load = async () => {
    try {
      setBrains(await call('listBrains'));
    } catch (e) {
      setError(e);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const seedJob = useJob('seed', seeding, () => {
    setSeeding(false);
    load();
  });
  const seed = async () => {
    try {
      await call('loadExamples');
      setSeeding(true);
    } catch (e) {
      setError(e);
    }
  };

  const rows = (brains ?? []).map((b) => ({
    key: b.id,
    cells: [
      {
        key: 'name',
        content: (
          <Button appearance="link" onClick={() => onOpen(b.id)}>
            {b.name}
          </Button>
        ),
      },
      {
        key: 'kind',
        content: (
          <Inline space="space.050" alignBlock="center">
            <KindLozenge kind={b.kind} />
            {b.kind === 'SELF' ? <User accountId={b.owner} /> : null}
          </Inline>
        ),
      },
      { key: 'beliefs', content: <Text>{String(b.beliefs)}</Text> },
      { key: 'acc', content: <AccuracyBadge stats={b.stats} /> },
      {
        key: 'review',
        content: (
          <Inline space="space.050" alignBlock="center">
            <Text>{`v${b.version}`}</Text>
            <ReviewLozenge review={b.review} reviewBy={b.reviewBy} />
          </Inline>
        ),
      },
    ],
  }));

  const hasExamples = (brains ?? []).some((b) => b.kind === 'EXAMPLE');
  return (
    <Stack space="space.200">
      <Inline alignInline="end" alignBlock="center">
        <ButtonGroup>
          <Button onClick={() => setShowNew(!showNew)}>{showNew ? 'Close' : 'New brain'}</Button>
          {!hasExamples ? (
            <Button onClick={seed} isDisabled={seeding}>
              {seeding ? 'Loading examples…' : 'Load example brains'}
            </Button>
          ) : null}
          <Button appearance="subtle" onClick={onSettings}>
            Settings
          </Button>
        </ButtonGroup>
      </Inline>
      <Rehearsal />
      <Text>
        Build stakeholder brains by talking <Em>as</Em> a role. Every belief keeps the exact words it came from, and every brain is
        scored on predictions it commits to before you answer.
      </Text>
      {seeding ? (
        <SectionMessage appearance="information">
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" />
            <Text>{`Creating 4 example brains from scripted answers, then measuring each one with 4-fold cross-validation… (${seedJob?.status ?? 'queued'})`}</Text>
          </Inline>
        </SectionMessage>
      ) : null}
      {seedJob?.status === 'error' ? <ErrorMsg error={new Error(seedJob.message)} /> : null}
      <ErrorMsg error={error} />
      {showNew ? (
        <NewBrain
          allowSelf={boot.settings.allowSelf}
          onCreated={(id) => {
            setShowNew(false);
            onOpen(id);
          }}
        />
      ) : null}
      {brains === null ? (
        <Spinner />
      ) : (
        <DynamicTable
          head={{
            cells: [
              { key: 'name', content: 'Brain' },
              { key: 'kind', content: 'Kind' },
              { key: 'beliefs', content: 'Beliefs' },
              { key: 'acc', content: 'Accuracy vs baseline (checks)' },
              { key: 'review', content: 'Version / review' },
            ],
          }}
          rows={rows}
          emptyView="No brains yet. Click “Load example brains” or “New brain”."
        />
      )}
    </Stack>
  );
}

// ---------------- Brain detail tabs ----------------
function Highlighted({ message, quote }) {
  const i = message.toLowerCase().indexOf(quote.toLowerCase());
  if (i < 0)
    return (
      <Text>
        <Strong>{`“${quote}”`}</Strong>
      </Text>
    );
  return (
    <Text>
      {message.slice(0, i)}
      <Strong>{message.slice(i, i + quote.length)}</Strong>
      {message.slice(i + quote.length)}
    </Text>
  );
}

function TalkTab({ brain, onChanged }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await call('talk', { brainId: brain.id, text });
      setResult(r);
      setText('');
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  if (!brain.editable) return <Text>Only the owner can talk as this self brain.</Text>;
  return (
    <Stack space="space.150">
      <Label labelFor="bp-talk">{`Speak as ${brain.name}`}</Label>
      <TextArea
        id="bp-talk"
        value={text}
        maxLength={4000}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Write the way a ${brain.name} would talk about budgets, risks, customers…`}
      />
      <Inline spread="space-between" alignBlock="center">
        <Text>
          <Em>{`${text.length}/4000`}</Em>
        </Text>
        <Button appearance="primary" onClick={send} isDisabled={busy || !text.trim()}>
          {busy ? 'Extracting beliefs…' : 'Save message'}
        </Button>
      </Inline>
      <ErrorMsg error={error} />
      {result ? (
        <Stack space="space.100">
          <Heading size="small">{`${result.beliefs.length} new belief${result.beliefs.length === 1 ? '' : 's'}`}</Heading>
          {result.dropped ? (
            <SectionMessage appearance="warning">
              <Text>{`${result.dropped} belief${result.dropped === 1 ? ' was' : 's were'} dropped: quote not found in your text.`}</Text>
            </SectionMessage>
          ) : null}
          {result.beliefs.map((b) => (
            <Box key={b.id} xcss={card}>
              <Stack space="space.050">
                <Inline space="space.050" alignBlock="center">
                  <Lozenge>{b.stance}</Lozenge>
                  <Lozenge appearance="new">{b.topic}</Lozenge>
                  <Text>
                    <Strong>{b.statement}</Strong>
                  </Text>
                </Inline>
                <Highlighted message={result.message} quote={b.quote} />
              </Stack>
            </Box>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
}

function BeliefsTab({ brain, beliefs, onChanged }) {
  const [error, setError] = useState(null);
  const act = async (name, payload) => {
    setError(null);
    try {
      await call(name, payload);
      onChanged();
    } catch (e) {
      setError(e);
    }
  };
  const rows = beliefs.map((b) => ({
    key: b.id,
    cells: [
      { key: 's', content: <Text>{b.statement}</Text> },
      {
        key: 'st',
        content: brain.editable ? (
          <Select
            options={STANCE_OPTIONS}
            value={STANCE_OPTIONS.find((o) => o.value === b.stance)}
            onChange={(o) => act('editBelief', { beliefId: b.id, stance: o.value })}
          />
        ) : (
          <Lozenge>{b.stance}</Lozenge>
        ),
      },
      { key: 'str', content: <Text>{'●'.repeat(b.strength)}</Text> },
      { key: 't', content: <Lozenge appearance="new">{b.topic}</Lozenge> },
      { key: 'q', content: <Text><Em>{`“${b.quote}”`}</Em></Text> },
      { key: 'd', content: <Text>{String(b.created_at ?? '').slice(0, 10)}</Text> },
      {
        key: 'x',
        content: brain.editable ? (
          <Button appearance="subtle" onClick={() => act('deleteBelief', { beliefId: b.id })}>
            Delete
          </Button>
        ) : null,
      },
    ],
  }));
  return (
    <Stack space="space.100">
      <ErrorMsg error={error} />
      <DynamicTable
        head={{
          cells: [
            { key: 's', content: 'Belief' },
            { key: 'st', content: 'Stance' },
            { key: 'str', content: 'Strength' },
            { key: 't', content: 'Topic' },
            { key: 'q', content: 'Verbatim quote' },
            { key: 'd', content: 'Source date' },
            { key: 'x', content: '' },
          ],
        }}
        rows={rows}
        rowsPerPage={15}
        emptyView="No beliefs yet. Use the Talk or Quiz tab."
      />
    </Stack>
  );
}

function QuizTab({ brain, onChanged }) {
  const [q, setQ] = useState(null);
  const [reason, setReason] = useState('');
  const [reveal, setReveal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const next = async () => {
    setBusy(true);
    setError(null);
    setReveal(null);
    setReason('');
    try {
      setQ(await call('quizNext', { brainId: brain.id }));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const answer = async (stance) => {
    setBusy(true);
    setError(null);
    try {
      setReveal(await call('quizAnswer', { checkId: q.checkId, stance, reason }));
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  if (!brain.editable) return <Text>Only the owner can quiz this self brain.</Text>;
  return (
    <Stack space="space.150">
      <Text>
        The brain commits a prediction <Strong>before</Strong> you answer. It stays hidden until you reveal it, then counts toward
        accuracy. Questions are picked where the brain has the least evidence.
      </Text>
      <ErrorMsg error={error} />
      {!q || reveal ? (
        <ButtonGroup>
          <Button appearance="primary" onClick={next} isDisabled={busy}>
            {busy ? 'The brain is predicting…' : reveal ? 'Next question' : 'Start quiz'}
          </Button>
        </ButtonGroup>
      ) : null}
      {q?.done ? <Text>The brain has answered every probe in the bank.</Text> : null}
      {q && !q.done && !reveal ? (
        <Box xcss={card}>
          <Stack space="space.100">
            <Inline space="space.050" alignBlock="center">
              <Lozenge appearance="new">{q.probe.topic}</Lozenge>
              <Lozenge appearance="moved">prediction locked</Lozenge>
            </Inline>
            <Heading size="small">{q.probe.statement}</Heading>
            <Label labelFor="bp-reason">{`Why, in ${brain.name}'s words (optional — stored as the quote)`}</Label>
            <Textfield id="bp-reason" value={reason} maxLength={600} onChange={(e) => setReason(e.target.value)} />
            <ButtonGroup>
              {STANCE_OPTIONS.map((o) => (
                <Button key={o.value} onClick={() => answer(o.value)} isDisabled={busy}>
                  {o.label}
                </Button>
              ))}
            </ButtonGroup>
          </Stack>
        </Box>
      ) : null}
      {reveal ? (
        <SectionMessage appearance={reveal.correct ? 'success' : 'warning'} title={reveal.correct ? 'The brain predicted correctly' : 'The brain got it wrong'}>
          <Stack space="space.050">
            <Text>{`Predicted: ${reveal.predicted} · You answered: ${reveal.actual}`}</Text>
            {reveal.used.length ? (
              reveal.used.map((b) => (
                <Text key={b.id}>
                  <Em>{`Used: “${b.quote}”`}</Em>
                </Text>
              ))
            ) : (
              <Text>
                <Em>No beliefs were relevant; the brain guessed.</Em>
              </Text>
            )}
            <Inline space="space.050" alignBlock="center">
              <Text>Running accuracy:</Text>
              <AccuracyBadge stats={reveal.stats} />
            </Inline>
          </Stack>
        </SectionMessage>
      ) : null}
    </Stack>
  );
}

function AccuracyTab({ brain, detail, onChanged }) {
  const [running, setRunning] = useState(detail.cvJob && ['queued', 'running'].includes(detail.cvJob.status));
  const [error, setError] = useState(null);
  const job = useJob(`cv:${brain.id}`, running, () => {
    setRunning(false);
    onChanged();
  });
  const cv = job ?? detail.cvJob;
  const start = async () => {
    setError(null);
    try {
      await call('startCrossValidation', { brainId: brain.id });
      setRunning(true);
    } catch (e) {
      setError(e);
    }
  };
  const row = (label, s) => (
    <Inline space="space.100" alignBlock="center">
      <Box xcss={xcss({ width: '220px' })}>
        <Text>{label}</Text>
      </Box>
      <AccuracyBadge stats={s} />
    </Inline>
  );
  return (
    <Stack space="space.150">
      <Text>
        Accuracy = share of predictions that matched the real answer. Baseline = always guessing this brain's most common stance. A
        brain is <Strong>weak / unproven</Strong> with fewer than 5 checks or when it does not beat the baseline.
      </Text>
      {row('All checks', detail.stats)}
      {row('Quiz (predict-then-reveal)', detail.quizStats)}
      {row('Cross-validation', detail.cvStats)}
      <ErrorMsg error={error} />
      <ButtonGroup>
        <Button onClick={start} isDisabled={running || !brain.editable}>
          {running ? `Running… ${cv?.done ?? 0}/${cv?.total ?? 4} folds` : 'Run 4-fold cross-validation'}
        </Button>
      </ButtonGroup>
      {cv?.status === 'done' ? (
        <Text>
          <Em>{`Last CV: ${pct(cv.accuracy)} vs ${pct(cv.baseline)} training-majority baseline over ${cv.n} answered probes (${cv.folds} folds). Each fold predicts held-out answers using only the other folds' beliefs.`}</Em>
        </Text>
      ) : null}
      {cv?.status === 'error' ? <ErrorMsg error={new Error(cv.message)} /> : null}
      <DynamicTable
        head={{ cells: [{ key: 'm', content: 'Mode' }, { key: 'p', content: 'Predicted' }, { key: 'a', content: 'Actual' }, { key: 'c', content: '' }] }}
        rows={detail.recentChecks.map((c) => ({
          key: c.id,
          cells: [
            { key: 'm', content: <Text>{c.mode}</Text> },
            { key: 'p', content: <Text>{c.predicted_stance}</Text> },
            { key: 'a', content: <Text>{c.actual_stance}</Text> },
            { key: 'c', content: <Lozenge appearance={c.correct ? 'success' : 'removed'}>{c.correct ? 'correct' : 'wrong'}</Lozenge> },
          ],
        }))}
        emptyView="No checks yet."
      />
    </Stack>
  );
}

function BrainDetail({ brainId, onBack }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const load = async () => {
    try {
      setDetail(await call('getBrain', { brainId }));
    } catch (e) {
      setError(e);
    }
  };
  useEffect(() => {
    load();
  }, [brainId]);
  const act = async (name, payload, after) => {
    setError(null);
    try {
      await call(name, payload);
      after ? after() : load();
    } catch (e) {
      setError(e);
    }
  };
  if (error && !detail) return <ErrorMsg error={error} />;
  if (!detail) return <Spinner />;
  const b = detail.brain;
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Button appearance="subtle" onClick={onBack}>
          ← Library
        </Button>
      </Inline>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Heading size="large">{b.name}</Heading>
        <KindLozenge kind={b.kind} />
        <AccuracyBadge stats={detail.stats} />
      </Inline>
      <Text>{b.description || ''}</Text>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {b.kind === 'SELF' ? (
          <Inline space="space.050" alignBlock="center">
            <Text>Owner:</Text>
            <User accountId={b.owner_account_id} />
          </Inline>
        ) : (
          <Text>
            <Em>Role persona — not a real person.</Em>
          </Text>
        )}
        <Text>{`Version ${b.version}`}</Text>
        <ReviewLozenge review={b.review} reviewBy={String(b.review_by ?? '').slice(0, 10)} />
        {b.editable ? (
          <Button appearance="subtle" onClick={() => act('updateBrain', { brainId, markReviewed: true })}>
            Mark reviewed
          </Button>
        ) : null}
        {b.kind === 'SELF' && b.mine ? (
          <Toggle
            id="bp-share"
            label="Usable in other people's panels"
            isChecked={b.shared}
            onChange={() => act('updateBrain', { brainId, shared: !b.shared })}
          />
        ) : null}
        {b.editable ? (
          confirmDelete ? (
            <ButtonGroup>
              <Button appearance="danger" onClick={() => act('deleteBrain', { brainId }, onBack)}>
                Delete brain and all its beliefs
              </Button>
              <Button appearance="subtle" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            </ButtonGroup>
          ) : (
            <Button appearance="subtle" onClick={() => setConfirmDelete(true)}>
              Delete…
            </Button>
          )
        ) : null}
      </Inline>
      <ErrorMsg error={error} />
      <Tabs id="brain-tabs">
        <TabList>
          <Tab>Talk</Tab>
          <Tab>{`Beliefs (${detail.beliefs.length})`}</Tab>
          <Tab>Quiz</Tab>
          <Tab>Accuracy</Tab>
        </TabList>
        <TabPanel>
          <Box xcss={xcss({ paddingTop: 'space.200', width: '100%' })}>
            <TalkTab brain={b} onChanged={load} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={xcss({ paddingTop: 'space.200', width: '100%' })}>
            <BeliefsTab brain={b} beliefs={detail.beliefs} onChanged={load} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={xcss({ paddingTop: 'space.200', width: '100%' })}>
            <QuizTab brain={b} onChanged={load} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={xcss({ paddingTop: 'space.200', width: '100%' })}>
            <AccuracyTab brain={b} detail={detail} onChanged={load} />
          </Box>
        </TabPanel>
      </Tabs>
      <Text>
        <Em>{REHEARSAL}</Em>
      </Text>
    </Stack>
  );
}

// ---------------- Settings ----------------
function Settings({ boot, onBack }) {
  const [s, setS] = useState(boot.settings);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);
  const opts = boot.allowedModels.map((m) => ({ label: m, value: m }));
  const save = async () => {
    setError(null);
    try {
      setS(await call('saveSettings', s));
      setSaved(true);
    } catch (e) {
      setError(e);
    }
  };
  return (
    <Stack space="space.150">
      <Button appearance="subtle" onClick={onBack}>
        ← Library
      </Button>
      <Heading size="large">Settings</Heading>
      <Text>
        Forge LLM usage is billed to the app developer. Defaults keep a panel to at most 6 calls: one cheap Haiku call per brain plus
        one Sonnet synthesis.
      </Text>
      <Label labelFor="bp-bm">Per-brain model</Label>
      <Select id="bp-bm" options={opts} value={opts.find((o) => o.value === s.brainModel)} onChange={(o) => setS({ ...s, brainModel: o.value })} />
      <Label labelFor="bp-sm">Synthesis model</Label>
      <Select id="bp-sm" options={opts} value={opts.find((o) => o.value === s.synthesisModel)} onChange={(o) => setS({ ...s, synthesisModel: o.value })} />
      <Label labelFor="bp-max">Max brains per panel</Label>
      <Select
        id="bp-max"
        options={[2, 3, 4, 5].map((n) => ({ label: String(n), value: n }))}
        value={{ label: String(s.maxBrains), value: s.maxBrains }}
        onChange={(o) => setS({ ...s, maxBrains: o.value })}
      />
      <Toggle id="bp-self" label="Allow self brains" isChecked={s.allowSelf} onChange={() => setS({ ...s, allowSelf: !s.allowSelf })} />
      <ErrorMsg error={error} />
      <ButtonGroup>
        <Button appearance="primary" onClick={save}>
          Save
        </Button>
      </ButtonGroup>
      {saved ? (
        <SectionMessage appearance="success">
          <Text>Saved.</Text>
        </SectionMessage>
      ) : null}
    </Stack>
  );
}

// ---------------- App ----------------
function App() {
  const [boot, setBoot] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState({ name: 'list' });
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const b = await call('bootstrap');
        if (stop) return;
        setBoot(b);
        if (!b.ready) setTimeout(tick, 3000);
      } catch (e) {
        if (!stop) setError(e);
      }
    };
    tick();
    return () => {
      stop = true;
    };
  }, []);
  if (error) return <ErrorMsg error={error} />;
  if (!boot) return <Spinner />;
  if (!boot.ready)
    return (
      <SectionMessage appearance="information" title="Setting up BrainPrint">
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text>Creating the database tables for this site (first run only, usually under a minute)…</Text>
        </Inline>
      </SectionMessage>
    );
  if (view.name === 'brain') return <BrainDetail brainId={view.id} onBack={() => setView({ name: 'list' })} />;
  if (view.name === 'settings') return <Settings boot={boot} onBack={() => setView({ name: 'list' })} />;
  return <LibraryList boot={boot} onOpen={(id) => setView({ name: 'brain', id })} onSettings={() => setView({ name: 'settings' })} />;
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
