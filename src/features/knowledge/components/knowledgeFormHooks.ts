import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

export function useFloatingFormSubmit(
  submitRef: RefObject<(() => void) | null> | undefined,
  onSave: () => void,
  isValid: boolean,
  onValidChange: ((valid: boolean) => void) | undefined,
) {
  useLayoutEffect(() => {
    if (submitRef) submitRef.current = onSave;
  });
  useEffect(() => {
    onValidChange?.(isValid);
  }, [isValid, onValidChange]);
}

export function useFloatingFormDraftSync<TPayload>(
  payload: TPayload,
  onValuesChange: ((payload: TPayload) => void) | undefined,
) {
  const serialized = JSON.stringify(payload);
  const initialSerializedRef = useRef<string | null>(null);
  const onValuesChangeRef = useRef(onValuesChange);
  useLayoutEffect(() => {
    onValuesChangeRef.current = onValuesChange;
  });

  useEffect(() => {
    if (initialSerializedRef.current === null) {
      initialSerializedRef.current = serialized;
      return;
    }
    if (serialized === initialSerializedRef.current) {
      return;
    }
    onValuesChangeRef.current?.(payload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);
}
