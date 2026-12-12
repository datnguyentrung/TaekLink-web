import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DynamicUiRenderer } from '../src/features/chat/generative-ui/renderer/DynamicUiRenderer';
import { adaptA2uiMessages, TBOT_CATALOG_ID } from '../src/features/chat/generative-ui/a2ui-adapter';
import { dispatchA2uiAction, type RichChatResponse } from '../src/features/chat/services/chat.service';
import { envConfig } from '../src/config/env.config';

export function Harness() {
  const [responses, setResponses] = useState<RichChatResponse[]>([]);
  const [sessionId] = useState(() => `browser-${crypto.randomUUID()}`);
  return <main style={{ maxWidth: 600, margin: 'auto' }}>
    <button onClick={async () => {
      const response = await fetch(`${envConfig.agentApiUrl}/api/v1/agent/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Tôi muốn ghi danh', sessionId, capabilities: {
          supportsA2ui: true, supportedProtocolVersions: ['1.0'], supportedCatalogIds: [TBOT_CATALOG_ID],
        } }),
      });
      setResponses([await response.json()]);
    }}>Đăng ký học thử</button>
    {responses.map(response => <section key={response.messageId}>
      {response.content.map((block, index) => block.type === 'markdown' ? <p key={index}>{block.text}</p>
        : adaptA2uiMessages(block.messages, response.messageId).map(message =>
          <DynamicUiRenderer key={message.messageId} message={message} onInteraction={async event => {
            const next = await dispatchA2uiAction({ event, sessionId, conversationId: sessionId, tenantId: 'test-tenant' });
            setResponses(old => [...old, next]);
          }}/>
        ))}
    </section>)}
  </main>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);
