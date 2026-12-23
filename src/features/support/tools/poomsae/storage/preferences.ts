const GPU_KEY = 'taeklink.poomsae.useGpu';

const FORM_KEY = 'taeklink.poomsae.form';

export function readForm(): string | null {
  try {
    return window.localStorage.getItem(FORM_KEY) || null;
  } catch {
    return null;
  }
}

export function writeForm(value: string | null): void {
  try {
    window.localStorage.setItem(FORM_KEY, value ?? '');
  } catch {
    // Storage blocked: the choice then lasts for this page only.
  }
}

/** GPU is on unless the user switched it off. */
export function readUseGpu(): boolean {
  try {
    return window.localStorage.getItem(GPU_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeUseGpu(value: boolean): void {
  try {
    window.localStorage.setItem(GPU_KEY, value ? '1' : '0');
  } catch {
    // Storage blocked: the choice then lasts for this page only.
  }
}
