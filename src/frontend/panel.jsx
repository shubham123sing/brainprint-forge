import React, { useState } from 'react';
import ForgeReconciler, { Button, ButtonGroup, Heading, SectionMessage, Spinner, Stack, Text, Em, Link } from '@forge/react';
import { call, ErrorMsg, OpenInRovo, PanelFlow, useAsync } from './common.jsx';

function PostComment({ result }) {
  const [state, setState] = useState({ busy: false, done: null, error: null });
  const post = async () => {
    setState({ busy: true, done: null, error: null });
    try {
      setState({ busy: false, done: await call('postPageComment', { panelId: result.panel.id }), error: null });
    } catch (e) {
      setState({ busy: false, done: null, error: e });
    }
  };
  return (
    <Stack space="space.100">
      <ButtonGroup>
        <Button appearance="primary" onClick={post} isDisabled={state.busy || !!state.done}>
          {state.done ? 'Posted' : 'Post as page comment'}
        </Button>
        <OpenInRovo panelId={result.panel.id} where="page" />
      </ButtonGroup>
      {state.done ? (
        <SectionMessage appearance="success">
          <Text>
            Comment posted with the rehearsal label.{' '}
            {state.done.link ? <Link href={state.done.link}>Open comment</Link> : 'Refresh the page to see it.'}
          </Text>
        </SectionMessage>
      ) : null}
      <ErrorMsg error={state.error} />
    </Stack>
  );
}

function App() {
  const ctx = useAsync(() => call('pageContext'));
  if (ctx.loading) return <Spinner />;
  if (ctx.error) return <ErrorMsg error={ctx.error} />;
  return (
    <Stack space="space.200">
      <Text>
        <Em>{`Page: ${ctx.data.title} (${ctx.data.chars.toLocaleString()} characters read${ctx.data.chars > 12000 ? ', first 12,000 used' : ''})`}</Em>
      </Text>
      <PanelFlow
        mode="page"
        defaultQuestion="How will these stakeholders react to this proposal?"
        startResolver="startPagePanel"
        latestPanelId={ctx.data.latestPanelId}
        actions={(result) => <PostComment result={result} />}
      />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
