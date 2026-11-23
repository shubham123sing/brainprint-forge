import React, { useState } from 'react';
import ForgeReconciler, { Button, ButtonGroup, Checkbox, Heading, SectionMessage, Spinner, Stack, Text, Em, Strong } from '@forge/react';
import { call, ErrorMsg, OpenInRovo, PanelFlow, useAsync } from './common.jsx';

function RiskIssues({ result }) {
  const risks = result.panel.synthesis?.risks ?? [];
  const [ticked, setTicked] = useState([]);
  const [state, setState] = useState({ busy: false, created: null, error: null });
  if (!risks.length)
    return (
      <ButtonGroup>
        <OpenInRovo panelId={result.panel.id} where="epic" />
      </ButtonGroup>
    );
  // Writes happen only on this explicit click.
  const create = async () => {
    setState({ busy: true, created: null, error: null });
    try {
      const r = await call('createRiskIssues', { panelId: result.panel.id, riskIndexes: ticked });
      setState({ busy: false, created: r.created, error: null });
    } catch (e) {
      setState({ busy: false, created: null, error: e });
    }
  };
  return (
    <Stack space="space.100">
      <Heading size="small">Risks found</Heading>
      {risks.map((r, i) => (
        <Stack key={i} space="space.025">
          <Checkbox
            label={r.title}
            isChecked={ticked.includes(i)}
            isDisabled={!!state.created}
            onChange={(e) => setTicked(e.target.checked ? [...ticked, i] : ticked.filter((x) => x !== i))}
          />
          <Text>
            <Em>{`${r.why}${r.brains.length ? ` — raised by ${r.brains.join(', ')}` : ''}`}</Em>
          </Text>
        </Stack>
      ))}
      <ButtonGroup>
        <Button appearance="primary" onClick={create} isDisabled={state.busy || !ticked.length || !!state.created}>
          {state.busy ? 'Creating…' : `Create ${ticked.length || ''} risk issue${ticked.length === 1 ? '' : 's'}`}
        </Button>
        <OpenInRovo panelId={result.panel.id} where="epic" />
      </ButtonGroup>
      {state.created ? (
        <SectionMessage appearance="success">
          <Text>
            <Strong>Created: </Strong>
            {state.created.map((c) => `${c.key}${c.linkedInsteadOfParent ? ' (linked)' : ''}`).join(', ')}. Each lists the brains and quotes behind it.
          </Text>
        </SectionMessage>
      ) : null}
      <ErrorMsg error={state.error} />
    </Stack>
  );
}

function App() {
  const ctx = useAsync(() => call('epicContext'));
  if (ctx.loading) return <Spinner />;
  if (ctx.error) return <ErrorMsg error={ctx.error} />;
  if (!ctx.data.isEpic)
    return (
      <SectionMessage appearance="information">
        <Text>{`The BrainPrint pre-mortem runs on Epics. This is a ${ctx.data.issueType || 'non-epic issue'}.`}</Text>
      </SectionMessage>
    );
  return (
    <Stack space="space.200">
      <Text>
        <Em>{`Imagine ${ctx.data.key} failed. Why? Reads the epic and ${ctx.data.children} child issue${ctx.data.children === 1 ? '' : 's'}.`}</Em>
      </Text>
      <PanelFlow
        mode="epic"
        defaultQuestion="Imagine this epic failed six months from now. Why did it fail?"
        startResolver="startEpicPanel"
        latestPanelId={ctx.data.latestPanelId}
        actions={(result) => <RiskIssues result={result} />}
      />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
