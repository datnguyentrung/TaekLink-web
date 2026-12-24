import { useRef, useState, type FormEvent } from 'react';
import type { useChatSession } from './useChatSession';

/** Submits the trial class form. A retry of the same values reuses the event id. */
export function useTrialRegistration(
  submit: ReturnType<typeof useChatSession>['submitUiInteraction'],
  onDone: () => void,
) {
  const [isPending, setIsPending] = useState(false);
  const inFlight = useRef(false);
  const attempt = useRef({ key: '', id: '' });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (inFlight.current || !form.reportValidity()) return;
    const data = new FormData(form);
    const value = {
      fullName: String(data.get('childName') ?? ''), phoneNumber: String(data.get('phone') ?? ''),
      birthDate: String(data.get('birthDate') ?? ''), note: String(data.get('note') ?? ''),
      ...(new URLSearchParams(window.location.search).get('referralJourneyToken')
        ? { referralJourneyToken: new URLSearchParams(window.location.search).get('referralJourneyToken') } : {}),
    };
    const key = JSON.stringify(value);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    inFlight.current = true;
    setIsPending(true);
    try {
      const result = await submit({ messageId: 'registration-widget', componentId: 'registration-widget',
        componentType: 'form', eventType: 'submit', surfaceId: 'registration-widget',
        actionName: 'admission.register_lead', eventId: attempt.current.id, value });
      if (result?.completed) { form.reset(); onDone(); }
    } catch { /* API error is displayed by submit. */ }
    finally { inFlight.current = false; setIsPending(false); }
  };

  return { isPending, handleSubmit };
}
